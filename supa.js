/* Conexión de la comunidad (Supabase) para la versión pública de Frozen Rites.
   Para activarla, pega la URL y la clave "anon public" de tu proyecto Supabase en config.js. */
(function () {
  const cfg = window.FR_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseKey) { window.frErr = 'Falta config.js'; return; }
  if (!window.supabase) { window.frErr = 'No cargó la librería de Supabase'; return; }
  // Linking fails when the Google account, or its email, already belongs to someone here.
  // The answer comes in the address, and the library may clean it, so it is read first.
  const YA_TIENE_CUENTA = ['identity_already_exists', 'email_exists'];
  const vuelta = new URLSearchParams((location.hash || '').slice(1) || location.search).get('error_code');
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
  window.frSupabase = sb;
  window.frBlob = id => sb.storage.from('fotos').getPublicUrl(id).data.publicUrl;

  const split = p => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  const snap = rows => ({ docs: rows.map(r => ({ id: r.id, data: () => r.data })) });

  function collection(col) {
    async function fetchAll() {
      const { data, error } = await sb.from('docs').select('id,data').eq('col', col).limit(2000);
      if (error) throw error;
      return snap(data || []);
    }
    return {
      get: fetchAll,
      onSnapshot(cb, onErr) {
        let t;
        const refresh = () => { clearTimeout(t); t = setTimeout(() => fetchAll().then(cb, onErr || (() => {})), 150); };
        refresh();
        const ch = sb.channel('fr-' + col)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'col=eq.' + col }, refresh)
          .subscribe();
        return () => sb.removeChannel(ch);
      }
    };
  }
  function doc(path) {
    const [col, id] = split(path);
    return {
      async set(data) {
        const { error } = await sb.from('docs').upsert({ col, id, data, updated_at: new Date().toISOString() }, { onConflict: 'col,id' });
        if (error) throw error;
      },
      async delete() {
        const { error } = await sb.from('docs').delete().eq('col', col).eq('id', id);
        if (error) throw error;
      }
    };
  }

  window.frBackend = async function () {
    const entrar = window.sessionStorage && sessionStorage.getItem('fr-entrar');
    if (entrar) {
      sessionStorage.removeItem('fr-entrar');
      if (YA_TIENE_CUENTA.includes(vuelta)) {
        const { error } = await sb.auth.signInWithOAuth({ provider: entrar, options: { redirectTo: location.origin + location.pathname } });
        if (!error) return new Promise(() => {}); // the browser is already leaving for that page
      }
    }
    let { data: { session } } = await sb.auth.getSession();
    if (!session) {
      const r = await sb.auth.signInAnonymously();
      if (r.error) { window.frErr = 'Inicio anónimo: ' + (r.error.message || r.error); return null; }
      session = r.data.session;
    }
    const uid = session.user.id;
    let admin = false;
    try { const { data } = await sb.from('admins').select('uid').eq('uid', uid).maybeSingle(); admin = !!data; } catch (e) {}
    return {
      db: { doc, collection },
      user: { id: async () => uid, isOwner: async () => admin, email: session.user.email || '' },
      assets: {
        async upload(blob) {
          const name = uid + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + '.jpg';
          const { error } = await sb.storage.from('fotos').upload(name, blob, { contentType: blob.type || 'image/jpeg' });
          if (error) throw error;
          return { id: name };
        },
        async borrar(id) {
          const { error } = await sb.storage.from('fotos').remove([id]);
          if (error) throw error;
        }
      },
      async fanzineSalio(conc) { const r = await sb.functions.invoke('avisos-tocata', { body: { action: 'salio', conc } }); if (r.error) throw r.error; return r.data; },
      async logout() { await sb.auth.signOut(); location.reload(); },
      async portada(id) { const r = await sb.functions.invoke('portada', { body: { id } }); if (r.error) throw r.error; return r.data; },
      cuenta: {
        anonimo: !!session.user.is_anonymous,
        email: session.user.email || '',
        google: !!cfg.google,
        facebook: !!cfg.facebook,
        // Paso 1: manda un correo con código (y enlace). Si la sesión es anónima, la convierte en cuenta y conserva lo publicado.
        async enviar(email) {
          const back = location.origin + location.pathname;
          if (session.user.is_anonymous) {
            const r = await sb.auth.updateUser({ email }, { emailRedirectTo: back });
            if (!r.error) return 'nueva';
            if (!/already|registered|exists|registrad/i.test(r.error.message || '')) throw r.error;
          }
          const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: back, shouldCreateUser: true } });
          if (error) throw error;
          return 'entrar';
        },
        // Paso 2: código de 6 dígitos del correo
        async verificar(email, token, modo) {
          const { error } = await sb.auth.verifyOtp({ email, token, type: modo === 'nueva' ? 'email_change' : 'email' });
          if (error) throw error;
          location.reload();
        },
        // Google or Facebook. An anonymous session is linked, so what the person already posted stays theirs.
        async con(provider) {
          const back = location.origin + location.pathname;
          if (session.user.is_anonymous) sessionStorage.setItem('fr-entrar', provider);
          const r = session.user.is_anonymous
            ? await sb.auth.linkIdentity({ provider, options: { redirectTo: back } })
            : await sb.auth.signInWithOAuth({ provider, options: { redirectTo: back } });
          if (r.error) throw r.error;
        },
        async conGoogle() { return this.con('google'); },
        async borrar() {
          const r = await sb.functions.invoke('cuenta', { body: { action: 'borrar' } });
          if (r.error) throw r.error;
          await sb.auth.signOut(); location.reload();
        }
      },
      push: {
        supported: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
        async current() {
          const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription();
          if (!s) return null;
          const { data } = await sb.from('push_subs').select('temas').eq('endpoint', s.endpoint).maybeSingle();
          return data ? data.temas : null;
        },
        async enable(temas) {
          const perm = await Notification.requestPermission();
          if (perm !== 'granted') throw new Error('Permiso de avisos denegado en el navegador');
          const r = await sb.functions.invoke('avisos', { body: { action: 'key' } });
          if (r.error) throw r.error;
          const key = r.data.publicKey;
          const pad = '='.repeat((4 - key.length % 4) % 4); const raw = atob((key + pad).replace(/-/g, '+').replace(/_/g, '/'));
          const appKey = Uint8Array.from(raw, c => c.charCodeAt(0));
          const reg = await navigator.serviceWorker.ready;
          let s = await reg.pushManager.getSubscription();
          if (!s) {
            try { s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey }); }
            catch (e) {
              // Retry once: a stale registration in the phone's push service often causes "push service error".
              await new Promise(r => setTimeout(r, 1500));
              try { s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey }); }
              catch (e2) {
                if (/push service/i.test(e2.message || '')) throw new Error('el servicio de avisos de Google no respondió en este teléfono. Revisa que Google Play Services y Chrome estén actualizados, y que Chrome pueda funcionar en segundo plano.');
                throw e2;
              }
            }
          }
          const { error } = await sb.from('push_subs').upsert({ endpoint: s.endpoint, sub: s.toJSON(), temas, uid }, { onConflict: 'endpoint' });
          if (error) throw error;
        },
        async disable() {
          const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription();
          if (s) { await sb.from('push_subs').delete().eq('endpoint', s.endpoint); await s.unsubscribe(); }
        },
        async send(d) {
          const r = await sb.functions.invoke('avisos', { body: { action: 'send', ...d } });
          if (r.error) throw r.error; return r.data;
        }
      }
    };
  };
})();
