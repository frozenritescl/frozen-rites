/* Conexión de la comunidad (Supabase) para la versión pública de Frozen Rites.
   Para activarla, pega la URL y la clave "anon public" de tu proyecto Supabase en config.js. */
(function () {
  const cfg = window.FR_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseKey) { window.frErr = 'Falta config.js'; return; }
  if (!window.supabase) { window.frErr = 'No cargó la librería de Supabase'; return; }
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
        }
      },
      async adminLogin(email) {
        const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true } });
        if (error) throw error;
      },
      async logout() { await sb.auth.signOut(); location.reload(); }
    };
  };
})();
