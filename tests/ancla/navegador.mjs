// Posición de los pines de la estación y de «Ubicar» contra su coordenada (map.project), en Chrome headless con Firestore simulado y RELIEVE REAL (no se bloquea el DEM).
// Uso: node tests/ancla/navegador.mjs [carpeta]   ·   MEDIR=1 imprime la tabla sin comprobar
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, normalize, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const RAIZ = resolve(new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), SALIDA = resolve(process.argv[2] || join(RAIZ, 'docs/ancla-capturas'));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const espera = ms => new Promise(r => setTimeout(r, ms));
const srv = createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html'));
  if (ruta === '/firebase-config.js') { res.setHeader('content-type', 'text/javascript'); return res.end("window.PERISEI_FIREBASE={apiKey:'PEGAR_AQUI'};window.PERISEI_DOMAINS=['aerocivil.gov.co'];"); }
  const f = normalize(join(RAIZ, ruta)); if (!f.startsWith(RAIZ)) { res.statusCode = 403; return res.end(); }
  try { const b = await readFile(f); res.setHeader('content-type', MIME[extname(f)] || 'application/octet-stream'); res.end(b); } catch { res.statusCode = 404; res.end('no'); }
}).listen(0);
const PUERTO = srv.address().port, PORT_CDP = 9361;
const perfil = await mkdtemp(join(tmpdir(), 'perisei-anc-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT_CDP}`, `--user-data-dir=${perfil}`, '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-dev-shm-usage', '--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 150 && !ws; i++) { await espera(100); try { const j = await (await fetch(`http://127.0.0.1:${PORT_CDP}/json/version`)).json(); ws = new WebSocket(j.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); } catch { ws = null; } }
if (!ws) throw new Error('No conecta con Chrome');
let n = 0; const pend = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (process.env.DEPURA && d.method === 'Runtime.exceptionThrown') console.log('EXC', JSON.stringify(d.params.exceptionDetails).slice(0, 400)); if (process.env.DEPURA && d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') console.log('CONSOLA', JSON.stringify(d.params.args.map(a => a.value || a.description)).slice(0, 300)); if (d.id && pend.has(d.id)) { const { ok, no } = pend.get(d.id); pend.delete(d.id); d.error ? no(new Error(JSON.stringify(d.error))) : ok(d.result); } };
const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++n; pend.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

const COORD = { cierre: [5.322555, -72.386489], cierre2: [5.3232, -72.3850], cierre3: [5.3238, -72.3835], viejo: [5.3250, -72.3796], puente: [5.3185, -72.3865], hospital: [5.3203, -72.3855], sei: [5.3170, -72.3880] };
const SIM = `(() => {
  const EMAIL = 'editor@aerocivil.gov.co', pts = new Map(), subs = [];
  const ts = d => ({ toDate: () => d }), hoy = ts(new Date()), viejo = ts(new Date(Date.now() - 1500 * 864e5));
  const C = ${JSON.stringify(COORD)};
  pts.set('c1', { tipo: 'cierre', motivo: 'obra', nombre: 'Impedimento vigente', nota: '', lat: C.cierre[0], lon: C.cierre[1], verificado: hoy, vence: null });
  pts.set('c1b', { tipo: 'cierre', motivo: 'derrumbe', nombre: 'Impedimento vigente 2', nota: '', lat: C.cierre2[0], lon: C.cierre2[1], verificado: hoy, vence: null });
  pts.set('c1c', { tipo: 'cierre', motivo: 'inundacion', nombre: 'Impedimento vigente 3', nota: '', lat: C.cierre3[0], lon: C.cierre3[1], verificado: hoy, vence: null });
  pts.set('c2', { tipo: 'cierre', motivo: 'obra', nombre: 'Impedimento viejo', nota: '', lat: C.viejo[0], lon: C.viejo[1], verificado: ts(new Date(Date.now() - 90 * 864e5)), vence: null });
  pts.set('r1', { tipo: 'puente', nombre: 'Puente', nota: '', lat: C.puente[0], lon: C.puente[1], verificado: hoy, vence: null });
  pts.set('s1', { tipo: 'hospital', nombre: 'Hospital de la estación', nota: '', lat: C.hospital[0], lon: C.hospital[1], verificado: viejo, vence: null });
  pts.set('estacion-sei', { tipo: 'estacionsei', nombre: 'Estación SEI', nota: '', lat: C.sei[0], lon: C.sei[1], verificado: viejo, vence: null });
  const snap = vacio => ({ metadata: { fromCache: false }, forEach(fn) { if (!vacio) pts.forEach((v, id) => fn({ id, data: () => v })); } });
  window.PERISEI_FS = { email: EMAIL, db: {}, token: async () => 't', F: {
    doc: (a, ...p) => ({ p: (a && a.p ? a.p + '/' : '') + p.join('/') }), collection: (_, ...p) => ({ p: p.join('/') }),
    getDoc: async () => ({ exists: () => true, data: () => ({ editores: [EMAIL] }) }),
    onSnapshot: (r, cb) => { subs.push(cb); setTimeout(() => cb(snap(!/SKYP/.test(r.p))), 50); return () => {}; },
    setDoc: async () => {}, updateDoc: async () => {}, deleteDoc: async () => {}, serverTimestamp: () => 'TS', Timestamp: { fromDate: d => ts(d) } } };
  const f0 = window.fetch; window.fetch = (u, o) => /overpass|osm\\.lat/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ elements: [{ type: 'node', id: 1, lat: 5.3260, lon: -72.3900, tags: { amenity: 'hospital', name: 'Hospital OSM' } }] }), { headers: { 'content-type': 'application/json' } })) : f0(u, o);
})()`;

async function sesion(ancho, alto) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const c = (m, p) => cdp(m, p, sessionId);
  await c('Page.enable'); await c('Runtime.enable'); await c('Network.enable'); await c('Network.setBypassServiceWorker', { bypass: true });
  await c('Network.setBlockedURLs', { urls: ['*arcgisonline.com*', '*tile.openstreetmap.org*'] });   // solo la imagen base se omite: el RELIEVE es real (un desfase por relieve solo aparece con terreno)
  await c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });   // el pulso corre: no se desactiva
  await c('Emulation.setDeviceMetricsOverride', { width: ancho, height: alto, deviceScaleFactor: 1, mobile: false });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.clear()}catch(e){}` });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: SIM });
  const ev = async expr => { const r = await c('Runtime.evaluate', { expression: `(async () => { const r = await (${expr}); try { return JSON.parse(JSON.stringify(r === undefined ? null : r)); } catch { return null; } })()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'error en la página'); return r.result.value; };
  await c('Page.navigate', { url: `http://127.0.0.1:${PUERTO}/` });
  for (let i = 0; i < 960; i++) { const t = await ev(`(document.getElementById('sr')||{}).textContent||''`).catch(() => ''); if (t.includes('Listo: SKYP')) break; if (i === 959) throw new Error('No cargó SKYP: ' + t); await espera(250); }
  await ev(`['slope', 'hillshade', 'grid'].forEach(l => { const k = document.querySelector('[data-l=' + l + ']'); if (k && k.checked) k.click(); })`);
  return { c, ev, cerrar: () => cdp('Target.closeTarget', { targetId }) };
}
let ok = 0, mal = 0; const chk = (c, d) => { c ? ok++ : mal++; console.log(`${c ? 'OK   ' : 'FALLA'} ${d}`); };
const quieto = s => s.ev(`new Promise(r => { const t0 = Date.now(), t = setInterval(() => { if ((map.loaded() && !map.isMoving()) || Date.now() - t0 > 90000) { clearInterval(t); r(); } }, 300); })`);

