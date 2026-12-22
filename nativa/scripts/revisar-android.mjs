// Drives the app installed in the emulator through its web view (debug builds only) and checks the phone features.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';

const adb = c => execSync('adb ' + c, { encoding: 'utf8' }).trim();
adb(`forward tcp:9222 localabstract:webview_devtools_remote_${adb('shell pidof cl.frozenrites.app')}`);
const [pagina] = await (await fetch('http://localhost:9222/json')).json();
const ws = new WebSocket(pagina.webSocketDebuggerUrl);
await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
let n = 0;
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
