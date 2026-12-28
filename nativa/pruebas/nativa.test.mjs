import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const raiz = new URL('../', import.meta.url);
const lee = f => readFileSync(new URL(f, raiz), 'utf8');
const html = lee('www/index.html');

// Loads nativa.js with a pretend phone and returns what it did.
function telefono({ guardado = {}, permiso = 'granted', avisos = '', plataforma = 'ios', tokens = ['t1', 't2'] } = {}) {
  const llamadas = [], oyentes = {};
  const caja = new Map(Object.entries(guardado).map(([k, v]) => [k, JSON.stringify(v)]));
  const respuestas = { requestPermissions: { display: permiso, receive: permiso }, checkPermissions: { display: permiso, receive: permiso } };
  const plugin = nombre => new Proxy({}, {
    get: (_, metodo) => metodo === 'addListener'
      ? (evento, f) => { oyentes[evento] = f; }
      : async datos => { llamadas.push([`${nombre}.${metodo}`, datos]); if (metodo === 'register') setTimeout(() => oyentes.registration({ value: tokens.shift() })); return respuestas[metodo] || {}; }
  });
  const ventana = {
    Capacitor: { registerPlugin: plugin, getPlatform: () => plataforma },
    document: { querySelector: q => ({ content: q.includes('fr-avisos') ? avisos : 'abc' }), addEventListener() {}, scripts: [] },
    localStorage: { getItem: k => caja.get(k) ?? null, setItem: (k, v) => caja.set(k, v), removeItem: k => caja.delete(k) }, location: { hash: '' }, clearTimeout,
    navigator: {}, addEventListener() {}, URL, URLSearchParams, DOMException, AbortSignal, setTimeout, console, Date
  };
  ventana.window = ventana;
  vm.runInNewContext(lee('src/nativa.js'), ventana);
  return { ventana, n: ventana.frNativa, _: ventana.frNativa._, llamadas, oyentes, caja };
}
const plano = x => JSON.parse(JSON.stringify(x));
const concierto = { id: 'c0', f: '2027-03-10', b: 'Emperor', i: '', g: 'Black', r: 'Teatro Caupolicán', c: 'Santiago', h: '21:00', p: '', t: '', u: '', n: '' };
const datos = { cs: [concierto], rs: [] };

test('el paquete no depende de la red para verse ni registra el service worker', () => {
  assert.doesNotMatch(html, /fonts\.googleapis|serviceWorker\.register/);
  assert.equal(readdirSync(new URL('www/fuentes/', raiz)).filter(f => f.endsWith('.woff2')).length, 5);
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) assert.ok(existsSync(new URL('www/' + src, raiz)), src);
  assert.ok(html.indexOf('nativa.js') < html.indexOf('"supa.js"'));
});

test('cada video de YouTube es de una banda conocida, y la app se identifica como pide YouTube', () => {
  const tabla = n => JSON.parse(html.match(new RegExp(`const ${n}=(\\{.*?\\});\n`))[1]);
  const videos = tabla('YOUTUBE'), bandas = tabla('SPOTIFY');
  assert.ok(Object.keys(videos).length > 50);
  for (const [banda, [id, tema]] of Object.entries(videos)) {
    assert.ok(bandas[banda], banda); assert.match(id, /^[\w-]{11}$/, banda); assert.ok(tema, banda);
  }
  const config = JSON.parse(lee('capacitor.config.json'));
  assert.equal(config.server.hostname, config.appId);
});

test('lee la agenda de la página publicada', () => {
  const { _ } = telefono();
  assert.ok(_.extraer(html).cs.length > 10);
});

test('una página rota o ajena no reemplaza la agenda', () => {
  const { _ } = telefono();
  for (const malo of ['', '<h1>404</h1>', 'const DATA={"cs":[],"rs":[]};', 'const DATA={"cs":[{"f":"x"}],"rs":[]};', 'const DATA={roto};'])
    assert.equal(_.extraer(malo), null, malo);
});

test('usa la copia guardada solo si es de esta misma versión de la app', () => {
  assert.deepEqual(plano(telefono({ guardado: { 'fr-datos': { build: 'abc', datos } } }).ventana.frDatos), datos);
  assert.equal(telefono({ guardado: { 'fr-datos': { build: 'vieja', datos } } }).ventana.frDatos, undefined);
});

test('avisa el día antes al mediodía y tres horas antes', () => {
  const { _ } = telefono();
  const L = _.avisosDe(concierto, new Date(2027, 0, 1));
  assert.deepEqual(plano(L.map(x => x.schedule.at)), plano([new Date(2027, 2, 9, 12, 0), new Date(2027, 2, 10, 18, 0)]));
  assert.equal(new Set(L.map(x => x.id)).size, 2);
  assert.ok(L.every(x => Number.isInteger(x.id) && x.id > 0 && x.id < 2 ** 31));
  assert.equal(_.avisosDe(concierto, new Date(2027, 2, 9, 15)).length, 1);
  assert.equal(_.avisosDe(concierto, new Date(2027, 2, 11)).length, 0);
  assert.match(_.avisosDe({ ...concierto, h: 'Por confirmar' }, new Date(2027, 0, 1))[1].body, /Revisa la hora/);
});

