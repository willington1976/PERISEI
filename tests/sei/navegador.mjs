// Pin de ubicación y Estación SEI en Chrome headless con Firestore SIMULADO (no toca Firebase) y Overpass simulado.
// Acceso desactivado solo en esta prueba (firebase-config falso). Uso: node tests/sei/navegador.mjs [carpeta de capturas]
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, normalize, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const RAIZ = resolve(new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), SALIDA = resolve(process.argv[2] || join(RAIZ, 'docs/sei-capturas'));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const espera = ms => new Promise(r => setTimeout(r, ms));
const srv = createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html'));
  if (ruta === '/firebase-config.js') { res.setHeader('content-type', 'text/javascript'); return res.end("window.PERISEI_FIREBASE={apiKey:'PEGAR_AQUI'};window.PERISEI_DOMAINS=['aerocivil.gov.co'];"); }
  const f = normalize(join(RAIZ, ruta)); if (!f.startsWith(RAIZ)) { res.statusCode = 403; return res.end(); }
  try { const b = await readFile(f); res.setHeader('content-type', MIME[extname(f)] || 'application/octet-stream'); res.end(b); } catch { res.statusCode = 404; res.end('no'); }
}).listen(0);
const PUERTO = srv.address().port, PORT_CDP = 9356;
const perfil = await mkdtemp(join(tmpdir(), 'perisei-sei-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT_CDP}`, `--user-data-dir=${perfil}`, '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-dev-shm-usage', '--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 150 && !ws; i++) { await espera(100); try { const j = await (await fetch(`http://127.0.0.1:${PORT_CDP}/json/version`)).json(); ws = new WebSocket(j.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); } catch { ws = null; } }
if (!ws) throw new Error('No conecta con Chrome');
let n = 0; const pend = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (process.env.DEPURA && d.method === 'Runtime.exceptionThrown') console.log('EXC', JSON.stringify(d.params.exceptionDetails).slice(0, 400)); if (process.env.DEPURA && d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') console.log('CONSOLA', JSON.stringify(d.params.args.map(a => a.value || a.description)).slice(0, 300)); if (d.id && pend.has(d.id)) { const { ok, no } = pend.get(d.id); pend.delete(d.id); d.error ? no(new Error(JSON.stringify(d.error))) : ok(d.result); } };
const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++n; pend.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

// Firestore simulado + Overpass simulado (un hospital de OSM a ~45 m del servicio de la estación, otro lejos, y unos bomberos junto a él)
const SIM = (editor, conSei) => `(() => { window.__CONSEI = ${conSei};
  const EMAIL = 'editor@aerocivil.gov.co', pts = new Map(), subs = [], writes = (window.__writes = []);
  const ts = d => ({ toDate: () => d });
  const viejo = ts(new Date(Date.now() - 1500 * 864e5));
  pts.set('s1', { tipo: 'hospital', nombre: 'Hospital de la estación', nota: '', lat: 5.3203, lon: -72.3855, verificado: viejo, vence: null });
  pts.set('s2', { tipo: 'bomberos', nombre: 'Bomberos municipales', nota: '', lat: 5.3208, lon: -72.3846, verificado: viejo, vence: null });
  pts.set('s3', { tipo: 'policia', nombre: 'Policía', nota: '', lat: 5.3199, lon: -72.3838, verificado: viejo, vence: null });
  pts.set('s4', { tipo: 'ejercito', nombre: 'Batallón', nota: '', lat: 5.3213, lon: -72.3838, verificado: viejo, vence: null });
  pts.set('r1', { tipo: 'puente', nombre: 'Puente angosto', nota: 'Solo livianos', lat: 5.3185, lon: -72.3865, verificado: ts(new Date(Date.now() - 60 * 864e5)), vence: null });
  if (window.__CONSEI) pts.set('estacion-sei', { tipo: 'estacionsei', nombre: 'Estación SEI', nota: '', lat: 5.3206, lon: -72.3843, verificado: viejo, vence: null });
  const snap = () => ({ metadata: { fromCache: false }, forEach(fn) { pts.forEach((v, id) => fn({ id, data: () => v })); } });
  window.PERISEI_FS = { email: EMAIL, db: {}, token: async () => 't', F: {
    doc: (a, ...p) => ({ p: (a && a.p ? a.p + '/' : '') + p.join('/') }), collection: (_, ...p) => ({ p: p.join('/') }),
    getDoc: async r => { if (!${editor}) throw { code: 'permission-denied' }; return { exists: () => true, data: () => ({ editores: [EMAIL] }) }; },
    onSnapshot: (r, cb) => { subs.push(cb); setTimeout(() => cb(snap()), 50); return () => {}; },
    setDoc: async (ref, d) => { writes.push({ ref: ref.p, d }); pts.set(ref.p.split('/').pop(), { ...d, verificado: ts(new Date()), vence: d.vence ? d.vence : null }); subs.forEach(cb => cb(snap())); },
    updateDoc: async () => {}, deleteDoc: async () => {}, serverTimestamp: () => 'TS', Timestamp: { fromDate: d => ts(d) } } };
  const f0 = window.fetch; window.fetch = (u, o) => /overpass|osm\\.lat/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ elements: [
    { type: 'node', id: 1, lat: 5.31955, lon: -72.3842, tags: { amenity: 'hospital', name: 'Hospital OSM cerca' } },
    { type: 'node', id: 2, lat: 5.3250, lon: -72.384, tags: { amenity: 'hospital', name: 'Hospital OSM lejos' } },
    { type: 'node', id: 3, lat: 5.31955, lon: -72.3841, tags: { amenity: 'fire_station', name: 'Bomberos OSM' } }] }), { headers: { 'content-type': 'application/json' } })) : f0(u, o);
})()`;

async function sesion(ancho, alto, movil, editor, conSei = true) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const c = (m, p) => cdp(m, p, sessionId);
  await c('Page.enable'); await c('Runtime.enable'); await c('Network.enable'); await c('Network.setBypassServiceWorker', { bypass: true }); await c('Network.setBlockedURLs', { urls: ['*arcgisonline.com*', '*tile.openstreetmap.org*', '*elevation-tiles-prod*'] });   // imagen base y relieve no se prueban: no se descargan (ninguna comprobación usa su contenido)
  await c('Emulation.setDeviceMetricsOverride', { width: ancho, height: alto, deviceScaleFactor: movil ? 2 : 1, mobile: movil });
  if (movil) await c('Emulation.setTouchEmulationEnabled', { enabled: true });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.clear()}catch(e){}` });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: SIM(editor, conSei) });
  const ev = async expr => { const r = await c('Runtime.evaluate', { expression: `(async () => { const r = await (${expr}); try { return JSON.parse(JSON.stringify(r === undefined ? null : r)); } catch { return null; } })()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'error en la página'); return r.result.value; };
  await c('Page.navigate', { url: `http://127.0.0.1:${PUERTO}/` });
  for (let i = 0; i < 480; i++) { const t = await ev(`(document.getElementById('sr')||{}).textContent||''`).catch(() => ''); if (t.includes('Listo: SKYP')) break; if (i === 479) throw new Error('No cargó SKYP: ' + t); await espera(250); }
  await ev(`['slope', 'hillshade', 'grid'].forEach(l => { const k = document.querySelector('[data-l=' + l + ']'); if (k && k.checked) k.click(); })`);   // menos trabajo para el render por software
  await ev(`['slope', 'hillshade', 'grid'].forEach(l => { const k = document.querySelector('[data-l=' + l + ']'); if (k && k.checked) k.click(); })`);
  await ev(`new Promise(r => { const t = setInterval(() => { if (map.loaded() && !map.isMoving()) { clearInterval(t); r(); } }, 300); })`); await espera(1500);
  return { c, ev, cerrar: () => cdp('Target.closeTarget', { targetId }) };
}
const foto = async (s, nombre) => { const { data } = await s.c('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(SALIDA, nombre), Buffer.from(data, 'base64')); console.log('  captura', nombre); };
let ok = 0, mal = 0; const chk = (c, d) => { c ? ok++ : mal++; console.log(`${c ? 'OK   ' : 'FALLA'} ${d}`); };
await mkdir(SALIDA, { recursive: true });
const UBICA = lat => `(() => { loctxt.value = '${lat}'; locate(); })()`;
const esperaMapa = s => s.ev(`new Promise(r => { const t = setInterval(() => { if (!map.isMoving()) { clearInterval(t); r(); } }, 300); })`);

try {
  /* ---- editor, escritorio: pin de ubicación sobre servicios, SEI junto a otros servicios ---- */
  let s = await sesion(1280, 800, false, true, true);
  chk(await s.ev(`map.getSource('est').serialize().data.features.some(f => f.properties.ic === 'estacionsei') && !map.getSource('est').serialize().data.features.some(f => /^g-/.test(f.properties.ic) && f.properties.tipo !== 'puente')`), 'capa est: la Estación SEI (1500 días) y los servicios no son grises; solo el puente');
  chk(await s.ev(`map.hasImage('pt-estacionsei') && document.querySelectorAll('#pinleg span').length === 8 && /Estación SEI/.test(document.getElementById('pinleg').textContent)`), 'leyenda de pines: 8 pines, con Estación SEI');
  chk(/Pulsa «Nuevo punto»/.test(await s.ev(`estinfo.textContent`)) && !/Falta ubicar/.test(await s.ev(`estinfo.textContent`)), 'estInfo con Estación SEI: sin la frase «Falta ubicar»');
  await s.ev(`map.jumpTo({ center: [-72.3844, 5.3205], zoom: 16.2, pitch: 0, bearing: 0 })`); await esperaMapa(s); await espera(2500);
  await foto(s, 'sei-junto-a-servicios-escritorio.png');
  await s.ev(`estPopup('estacion-sei')`); await espera(400);
  const pp = await s.ev(`document.querySelector('.maplibregl-popup-content').textContent`);
  chk(/Estación SEI/.test(pp) && /Registrado el/.test(pp) && /km · \d+°/.test(pp) && !/Verificado/.test(pp) && !/Sin verificar/.test(pp) && !/Vence/.test(pp), 'popup de la Estación SEI: Registrado el, distancia y rumbo, sin verificado ni vence (' + pp.slice(0, 120) + ')');
  await s.ev(`popup.remove()`);
  // pin de ubicación encima de un servicio
  await s.ev(UBICA('5.3203, -72.3855')); await espera(1200); await esperaMapa(s); await espera(1500);
  chk(await s.ev(`!!document.querySelector('.locpin canvas') && !document.querySelector('.loc')`), 'Ubicar dibuja el pin (canvas) y no la mira vieja');
  const geo = await s.ev(`(() => { const m = document.querySelector('.locpin').getBoundingClientRect(), p = map.project([loc.lon, loc.lat]), r = document.getElementById('map').getBoundingClientRect(); return { h: Math.round(m.height), w: Math.round(m.width), dx: Math.round((m.left + m.width / 2) - (r.left + p.x)), dy: Math.round(m.bottom - (r.top + p.y)) }; })()`);
  chk(Math.abs(geo.dx) <= 1 && Math.abs(geo.dy) <= 1, 'la punta del pin cae en la coordenada exacta (' + JSON.stringify(geo) + ')');
  chk(await s.ev(`(() => { const e = document.querySelector('.locpin'), r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + 12); return !!top && (top === e || e.contains(top)); })()`), 'el pin de ubicación queda por encima de los pines (el punto de su cabeza lo recibe él)');
  await foto(s, 'pin-ubicacion-sobre-servicio-escritorio.png');
  chk(await s.ev(`map.getSource('locline') && map.getSource('locline').serialize().data.features.length === 1 && /NM/.test(locres.textContent) && !!document.getElementById('lp')`), 'línea desde el ARP, resultado y «Crear punto aquí» siguen');
  await s.ev(`document.querySelector('.locpin').click()`); await espera(400);
  chk(await s.ev(`!!document.getElementById('lq2')`), 'tocar el pin abre «Quitar mira»'); await s.ev(`document.getElementById('lq2').click()`); await espera(200);
  chk(await s.ev(`!document.querySelector('.locpin') && loc === null`), 'Quitar mira lo retira');
  await s.ev(UBICA('5.3203, -72.3855')); await espera(800); await s.ev(`(() => { loctxt.value = ''; locate(); })()`); await espera(300);
  chk(await s.ev(`!document.querySelector('.locpin') && loc === null`), 'campo vacío + Ubicar lo retira');
  await s.ev(UBICA('5.3203, -72.3855')); await espera(800); await s.ev(`document.getElementById('lq').click()`); await espera(300);
  chk(await s.ev(`!document.querySelector('.locpin')`), 'el botón Quitar lo retira');
  // formulario: con Estación SEI ya existente
  await s.ev(`estForm({ lat: 5.322, lng: -72.386 })`); await espera(500);
  chk(await s.ev(`[...document.querySelectorAll('#et optgroup')][0].label === 'Servicios de emergencia' && [...document.querySelectorAll('#et optgroup')][0].querySelector('option[value=estacionsei]') !== null`), 'el select ofrece «Estación SEI» en «Servicios de emergencia»');
  await s.ev(`(() => { et.value = 'estacionsei'; et.onchange(); })()`);
  chk(await s.ev(`document.querySelector('#em').textContent`) === 'Ya hay una Estación SEI: publicar la reemplaza.', 'el formulario avisa que ya hay una Estación SEI');
  chk(await s.ev(`document.querySelector('#en').value === 'Estación SEI' && document.querySelector('#ev').closest('label').hidden`), 'nombre propuesto y sin campo Vence');
  await foto(s, 'formulario-estacion-sei-escritorio.png');
  await s.ev(`document.querySelector('#es').click()`); await espera(500);
  const w = await s.ev(`window.__writes.map(x => ({ ref: x.ref, tipo: x.d.tipo, vence: x.d.vence }))`);
  chk(w.length === 1 && /estaciones\/SKYP\/puntos\/estacion-sei$/.test(w[0].ref) && w[0].tipo === 'estacionsei' && w[0].vence === null, 'publicar escribe en puntos/estacion-sei con vence null (' + JSON.stringify(w) + ')');
  chk(await s.ev(`[...est.pts.keys()].filter(k => est.pts.get(k).tipo === 'estacionsei').length === 1`), 'sigue habiendo una sola Estación SEI (la reemplazó)');
  // editarla: el tipo queda fijo
  await s.ev(`estForm(null, est.pts.get('estacion-sei'))`); await espera(300);
  chk(await s.ev(`document.querySelector('#et').disabled && document.querySelector('#em').textContent === ''`), 'editar la Estación SEI: tipo fijo y sin aviso de reemplazo');
  await s.ev(`popup.remove()`);
  // editar otro punto: no puede volverse Estación SEI
  await s.ev(`estForm(null, est.pts.get('s3'))`); await espera(300);
  chk(await s.ev(`!document.querySelector('#et option[value=estacionsei]')`), 'editar otro punto: la opción «Estación SEI» no aparece');
  await s.ev(`popup.remove()`);
  // diálogo «Por coordenada»: nota de reemplazo
  await s.ev(`document.getElementById('bycoord').click()`); await espera(300);
  chk(await s.ev(`!document.getElementById('cdsei').hidden`), 'el diálogo «Por coordenada» avisa del reemplazo cuando ya hay una');
  await s.ev(`cdno.click()`);
  // dibujos ampliados
  await s.ev(`(() => { const d = document.createElement('div'); d.id = 'hoja'; d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#7d8a6f;display:flex;gap:40px;align-items:flex-end;padding:30px;flex-wrap:wrap';
    const add = (def, h, et) => { const c = pinCanvas(def), i = document.createElement('canvas'); i.width = c.width * h / c.height; i.height = h; const x = i.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, i.width, i.height); const w = document.createElement('div'); w.style.cssText = 'color:#fff;font:12px system-ui;text-align:center'; w.append(i, document.createElement('br'), et); d.append(w); };
    add(LOC_PIN, 30, 'ubicación 30 px'); add(LOC_PIN, 54, '54 px (en el mapa)'); add(LOC_PIN, 144, '144'); add(LOC_PIN, 432, '432 px');
    add(PINS.estacionsei, 30, 'SEI 30 px'); add(PINS.bomberos, 30, 'bomberos 30 px'); add(PINS.estacionsei, 144, 'SEI 144'); add(PINS.bomberos, 144, 'bomberos 144');
    document.body.append(d); })()`); await espera(300);
  await foto(s, 'dibujos-ampliados.png'); await s.ev(`document.getElementById('hoja').remove()`);
  await s.cerrar();

  /* ---- editor sin Estación SEI: frase ---- */
  s = await sesion(1280, 800, false, true, false);
  chk(/Falta ubicar la Estación SEI\./.test(await s.ev(`estinfo.textContent`)), 'editor sin Estación SEI: «Falta ubicar la Estación SEI.»');
  await s.ev(`estForm({ lat: 5.322, lng: -72.386 })`); await espera(300);
  await s.ev(`(() => { et.value = 'estacionsei'; et.onchange(); })()`);
  chk(await s.ev(`document.querySelector('#em').textContent`) === '', 'sin Estación SEI previa: el formulario no avisa de reemplazo');
  await s.cerrar();

  /* ---- lector: sin la frase ---- */
  s = await sesion(1280, 800, false, false, false);
  chk(!/Falta ubicar/.test(await s.ev(`estinfo.textContent`)), 'lector: no ve «Falta ubicar la Estación SEI»');
  await s.cerrar();

  /* ---- móvil: pin fuera de la hoja ---- */
  s = await sesion(390, 844, true, true, true);
  await s.ev(UBICA('5.3225, -72.3815')); await espera(1500); await esperaMapa(s); await espera(1500);
  const mv = await s.ev(`(() => { const m = document.querySelector('.locpin').getBoundingClientRect(), h = document.getElementById('panel').getBoundingClientRect(); return { tip: Math.round(m.bottom), hojaTop: Math.round(h.top), h: Math.round(m.height) }; })()`);
  chk(mv.tip < mv.hojaTop, 'móvil: el pin (y su punta) queda fuera de la hoja (' + JSON.stringify(mv) + ')');
  await foto(s, 'pin-ubicacion-movil.png');
  await s.cerrar();
} finally { chrome.kill(); srv.close(); }
console.log(`\n${ok} OK, ${mal} fallan`); process.exit(mal ? 1 : 0);
