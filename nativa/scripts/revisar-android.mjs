// Drives the app installed in the emulator through its web view (debug builds only) and checks the phone features.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';

const adb = c => execSync('adb ' + c, { encoding: 'utf8' }).trim();
adb(`forward tcp:9222 localabstract:webview_devtools_remote_${adb('shell pidof cl.frozenrites.app')}`);
const [pagina] = await (await fetch('http://localhost:9222/json')).json();
const ws = new WebSocket(pagina.webSocketDebuggerUrl);
await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
let n = 0;
const manda = (method, params) => ws.send(JSON.stringify({ id: ++n, method, params }));
const evalua = expression => new Promise((ok, mal) => {
  const id = ++n;
  const oye = e => {
    const r = JSON.parse(e.data);
    if (r.id !== id) return;
    ws.removeEventListener('message', oye);
    const x = r.result?.exceptionDetails;
    x ? mal(new Error(x.exception?.description || x.text)) : ok(r.result.result.value);
  };
  ws.addEventListener('message', oye);
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
});
const espera = ms => new Promise(r => setTimeout(r, ms));
const pendientes = () => evalua(`Capacitor.registerPlugin('LocalNotifications').getPending().then(r => r.notifications.map(x => x.title))`);

assert.equal(await evalua('window.frNativa.plataforma'), 'android');
assert.ok(await evalua(`document.querySelectorAll('#list .ev').length`) > 0, 'la agenda se ve');
const altos = await evalua(`[parseFloat(getComputedStyle(document.querySelector('.top')).paddingTop), document.fonts.check('16px "Special Elite"'), screen.height - innerHeight]`);
// Chromium 140+ gives the page the full screen and the header adds the padding. Before that, Capacitor shrinks the web view.
assert.ok(altos[0] > 10 || altos[2] > 20, 'la cabecera deja libre la barra del teléfono'); assert.ok(altos[1], 'las letras están en la app');

// The list comes from frozenrites.cl. Its server may be busy, so what loads is reported, not required.
execSync('adb exec-out screencap -p > /tmp/efemerides.png', { shell: '/bin/bash' });
const efemerides = await evalua(`(() => { const L = [...document.querySelectorAll('.efs .efe')]; return [L.length, L.filter(e => { const i = e.querySelector('img'); return i && i.complete && i.naturalWidth > 0; }).length]; })()`);
console.log('respuesta de frozenrites.cl:', await evalua(`fetch('https://frozenrites.cl/efemerides.json', { credentials: 'omit' }).then(async r => [r.status, (await r.text()).slice(0, 160)]).catch(e => String(e))`));
console.log('efemérides en el banner, y con su imagen cargada:', efemerides);
assert.ok(await evalua(`[...document.querySelectorAll('nav.tabs button')].every(b => b.scrollWidth <= b.clientWidth + 1)`), 'los nombres de abajo caben');

await evalua(`document.querySelector('#list .ev').click()`);
await evalua(`document.querySelector('#natRec').click()`); await espera(2500);
const titulos = await pendientes();
console.log('avisos programados:', titulos);
assert.equal(titulos.length, 2);
execSync('adb exec-out screencap -p > /tmp/ficha.png', { shell: '/bin/bash' });