test('los números de aviso no se repiten entre los conciertos de la agenda', () => {
  const { _ } = telefono();
  const cs = _.extraer(html).cs;
  assert.equal(new Set(cs.map(c => _.numero(_.clave(c)))).size, new Set(cs.map(_.clave)).size);
});

test('si el concierto cambia de hora se corrige el aviso, y si desaparece se borra', async () => {
  const futuro = { ...concierto, f: '2099-03-10' };
  const t = telefono({ guardado: { 'fr-recordar': ['2099-03-10|Emperor', '2099-04-01|Banda cancelada'] } });
  await t._.repasar({ cs: [{ ...futuro, h: '19:30' }], rs: [] });
  const puestos = t.llamadas.filter(([m]) => m === 'LocalNotifications.schedule').flatMap(([, d]) => d.notifications);
  assert.equal(puestos.length, 2);
  assert.match(puestos[1].body, /19:30/);
  assert.equal(t.llamadas.filter(([m]) => m === 'LocalNotifications.cancel').length, 2);
  assert.deepEqual(JSON.parse(t.caja.get('fr-recordar')), ['2099-03-10|Emperor']);
});

test('el inicio de sesión vuelve del navegador con el código, el error o nada', async () => {
  const t = telefono();
  let p = t.n.login('https://x');
  t.oyentes.appUrlOpen({ url: 'otra.app://login?code=robado' });
  t.oyentes.appUrlOpen({ url: 'cl.frozenrites.app://login?code=123' });
  assert.equal((await p).code, '123');
  p = t.n.login('https://x');
  t.oyentes.browserFinished(); // late echo of the first page
  t.oyentes.appUrlOpen({ url: 'cl.frozenrites.app://login#error_code=identity_already_exists' });
  assert.equal((await p).error_code, 'identity_already_exists');
});

// Pretend push_subs: rejects a token that belongs to somebody else, as the real rules do.
function tabla(ajenos = []) {
  const filas = new Map();
  const sb = { from: () => ({
    upsert: async f => ajenos.includes(f.endpoint) ? { error: new Error('row-level security') } : (filas.set(f.endpoint, f), { error: null }),
    delete: () => ({ eq: async (_, v) => { filas.delete(v); return {}; } })
  }) };
  return { sb, filas };
}

test('sin el archivo de Firebase nunca le pide avisos a Android, porque la app se cerraría', () => {
  for (const [plataforma, avisos] of [['android', ''], ['ios', 'android']]) {
    const t = telefono({ plataforma, avisos, guardado: { 'fr-push': { temas: ['noticias'], token: 'x' } } });
    assert.equal(t.n.push(tabla().sb, 'u').supported(), false);
    assert.equal(t.llamadas.filter(([m]) => m.startsWith('Push')).length, 0);
  }
  assert.match(html, /<meta name="fr-avisos" content="(android)?">/);
});

test('activar, cambiar y apagar los avisos que manda Frozen Rites', async () => {
  const t = telefono({ plataforma: 'android', avisos: 'android' }), { sb, filas } = tabla();
  const p = t.n.push(sb, 'u1');
  assert.equal(await p.current(), null);
  await p.enable(['conciertos']);
  assert.deepEqual(plano([...filas.values()]), [{ endpoint: 'fcm:t1', sub: { fcm: 't1', plataforma: 'android' }, temas: ['conciertos'], uid: 'u1' }]);
  assert.deepEqual(plano(await p.current()), ['conciertos']);
  await p.disable();
  assert.equal(filas.size, 0); assert.equal(await p.current(), null);
});

test('si el teléfono cambió de cuenta, pide otra dirección de avisos', async () => {
  const t = telefono({ plataforma: 'android', avisos: 'android' }), { sb, filas } = tabla(['fcm:t1']);
  await t.n.push(sb, 'u2').enable(['noticias']);
  assert.deepEqual([...filas.keys()], ['fcm:t2']);
});

test('con el permiso negado lo dice y no guarda nada', async () => {
  const t = telefono({ plataforma: 'android', avisos: 'android', permiso: 'denied' }), { sb, filas } = tabla();
  await assert.rejects(t.n.push(sb, 'u').enable(['noticias']), /ajustes del teléfono/);
  assert.equal(filas.size, 0);
});

test('tocar un aviso abre su sección, y un enlace ajeno abre la agenda', () => {
  const t = telefono({ plataforma: 'android', avisos: 'android' });
  const toca = url => { t.oyentes.pushNotificationActionPerformed({ notification: { data: { url } } }); return t.ventana.location.hash; };
  assert.equal(toca('https://frozenritescl.github.io/frozen-rites/#noticias'), '#noticias');
  assert.equal(toca('https://otra.cl/#noticias'), '#agenda');
});

