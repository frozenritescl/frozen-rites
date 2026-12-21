import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const raiz = new URL('../', import.meta.url);
const lee = f => readFileSync(new URL(f, raiz), 'utf8');
const html = lee('www/index.html');

// Loads nativa.js with a pretend phone and returns what it did.
function telefono({ guardado = {}, permiso = 'granted' } = {}) {
  const llamadas = [], oyentes = {};
  const caja = new Map(Object.entries(guardado).map(([k, v]) => [k, JSON.stringify(v)]));
  const respuestas = { requestPermissions: { display: permiso }, checkPermissions: { display: permiso } };
  const plugin = nombre => new Proxy({}, {
    get: (_, metodo) => metodo === 'addListener'
      ? (evento, f) => { oyentes[evento] = f; }
      : async datos => { llamadas.push([`${nombre}.${metodo}`, datos]); return respuestas[metodo] || {}; }
  });
  const ventana = {
    Capacitor: { registerPlugin: plugin, getPlatform: () => 'ios' },
    document: { querySelector: () => ({ content: 'abc' }), addEventListener() {}, scripts: [] },
    localStorage: { getItem: k => caja.get(k) ?? null, setItem: (k, v) => caja.set(k, v) },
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

test('lee la agenda de la página publicada, con el formato de hoy y el nuevo', () => {
  const { _ } = telefono();
  assert.ok(_.extraer(html).cs.length > 10);
  assert.ok(_.extraer(html.replace('const DATA=window.frDatos||', 'const DATA=')).cs.length > 10);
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

test('en iPhone, Google y Facebook aparecen solo junto a Apple', async () => {
  const cuenta = async (plataforma, apple) => {
    let opciones;
    const w = {
      FR_CONFIG: { supabaseUrl: 'u', supabaseKey: 'k', google: true, facebook: true, apple },
      frNativa: plataforma && { plataforma, web: 'https://web/', volver: 'cl.frozenrites.app://login' },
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