await evalua(`document.querySelector('#natRec').click()`); await espera(1500);
assert.deepEqual(await pendientes(), [], 'el aviso se puede quitar');
// One press must be enough. A busy emulator can take longer than a second to deliver it.
adb('shell input keyevent 4');
const abiertas = () => evalua(`document.querySelectorAll('.sheet.on').length`);
for (let i = 0; i < 20 && await abiertas(); i++) await espera(500);
assert.equal(await abiertas(), 0, 'el botón Atrás cierra la ficha');
// A band video opens inside the app and leaves on its own when the app goes to the background.
assert.equal(await evalua('location.origin'), 'https://cl.frozenrites.app');
assert.ok(await evalua(`(() => { for (const e of document.querySelectorAll('#list .ev')) { e.click(); if (document.querySelector('.sheet.on .ytb')) return true; document.querySelector('.sheet.on [data-close]').click(); } return false; })()`), 'hay una tocata con video');
await evalua(`(() => { const b = document.querySelector('.sheet.on .ytb button'); b.scrollIntoView({ block: 'center' }); b.click(); })()`); await espera(12000);
const video = await evalua(`(() => { const f = document.querySelector('.ytb iframe').getBoundingClientRect(); return [f.width, f.height, document.querySelectorAll('.spb').length]; })()`);
console.log('video de la banda:', video);
assert.ok(video[0] >= 200 && video[1] >= 200, 'YouTube pide al menos 200 x 200'); assert.equal(video[2], 0, 'Spotify no va dentro de la app');
execSync('adb exec-out screencap -p > /tmp/video.png', { shell: '/bin/bash' });
adb('shell input keyevent 3'); await espera(3000);
assert.equal(await evalua(`document.querySelectorAll('.ytb iframe').length`), 0, 'el video no sigue sonando con la app cerrada');
adb('shell am start -W -n cl.frozenrites.app/.LauncherActivity'); await espera(3000);
// Map previews load inside the concert sheet. A link inside a map that asks for a new window must open outside the app.
await evalua(`(() => { document.querySelector('.sheet.on [data-close]')?.click(); localStorage.setItem('fr-desde', 'Plaza de Maipú'); location.reload(); })()`); await espera(5000);
await evalua(`(() => { for (const e of document.querySelectorAll('#list .ev')) { e.click(); if (document.querySelector('.sheet.on [data-ir]')) return; document.querySelector('.sheet.on [data-close]').click(); } })()`);
for (const cual of ['auto', 'waze']) {
  await evalua(`document.querySelector('[data-ir="${cual}"]').click()`); await espera(500);
  const src = await evalua(`(() => { const f = document.querySelector('#irV iframe'); f?.scrollIntoView({ block: 'center' }); return f?.src || ''; })()`); await espera(9000);
  console.log('mapa', cual + ':', src);
  assert.match(src, cual === 'waze' ? /^https:\/\/embed\.waze\.com\// : /^https:\/\/www\.google\.com\/maps/);
  execSync(`adb exec-out screencap -p > /tmp/mapa-${cual}.png`, { shell: '/bin/bash' });
}
const enlace = await evalua(`(async () => {
  const f = document.createElement('iframe'); f.srcdoc = '<a target="_blank" href="https://www.google.com/maps?q=Santiago" style="position:fixed;inset:0;background:#fff">mapa</a>';
  document.querySelector('#irV').replaceChildren(f); await new Promise(r => f.onload = r); f.scrollIntoView({ block: 'center' });
  const r = f.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];
})()`);
for (const type of ['mousePressed', 'mouseReleased']) manda('Input.dispatchMouseEvent', { type, x: enlace[0], y: enlace[1], button: 'left', clickCount: 1 });
await espera(4000);
const delante = adb('shell dumpsys activity activities').match(/(?:topResumedActivity|ResumedActivity)[=:].*/)?.[0] || '';
console.log('al tocar un enlace del mapa queda delante:', delante);
assert.doesNotMatch(delante, /cl\.frozenrites\.app/, 'el enlace del mapa abre fuera de la app');
adb('shell am start -W -n cl.frozenrites.app/.LauncherActivity'); await espera(2000);
assert.equal(await evalua('location.origin'), 'https://cl.frozenrites.app', 'el mapa no reemplaza a la app');
const agenda = await evalua(`fetch(frNativa.web + 'index.html').then(r => r.text()).then(t => frNativa._.extraer(t).cs.length)`);
assert.ok(agenda > 0); console.log('conciertos leídos de la página publicada:', agenda);
const token = await evalua(`(async () => {
  const P = Capacitor.registerPlugin('PushNotifications');
  const r = new Promise((ok, mal) => { P.addListener('registration', x => ok(x.value)); P.addListener('registrationError', x => mal(new Error(x.error))); setTimeout(() => mal(new Error('Firebase no respondió')), 45000); });
  await P.register(); return r;
})()`);
assert.ok(token.length > 100); console.log('Firebase le dio dirección de avisos a este teléfono');
console.log('Android: todo bien');
ws.close();