test('en iPhone, Google y Facebook aparecen solo junto a Apple', async () => {
  const cuenta = async (plataforma, apple) => {
    let opciones;
    const w = {
      URLSearchParams,
      FR_CONFIG: { supabaseUrl: 'u', supabaseKey: 'k', google: true, facebook: true, apple },
      frNativa: plataforma && { plataforma, web: 'https://web/', volver: 'cl.frozenrites.app://login', push: () => ({ supported: () => false }) },
      supabase: { createClient: (u, k, o) => { opciones = o; return {
        auth: { getSession: async () => ({ data: { session: { user: { id: 'x', is_anonymous: true } } } }) },
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) })
      }; } },
      location: { origin: 'https://web', pathname: '/' }
    };
    w.window = w;
    vm.runInNewContext(readFileSync(new URL('../supa.js', raiz), 'utf8'), w);
    return [(await w.frBackend()).cuenta, opciones];
  };
  const ve = c => [c.google, c.facebook, c.apple];
  assert.deepEqual(ve((await cuenta('ios', false))[0]), [false, false, false]);
  assert.deepEqual(ve((await cuenta('ios', true))[0]), [true, true, true]);
  assert.deepEqual(ve((await cuenta('android', false))[0]), [true, true, false]);
  const [web, opciones] = await cuenta(null, false);
  assert.deepEqual(ve(web), [true, true, false]);
  assert.equal(opciones, undefined, 'la web sigue creando la conexión igual que antes');
});

// Signs in with Google from a session without account. `respuestas` is what each trip to Google brings back.
async function entraConGoogle({ nativa, respuestas = [], hash = '', guardado = {} }) {
  const pasos = [], sesion = { ...guardado };
  const oauth = n => async o => { pasos.push(n); return { data: { url: n }, error: null }; };
  const w = {
    URLSearchParams,
    FR_CONFIG: { supabaseUrl: 'u', supabaseKey: 'k', google: true },
    sessionStorage: { getItem: k => sesion[k] ?? null, setItem: (k, v) => { sesion[k] = v; }, removeItem: k => { delete sesion[k]; } },
    frNativa: nativa && { plataforma: 'android', web: 'https://web/', volver: 'cl.frozenrites.app://login',
      push: () => ({}), login: async () => respuestas.shift() },
    supabase: { createClient: () => ({
      auth: { getSession: async () => ({ data: { session: { user: { id: 'x', is_anonymous: true } } } }),
        linkIdentity: oauth('vincular'), signInWithOAuth: oauth('entrar'),
        exchangeCodeForSession: async c => { pasos.push('codigo ' + c); return {}; } },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) })
    }) },
    location: { origin: 'https://web', pathname: '/', search: '', hash, reload: () => pasos.push('recargar') }
  };
  w.window = w;
  vm.runInNewContext(readFileSync(new URL('../supa.js', raiz), 'utf8'), w);
  const inicio = w.frBackend();
  const b = await Promise.race([inicio, new Promise(r => setTimeout(r, 30))]);
  return { b, pasos, sesion };
}

test('si ese correo ya tenía cuenta, Google entra a esa cuenta', async () => {
  for (const error_code of ['email_exists', 'identity_already_exists']) {
    const { b, pasos } = await entraConGoogle({ nativa: true, respuestas: [{ error_code }, { code: 'c1' }] });
    await b.cuenta.con('google');
    assert.deepEqual(pasos, ['vincular', 'entrar', 'codigo c1', 'recargar']);
  }
  const mal = await entraConGoogle({ nativa: true, respuestas: [{ error_code: 'otro', error_description: 'no' }] });
  await assert.rejects(mal.b.cuenta.con('google'), /no/);
  assert.deepEqual(mal.pasos, ['vincular']);

  // Website: it leaves for Google, comes back with the error in the address and goes on by itself, once.
  const ida = await entraConGoogle({});
  await ida.b.cuenta.con('google');
  assert.equal(ida.sesion['fr-entrar'], 'google');
  const vuelta = await entraConGoogle({ hash: '#error=x&error_code=email_exists', guardado: ida.sesion });
  assert.deepEqual([vuelta.b, vuelta.pasos, vuelta.sesion], [undefined, ['entrar'], {}]);
  const otra = await entraConGoogle({ hash: '#error=x&error_code=email_exists' });
  assert.ok(otra.b); assert.deepEqual(otra.pasos, []);
});

test('la página del fanzine se comparte como imagen desde un archivo temporal', async () => {
  const { ventana, n, llamadas } = telefono();
  ventana.FileReader = class { readAsDataURL() { this.result = 'data:image/jpeg;base64,QUJD'; this.onload(); } };
  await n.compartirImagen({ name: 'fanzine.jpg' });
  assert.deepEqual(plano(llamadas[0]), ['Filesystem.writeFile', { path: 'fanzine.jpg', data: 'QUJD', directory: 'CACHE' }]);
  assert.equal(llamadas[1][0], 'Share.share');
});