/* Medición en la página. Para cada pin, la coordenada (map.project) frente a la PUNTA VISIBLE del dibujo:
   · DOM: el lienzo del dibujo (elemento interno, con el pulso corriendo); la punta del triángulo es el borde inferior del lienzo; la de la gota de Ubicar está al 71/72.
   · capa: el borde inferior de la caja del icono (icon-padding 0).
   Además la punta se busca en los píxeles de una captura (último píxel blanco/rojo en la columna de la coordenada). */
const MIDE = `(function () {
  const off = map.getContainer().getBoundingClientRect(), out = [];
  const C = ${JSON.stringify(COORD)}, ll = k => [C[k][1], C[k][0]];
  const punta = (nombre, canvas, lonlat, extra, f = 1) => { const r = canvas.getBoundingClientRect(), P = map.project(lonlat);
    out.push({ nombre, dx: r.left + r.width / 2 - off.left - P.x, dy: r.top + r.height * f - off.top - P.y, px: P.x + off.left, py: P.y + off.top, ...extra }); };
  [...document.querySelectorAll('.imp')].forEach(m => {                         // cada marcador DOM de impedimento: su coordenada es la del punto de la estación
    const p = [...est.pts.values()].find(q => q.nombre === m.getAttribute('aria-label').split(', ').slice(1).join(', ') || m.getAttribute('aria-label').endsWith(q.nombre));
    if (p) punta('impedimento ' + p.id + ' (DOM)', m.querySelector('.imp-pin canvas'), [p.lon, p.lat], { anim: m.querySelector('.imp-pin').getAnimations().length });
  });
  const lp = document.querySelector('.locpin canvas'); if (lp && loc) punta('Ubicar (DOM)', lp, [loc.lon, loc.lat], {}, 71 / 72);
  const capa = (nombre, id, k) => { const P = map.project(ll(k)); let y1 = -1e9, ok = false;
    for (let dy = -40; dy <= 40; dy++) for (let dx = -16; dx <= 16; dx += 4) if (map.queryRenderedFeatures([P.x + dx, P.y + dy], { layers: ['est'] }).some(q => q.properties.id === id)) { y1 = Math.max(y1, P.y + dy); ok = true; }
    if (ok) out.push({ nombre, dx: 0, dy: y1 - P.y }); };
  capa('impedimento viejo (capa)', 'c2', 'viejo'); capa('puente (capa)', 'r1', 'puente'); capa('servicio hospital (capa)', 's1', 'hospital'); capa('Estación SEI (capa)', 'estacion-sei', 'sei');
  return out;
})()`;

