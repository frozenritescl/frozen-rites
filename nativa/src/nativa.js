/* Bridge between the Frozen Rites web app and the phone. Loaded only inside the iPhone / Android app,
   before config.js, so supa.js and the main script can see window.frNativa. */
(function () {
  const cap = window.Capacitor;
  const P = n => cap.registerPlugin(n);
  const App = P('App'), Browser = P('Browser'), Share = P('Share'), Filesystem = P('Filesystem'), Avisos = P('LocalNotifications'), Push = P('PushNotifications');
  const WEB = 'https://frozenritescl.github.io/frozen-rites/';
  const VOLVER = 'cl.frozenrites.app://login';
  const BUILD = document.querySelector('meta[name="fr-build"]').content;
  const HAY_PUSH = document.querySelector('meta[name="fr-avisos"]').content === cap.getPlatform();
  const leer = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- fresh agenda ----------
     The app carries the agenda it was built with. On every start it reads the published page and keeps
     its data (never its code), so new concerts arrive without a store update and work offline. */
  const copia = leer('fr-datos');
  if (copia && copia.build === BUILD && valido(copia.datos)) window.frDatos = copia.datos;

  function valido(d) {
    return !!d && Array.isArray(d.cs) && d.cs.length > 0 && Array.isArray(d.rs)
      && d.cs.every(c => /^\d{4}-\d\d-\d\d$/.test(c.f) && typeof c.b === 'string' && typeof c.id === 'string'
        && ['i', 'g', 'r', 'c', 'h', 'p', 't', 'u', 'n'].every(k => typeof c[k] === 'string'));
  }
  function extraer(html) {
    const m = html.match(/^const DATA=(\{.*\});\s*$/m);
    if (!m) return null;
    try { const d = JSON.parse(m[1]); return valido(d) ? d : null; } catch (e) { return null; }
  }
  async function actualizar(actual) {
    const r = await fetch(WEB + 'index.html', { cache: 'no-cache', signal: AbortSignal.timeout(20000) });
    if (!r.ok) return false;
    const d = extraer(await r.text());
    if (!d || JSON.stringify(d) === JSON.stringify(actual)) return false;
    return guardar('fr-datos', { build: BUILD, datos: d });
  }

  /* ---------- reminders ---------- */
  // Keyed by date and band, so a reminder follows the concert whatever id the agenda gives it.
  const clave = c => c.f + '|' + c.b;
  function numero(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h % 1000000000) * 2; }
  function avisosDe(c, ahora) {
    const [a, m, d] = c.f.split('-').map(Number);
    const hora = (c.h || '').match(/(\d{1,2}):(\d{2})/);
    const id = numero(clave(c));
    const L = [{ id, title: 'Mañana: ' + c.b, body: `${c.r}, ${c.c}. ${hora ? hora[0] + ' horas.' : 'Hora por confirmar.'}`, at: new Date(a, m - 1, d - 1, 12, 0) }];
    const hoy = hora ? new Date(a, m - 1, d, +hora[1] - 3, +hora[2]) : new Date(a, m - 1, d, 12, 0);
    L.push({ id: id + 1, title: 'Hoy: ' + c.b, body: `${c.r}, ${c.c}. ${hora ? 'Parte a las ' + hora[0] + '.' : 'Revisa la hora en la ticketera.'}`, at: hoy });
    return L.filter(x => x.at > ahora).map(x => ({
      id: x.id, title: x.title, body: x.body, isExactNotification: false,
      schedule: { at: x.at, allowWhileIdle: true }, extra: { clave: clave(c) }
    }));
  }
  const guardados = () => leer('fr-recordar') || [];
  const quitarAvisos = k => { const id = numero(k); return Avisos.cancel({ notifications: [{ id }, { id: id + 1 }] }); };
  async function recordar(c, poner) {
    const k = clave(c);
    if (!poner) { await quitarAvisos(k); guardar('fr-recordar', guardados().filter(x => x !== k)); return; }
    const perm = await Avisos.requestPermissions();
    if (perm.display !== 'granted') throw new Error('Los avisos están apagados. Actívalos en los ajustes del teléfono.');
    const L = avisosDe(c, new Date());
    if (!L.length) throw new Error('Ese concierto ya es muy pronto para avisarte.');
    await Avisos.schedule({ notifications: L });
    guardar('fr-recordar', [...guardados().filter(x => x !== k), k]);
  }
  // A concert can change its time or venue, or disappear: put the saved reminders up to date.
  async function repasar(datos) {
    const quedan = guardados(); if (!quedan.length) return;
    if ((await Avisos.checkPermissions()).display !== 'granted') return;
    const ahora = new Date(), siguen = [];
    for (const k of quedan) {
      const c = datos.cs.find(x => clave(x) === k);
      await quitarAvisos(k);
      const L = c ? avisosDe(c, ahora) : [];
      if (L.length) { await Avisos.schedule({ notifications: L }); siguen.push(k); }
    }
    guardar('fr-recordar', siguen);
  }

  /* ---------- sign-in in the phone's browser ---------- */
  let espera = null, desde = 0;
  function terminar(v) { const f = espera; espera = null; if (f) f(v); }
  function login(url) {
    terminar({});
    return new Promise((ok, mal) => { espera = ok; desde = Date.now(); Browser.open({ url }).catch(e => { espera = null; mal(e); }); });
  }
  function parametros(url) {
    const u = new URL(url);
    return { ...Object.fromEntries(new URLSearchParams(u.hash.slice(1))), ...Object.fromEntries(u.searchParams) };
  }
  App.addListener('appUrlOpen', ({ url }) => {
    if (!url || !url.startsWith(VOLVER)) return;
    Browser.close().catch(() => {});
    terminar(parametros(url));
  });
  // Closed without finishing. The answer, when there is one, may arrive just after this event.
  // Right after opening, it is the late echo of the page that was open before.
  Browser.addListener('browserFinished', () => { if (Date.now() - desde < 3000) return; const f = espera; setTimeout(() => { if (f && espera === f) terminar({}); }, 1500); });

  /* ---------- notices sent by Frozen Rites ----------
     Same table as the website (push_subs): the row's address is 'fcm:' plus the phone's token. */
  let conToken = null;
  if (HAY_PUSH) {
    Push.addListener('registration', ({ value }) => conToken && conToken.ok(value));
    Push.addListener('registrationError', ({ error }) => conToken && conToken.mal(new Error(error || 'el servicio de avisos no respondió')));
    Push.addListener('pushNotificationActionPerformed', ({ notification }) => {
      const url = (notification.data && notification.data.url) || '';
      location.hash = url.startsWith(WEB) && new URL(url).hash || '#agenda';
    });
  }
  function token() {
    return new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('el servicio de avisos no respondió. Revisa tu conexión.')), 20000);
      conToken = { ok: v => { clearTimeout(t); ok(v); }, mal: e => { clearTimeout(t); mal(e); } };
      Push.register().catch(conToken.mal);
    });
  }
  function push(sb, uid) {
    if (!HAY_PUSH) return { supported: () => false };
    async function guardarToken(temas) {
      const fila = async () => {
        const v = await token();
        const { error } = await sb.from('push_subs').upsert(
          { endpoint: 'fcm:' + v, sub: { fcm: v, plataforma: cap.getPlatform() }, temas, uid }, { onConflict: 'endpoint' });
        return [v, error];
      };
      let [v, error] = await fila();
      // The token still belongs to the account used before on this phone: drop it and ask for a new one.
      if (error) { await Push.unregister(); [v, error] = await fila(); }
      if (error) throw error;
      guardar('fr-push', { temas, token: v });
    }
    const permiso = async () => (await Push.checkPermissions()).receive === 'granted';
    // Tokens change over time, and so does the account: refresh the row on every start.
    (async () => { const p = leer('fr-push'); if (p && await permiso()) await guardarToken(p.temas); })().catch(() => {});
    return {
      supported: () => true,
      async current() { const p = leer('fr-push'); return p && await permiso() ? p.temas : null; },
      async enable(temas) {
        if ((await Push.requestPermissions()).receive !== 'granted') throw new Error('los avisos están apagados. Actívalos en los ajustes del teléfono.');
        await Push.createChannel({ id: 'avisos', name: 'Conciertos y noticias', importance: 4 });
        await guardarToken(temas);
      },
      async disable() {
        const p = leer('fr-push');
        if (p) await sb.from('push_subs').delete().eq('endpoint', 'fcm:' + p.token);
        await olvidar();
      }
    };
  }
  async function olvidar() {
    if (!HAY_PUSH || !leer('fr-push')) return;
    localStorage.removeItem('fr-push');
    await Push.unregister().catch(() => {});
  }

  /* ---------- what the web app calls ---------- */
  let ficha = null;
  const boton = on => on ? 'Te aviso ✓' : 'Recuérdame';
  window.frNativa = {
    plataforma: cap.getPlatform(), web: WEB, volver: VOLVER, login, push, olvidar,
    recordatorio(c) {
      ficha = c;
      const on = guardados().includes(clave(c));
      return `<button class="btn" type="button" id="natRec" aria-pressed="${on}">${boton(on)}</button>`;
    },
    avisos(box) {
      box.hidden = false;
      box.innerHTML = '<h3>Que no se te pase ninguna</h3><p class="hint" style="margin:6px 0 0">Entra a un concierto de la agenda y toca <b>Recuérdame</b>. Tu teléfono te avisa el día antes y unas horas antes, aunque no tengas internet.</p>';
    },
    // A web view can neither share nor download a picture: save it to a temporary file and share that.
    async compartirImagen(f) {
      const data = await new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => mal(r.error); r.readAsDataURL(f); });
      const { uri } = await Filesystem.writeFile({ path: f.name, data, directory: 'CACHE' });
      await Share.share({ files: [uri] }).catch(e => { if (!/cancel/i.test(e.message || '')) toast('No se pudo compartir la imagen'); });
    },
    _: { extraer, valido, avisosDe, clave, numero, parametros, actualizar, repasar }
  };

  // navigator.share does not exist in every web view.
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: d => Share.share({ title: d.title, text: d.text, url: d.url, dialogTitle: d.title })
      .catch(e => { throw /cancel/i.test(e.message || '') ? new DOMException('cancelado', 'AbortError') : e; })
  });

  function toast(m) { const t = document.querySelector('#toast'); t.textContent = m; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 3200); }

  document.addEventListener('click', async e => {
    const b = e.target.closest('#natRec');
    if (b) {
      const c = ficha, on = b.getAttribute('aria-pressed') !== 'true';
      b.disabled = true;
      try {
        await recordar(c, on);
        b.setAttribute('aria-pressed', on); b.textContent = boton(on);
        toast(on ? 'Listo, te avisamos' : 'Recordatorio quitado');
      } catch (err) { toast(err.message || 'No se pudo poner el recordatorio'); }
      b.disabled = false;
      return;
    }
    // A web view cannot download the calendar file, so it goes out through the share sheet.
    const ics = e.target.closest('a[data-ics]');
    if (ics) {
      e.preventDefault();
      try {
        const data = decodeURIComponent(ics.getAttribute('href').split(',').slice(1).join(','));
        const f = await Filesystem.writeFile({ path: 'concierto-frozen-rites.ics', data, directory: 'CACHE', encoding: 'utf8' });
        await Share.share({ title: 'Concierto', files: [f.uri] });
      } catch (err) { if (!/cancel/i.test(err.message || '')) toast('No se pudo abrir el calendario'); }
    }
  }, true);

  const irAgenda = () => { location.hash = '#agenda'; };
  Avisos.addListener('localNotificationActionPerformed', irAgenda);

  // Android back button: close the open sheet, then go to the agenda, then leave.
  App.addListener('backButton', () => {
    const s = document.querySelector('.sheet.on [data-close]');
    if (s) { s.click(); return; }
    if (document.querySelector('section[data-v="agenda"]').classList.contains('on')) App.minimizeApp(); else irAgenda();
  });

  /* ---------- start ---------- */
  let tocado = false;
  addEventListener('pointerdown', () => { tocado = true; }, { once: true, capture: true });
  window.addEventListener('load', async () => {
    const actual = window.frDatos || extraer([...document.scripts].map(s => s.textContent).join('\n'));
    if (!actual) return;
    const nuevo = await actualizar(actual).catch(() => false);
    // Do not pull the page away from someone who is already using it, or who came from a notice that
    // opened a sheet: the next start shows the new data.
    if (nuevo && !tocado && !document.querySelector('.sheet.on')) { location.reload(); return; }
    repasar(actual).catch(() => {});
  });
})();
