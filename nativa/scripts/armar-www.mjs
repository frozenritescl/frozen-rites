// Copies the web app of this repository into nativa/www, ready to be packed in the iPhone / Android app.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const nativa = join(aqui, '..'), web = join(nativa, '..'), www = join(nativa, 'www');
const lee = f => readFileSync(join(web, f), 'utf8');

rmSync(www, { recursive: true, force: true });
mkdirSync(join(www, 'fuentes'), { recursive: true });

let html = lee('index.html');
// Every replacement must match exactly once: if the web page changes shape, stop instead of packing a broken app.
function cambia(que, por) {
  const n = html.split(que).length - 1;
  if (n !== 1) throw new Error(`index.html cambió: esperaba 1 vez y encontré ${n}: ${que.slice(0, 90)}`);
  html = html.replace(que, () => por);
}

const FUENTES = [['Pirata One', 'pirata-one', 400], ['Germania One', 'germania-one', 400],
  ['Special Elite', 'special-elite', 400], ['Courier Prime', 'courier-prime', 400], ['Courier Prime', 'courier-prime', 700]];
const css = FUENTES.map(([familia, id, peso]) => {
  const f = `${id}-latin-${peso}-normal.woff2`;
  cpSync(join(nativa, 'node_modules/@fontsource', id, 'files', f), join(www, 'fuentes', f));
  return `@font-face{font-family:"${familia}";font-weight:${peso};font-display:block;src:url(${f}) format("woff2")}`;
}).join('\n');
writeFileSync(join(www, 'fuentes/fuentes.css'), css + '\n');

const build = createHash('sha256').update(html).digest('hex').slice(0, 12);
const enlace = html.match(/<link href="https:\/\/fonts\.googleapis\.com\/css2[^>]*>/);
if (!enlace) throw new Error('index.html cambió: no encontré las fuentes de Google');
for (const [, f] of enlace[0].matchAll(/family=([^:&"]+)/g)) {
  const familia = f.replaceAll('+', ' ');
  if (!FUENTES.some(([x]) => x === familia)) throw new Error(`Falta empaquetar la letra ${familia}: agregarla en FUENTES`);
}
// Without the Firebase file, asking Android for a push token closes the app: the button only appears when it exists.
const avisos = existsSync(join(nativa, 'android/app/google-services.json'));
cambia(enlace[0], `<link href="fuentes/fuentes.css" rel="stylesheet">\n<meta name="fr-build" content="${build}">\n<meta name="fr-avisos" content="${avisos ? 'android' : ''}">`);
cambia('<link rel="preconnect" href="https://fonts.googleapis.com">\n', '');
html = html.replace('<link rel="manifest" href="manifest.webmanifest">\n', '');
cambia('</head>', '<link href="nativa.css" rel="stylesheet">\n</head>');
cambia('<script src="config.js"></script>', '<script src="capacitor.js"></script>\n<script src="nativa.js"></script>\n<script src="config.js"></script>');
cambia("<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{})</script>\n", '');
writeFileSync(join(www, 'index.html'), html);

for (const f of ['config.js', 'supa.js', 'vendor', 'icon-192.png', 'favicon-48.png', 'favicon.ico']) cpSync(join(web, f), join(www, f), { recursive: true });
for (const f of ['nativa.js', 'nativa.css']) cpSync(join(nativa, 'src', f), join(www, f));
cpSync(join(nativa, 'node_modules/@capacitor/core/dist/capacitor.js'), join(www, 'capacitor.js'));
console.log(`www listo (${build}), avisos a distancia: ${avisos ? 'sí' : 'no, falta android/app/google-services.json'}`);