/* Píxeles: en una captura, desde la coordenada hacia abajo y arriba, el último píxel claro (blanco o rojo del pin) de la columna; el anillo del pulso se oculta solo en esta lectura. */
const PIXELES = async (s, px, py) => {
  await s.ev(`(() => { const e = document.createElement('style'); e.id = 'sinanillo'; e.textContent = '.imp-ring{display:none!important}'; document.head.append(e); })()`);
  await espera(200);
  const { data } = await s.c('Page.captureScreenshot', { format: 'png' });
  await s.ev(`document.getElementById('sinanillo').remove()`);
  return s.ev(`new Promise(ok => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const X = Math.round(${px}), Y = Math.round(${py}); let ult = null;
    for (let y = Y - 90; y <= Y + 60; y++) for (let dx = -1; dx <= 1; dx++) { const d = x.getImageData(X + dx, y, 1, 1).data; if (d[0] > 200 && d[3] > 0 && (d[1] > 200 || (d[1] < 90 && d[2] < 90))) ult = y; }
    ok(ult === null ? null : ult - Y); }; im.src = 'data:image/png;base64,${data}'; })`);
};

const TOL = 1;
try {
  const s = await sesion(1280, 800);
  await s.ev(`(() => { $('loctxt').value = '${COORD.cierre[0]}, ${COORD.cierre[1]}'; $('locgo').click(); })()`);
  
  await s.ev("map.setLayoutProperty('est', 'icon-padding', 0)"); await espera(500);
  const filas = [];
  for (const pitch of [0, 60]) for (const zoom of [12, 15, 17]) {
    await s.ev(`map.jumpTo({ center: [${COORD.cierre[1]}, ${COORD.cierre[0]}], zoom: ${zoom}, pitch: ${pitch}, bearing: 0 })`); await quieto(s); await espera(500);
    const m = await s.ev(MIDE);
    for (const r of m) {
      if (r.nombre.includes('(DOM)')) {
        const vis = zoom >= 15 && r.px > 330 && r.px < 1250 && r.py > 60 && r.py < 780; r.pix = vis ? await PIXELES(s, r.px, r.py) : null;   // fuera de la vista o bajo el panel: sin lectura de píxeles
      }
      filas.push({ pitch, zoom, ...r });
    }
  }
  console.log('\npitch zoom pin                                dx(px)  dy-punta(px)  píxeles-dy  pulso');
  for (const r of filas) console.log(String(r.pitch).padEnd(5), String(r.zoom).padEnd(4), r.nombre.padEnd(34), r.dx.toFixed(1).padStart(6), r.dy.toFixed(1).padStart(10), String(r.pix === undefined || r.pix === null ? '-' : r.pix).padStart(11), String(r.anim ?? '-').padStart(6));
  if (!process.env.MEDIR) for (const r of filas) {
    chk(Math.abs(r.dy) <= TOL && Math.abs(r.dx) <= TOL, `${r.nombre}, pitch ${r.pitch}, zoom ${r.zoom}: punta a ${r.dy.toFixed(1)} px (vertical) y ${r.dx.toFixed(1)} px (horizontal) de su coordenada`);
    if (r.pix !== undefined && r.pix !== null) chk(Math.abs(r.pix) <= 4, `${r.nombre}, pitch ${r.pitch}, zoom ${r.zoom}: el último píxel claro del dibujo está a ${r.pix} px de la coordenada (≤ 4: borde claro y antialias de la punta)`);
    if (r.nombre === 'impedimento c1 (DOM)' && r.pix != null) { const u = filas.find(q => q.nombre === 'Ubicar (DOM)' && q.pitch === r.pitch && q.zoom === r.zoom); chk(u && u.pix != null && Math.abs(u.pix - r.pix) <= 1, `pitch ${r.pitch}, zoom ${r.zoom}: la punta del impedimento coincide con la de «Ubicar» en la misma coordenada (diferencia ${u && u.pix != null ? u.pix - r.pix : '?'} px)`); }
    if (r.anim !== undefined) chk(r.anim > 0, `${r.nombre}: el pulso corre (${r.anim} animación)`);
  }
  await s.cerrar();
} finally { try { ws.close(); } catch {} chrome.kill(); srv.close(); }
if (!process.env.MEDIR) { console.log(`\n${ok} OK, ${mal} FALLAN`); process.exit(mal ? 1 : 0); }
process.exit(0);
