// Capturas de la pendiente en Chrome headless con datos REALES (DEM de AWS, imagen Esri, OSM por osm.lat): servidor local con el acceso
// desactivado (solo para esta prueba), sin service worker, y simulación de deuteranopía con un filtro SVG (matriz de Machado 2009, RGB lineal).
// Uso: node tests/daltonismo/capturas.mjs <antes|despues> [carpeta de salida]
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, normalize, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';

const fase = process.argv[2] || 'antes', RAIZ = resolve(new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const SALIDA = resolve(process.argv[3] || join(RAIZ, 'docs/daltonismo-capturas'));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const espera = ms => new Promise(r => setTimeout(r, ms));

const srv = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), ruta = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  if (ruta === '/firebase-config.js') { res.setHeader('content-type', 'text/javascript'); return res.end("window.PERISEI_FIREBASE={apiKey:'PEGAR_AQUI'};window.PERISEI_DOMAINS=['aerocivil.gov.co'];"); }
  const f = normalize(join(RAIZ, ruta));
  if (!f.startsWith(RAIZ)) { res.statusCode = 403; return res.end(); }
  try { const b = await readFile(f); res.setHeader('content-type', MIME[extname(f)] || 'application/octet-stream'); res.end(b); } catch { res.statusCode = 404; res.end('no'); }
}).listen(0);
const PUERTO = srv.address().port;

const perfil = await mkdtemp(join(tmpdir(), 'perisei-cap-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9344', `--user-data-dir=${perfil}`, '--no-first-run', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 50 && !ws; i++) { await espera(300); try { const j = await (await fetch('http://127.0.0.1:9344/json/version')).json(); ws = new WebSocket(j.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); } catch { ws = null; } }
if (!ws) throw new Error('No conecta con Chrome');
let n = 0; const pend = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { const { ok, no } = pend.get(d.id); pend.delete(d.id); d.error ? no(new Error(JSON.stringify(d.error))) : ok(d.result); } };
const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++n; pend.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

const FILTRO = `(() => { if (document.getElementById('cvd')) return; const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('width', 0); s.setAttribute('height', 0); s.style.position = 'absolute';
  s.innerHTML = '<filter id="cvd" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="0.367322 0.860646 -0.227968 0 0  0.280085 0.672501 0.047413 0 0  -0.011820 0.042940 0.968881 0 0  0 0 0 1 0"/></filter>'; document.body.appendChild(s); })()`;

async function sesion(ancho, alto, movil, tema) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const c = (m, p) => cdp(m, p, sessionId);
  await c('Page.enable'); await c('Runtime.enable'); await c('Network.enable'); await c('Network.setBypassServiceWorker', { bypass: true });
  await c('Emulation.setDeviceMetricsOverride', { width: ancho, height: alto, deviceScaleFactor: movil ? 2 : 1, mobile: movil });
  if (movil) await c('Emulation.setTouchEmulationEnabled', { enabled: true });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('perisei:tema','${tema}')}catch(e){}` });
  const ev = async expr => { const r = await c('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'error en la página'); return r.result.value; };
  return { c, ev, cerrar: () => cdp('Target.closeTarget', { targetId }) };
}
async function esperarListo(ev, oaci) {
  for (let i = 0; i < 120; i++) { const t = await ev(`(document.getElementById('sr')||{}).textContent||''`); if (t.includes('Listo: ' + oaci)) break; if (i === 119) throw new Error('No cargó ' + oaci + ': ' + t); await espera(1000); }
  await ev(`new Promise(r => { const t = setInterval(() => { if (map.loaded() && !map.isMoving() && map.areTilesLoaded()) { clearInterval(t); r(); } }, 300); })`);
  await espera(2500);
}
async function foto(s, nombre, clip) {
  const { data } = await s.c('Page.captureScreenshot', { format: 'jpeg', quality: 72, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  writeFileSync(join(SALIDA, nombre), Buffer.from(data, 'base64')); console.log('  ' + nombre);
}

await mkdir(SALIDA, { recursive: true });
const AEROS = [['SKYP', 'llano'], ['SKMD', 'relieve']].filter(([o]) => !process.env.SOLO || process.env.SOLO.split(',').includes(o)), VISTAS = [['d', 1280, 800, false], ['m', 390, 844, true]];
for (const [oaci, etq] of AEROS) for (const [v, w, h, mov] of VISTAS) for (const tema of ['dark', 'light']) {
  const s = await sesion(w, h, mov, tema);
  await s.c('Page.navigate', { url: `http://127.0.0.1:${PUERTO}/index.html` });
  await esperarListo(s.ev, 'SKYP');
  if (oaci !== 'SKYP') { await s.ev(`document.getElementById('code').value='${oaci}'; document.getElementById('go').click()`); await esperarListo(s.ev, oaci); }
  const base = `${fase}-${oaci}-${etq}-${v}-${tema}`;
  await foto(s, `${base}-normal.jpg`);
  await s.ev(FILTRO); await s.ev(`document.documentElement.style.filter='url(#cvd)'`); await espera(500);
  await foto(s, `${base}-deuteranopia.jpg`);
  await s.ev(`document.documentElement.style.filter=''`);
  if (v === 'd') {                                // recorte de la leyenda (barra con marcas) en normal y con simulación
    const r = await s.ev(`(() => { const e = document.getElementById('legend'); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x - 6, y: b.y - 6, width: b.width + 12, height: b.height + 12 }; })()`);
    await espera(300); await foto(s, `${base}-leyenda-normal.jpg`, r);
    await s.ev(`document.documentElement.style.filter='url(#cvd)'`); await espera(300); await foto(s, `${base}-leyenda-deuteranopia.jpg`, r);
    await s.ev(`document.documentElement.style.filter=''`);
    if (oaci === 'SKMD' && tema === 'dark') for (const b of ['osm', 'none']) {           // mapa base OSM y sin base
      await s.ev(`(() => { const sel = document.getElementById('base'); sel.value = '${b}'; sel.dispatchEvent(new Event('change', { bubbles: true })); window.scrollTo(0, 0); })()`); await espera(3500);
      await foto(s, `${base}-base-${b}-normal.jpg`);
    }
  }
  await s.cerrar();
}
ws.close(); chrome.kill(); srv.close(); await espera(500); await rm(perfil, { recursive: true, force: true }).catch(() => {});
process.exit(0);
