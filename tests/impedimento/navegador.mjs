// Impedimento de acceso (motivo, pin triangular, marcadores con pulso) en Chrome headless con Firestore y Overpass SIMULADOS (no toca Firebase).
// Acceso desactivado solo en esta prueba (firebase-config falso). Uso: node tests/impedimento/navegador.mjs [carpeta de capturas]
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, normalize, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const RAIZ = resolve(new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), SALIDA = resolve(process.argv[2] || join(RAIZ, 'docs/impedimento-capturas'));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const espera = ms => new Promise(r => setTimeout(r, ms));
const srv = createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html'));
  if (ruta === '/firebase-config.js') { res.setHeader('content-type', 'text/javascript'); return res.end("window.PERISEI_FIREBASE={apiKey:'PEGAR_AQUI'};window.PERISEI_DOMAINS=['aerocivil.gov.co'];"); }
  const f = normalize(join(RAIZ, ruta)); if (!f.startsWith(RAIZ)) { res.statusCode = 403; return res.end(); }
  try { const b = await readFile(f); res.setHeader('content-type', MIME[extname(f)] || 'application/octet-stream'); res.end(b); } catch { res.statusCode = 404; res.end('no'); }
}).listen(0);
const PUERTO = srv.address().port, PORT_CDP = 9358;
const perfil = await mkdtemp(join(tmpdir(), 'perisei-imp-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT_CDP}`, `--user-data-dir=${perfil}`, '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-dev-shm-usage', '--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 150 && !ws; i++) { await espera(100); try { const j = await (await fetch(`http://127.0.0.1:${PORT_CDP}/json/version`)).json(); ws = new WebSocket(j.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); } catch { ws = null; } }
if (!ws) throw new Error('No conecta con Chrome');
let n = 0; const pend = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (process.env.DEPURA && d.method === 'Runtime.exceptionThrown') console.log('EXC', JSON.stringify(d.params.exceptionDetails).slice(0, 400)); if (process.env.DEPURA && d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') console.log('CONSOLA', JSON.stringify(d.params.args.map(a => a.value || a.description)).slice(0, 300)); if (d.id && pend.has(d.id)) { const { ok, no } = pend.get(d.id); pend.delete(d.id); d.error ? no(new Error(JSON.stringify(d.error))) : ok(d.result); } };
const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++n; pend.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

// Firestore simulado (los puntos de SKYP; otra estación = vacía) + Overpass simulado
const SIM = (editor) => `(() => {
  const EMAIL = 'editor@aerocivil.gov.co', pts = new Map(), subs = [], writes = (window.__writes = []);
  const ts = d => ({ toDate: () => d });
  const hoy = ts(new Date()), hace = d => ts(new Date(Date.now() - d * 864e5)), viejo = hace(1500);
  pts.set('s1', { tipo: 'hospital', nombre: 'Hospital de la estación', nota: '', lat: 5.3203, lon: -72.3855, verificado: viejo, vence: null });
  pts.set('c1', { tipo: 'cierre', motivo: 'obra', nombre: 'Obra en la vía', nota: 'Un carril', lat: 5.3250, lon: -72.3796, verificado: hoy, vence: null });
  pts.set('c3', { tipo: 'cierre', motivo: 'derrumbe', nombre: 'Derrumbe km 3', nota: '', lat: 5.3170, lon: -72.3880, verificado: hoy, vence: null });
  pts.set('c4', { tipo: 'cierre', nombre: 'Cierre antiguo sin motivo', nota: '', lat: 5.3222, lon: -72.3892, verificado: hoy, vence: null });
  pts.set('c5', { tipo: 'cierre', motivo: 'inundacion', nombre: 'Paso inundado', nota: '', lat: 5.3150, lon: -72.3800, verificado: hace(60), vence: null });
  pts.set('c6', { tipo: 'cierre', nombre: 'Cierre viejo sin motivo', nota: '', lat: 5.3175, lon: -72.3815, verificado: hace(90), vence: null });
  pts.set('r1', { tipo: 'puente', nombre: 'Puente angosto', nota: 'Solo livianos', lat: 5.3185, lon: -72.3865, verificado: hoy, vence: null });
  const snap = vacio => ({ metadata: { fromCache: false }, forEach(fn) { if (!vacio) pts.forEach((v, id) => fn({ id, data: () => v })); } });
  window.PERISEI_FS = { email: EMAIL, db: {}, token: async () => 't', F: {
    doc: (a, ...p) => ({ p: (a && a.p ? a.p + '/' : '') + p.join('/') }), collection: (_, ...p) => ({ p: p.join('/') }),
    getDoc: async r => { if (!${editor}) throw { code: 'permission-denied' }; return { exists: () => true, data: () => ({ editores: [EMAIL] }) }; },
    onSnapshot: (r, cb) => { subs.push(cb); const vacio = !/SKYP/.test(r.p); setTimeout(() => cb(snap(vacio)), 50); return () => {}; },
    setDoc: async (ref, d) => { writes.push({ ref: ref.p, d }); pts.set(ref.p.split('/').pop(), { ...d, verificado: ts(new Date()), vence: d.vence ? d.vence : null }); subs.forEach(cb => cb(snap(false))); },
    updateDoc: async () => {}, deleteDoc: async () => {}, serverTimestamp: () => 'TS', Timestamp: { fromDate: d => ts(d) } } };
  const f0 = window.fetch; window.fetch = (u, o) => /overpass|osm\\.lat/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ elements: [
    { type: 'node', id: 1, lat: 5.3198, lon: -72.3842, tags: { amenity: 'hospital', name: 'Hospital OSM' } },
    { type: 'node', id: 3, lat: 5.3196, lon: -72.3841, tags: { amenity: 'fire_station', name: 'Bomberos OSM' } }] }), { headers: { 'content-type': 'application/json' } })) : f0(u, o);
})()`;

async function sesion(ancho, alto, movil, editor, conSei = true) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const c = (m, p) => cdp(m, p, sessionId);
  await c('Page.enable'); await c('Runtime.enable'); await c('Network.enable'); await c('Network.setBypassServiceWorker', { bypass: true }); await c('Network.setBlockedURLs', { urls: ['*arcgisonline.com*', '*tile.openstreetmap.org*', '*elevation-tiles-prod*'] });   // imagen base y relieve no se prueban: no se descargan (ninguna comprobación usa su contenido)
  await c('Emulation.setDeviceMetricsOverride', { width: ancho, height: alto, deviceScaleFactor: movil ? 2 : 1, mobile: movil });
  if (movil) await c('Emulation.setTouchEmulationEnabled', { enabled: true });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.clear()}catch(e){}` });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: SIM(editor) });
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
const DEST = null;
/* Espera con sondeo (tope 20 s) en vez de una pausa fija: si se agota, cuenta como fallo y dice qué se esperaba y qué se vio. */
const hasta = async (s, cond, esperaba, visto, paso = 250) => {
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) { let v = false; try { v = await s.ev(`!!(${cond})`); } catch { v = false; } if (v) return true; await espera(paso); }
  let obs; try { obs = await s.ev(visto || `(${cond})`); } catch (e) { obs = 'sin lectura: ' + e.message; }
  chk(false, `ESPERA AGOTADA (20 s): se esperaba ${esperaba}; se vio ${JSON.stringify(obs)}`); return false;
};

const ESTADO = `({imp: document.querySelectorAll('.imp').length, anim: document.querySelectorAll('.imp.anim').length, popup: (document.querySelector('.maplibregl-popup-content') || {}).textContent, msg: (document.getElementById('em') || {}).textContent, writes: (window.__writes || []).length})`;
const quieto = s => s.ev(`new Promise(r => { const t = setInterval(() => { if (!map.isMoving()) { clearInterval(t); r(); } }, 300); })`);
const POPUP = `(document.querySelector('.maplibregl-popup-content') || {}).textContent || ''`;
const cerrarPopup = s => s.ev(`(() => { if (popup) { popup.remove(); popup = null; } document.querySelectorAll('.maplibregl-popup').forEach(n => n.remove()); })()`);
const hoja = async (s) => { await s.ev(`(() => { const d = document.createElement('div'); d.id = 'hoja'; d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#7d8a6f;display:flex;gap:40px;align-items:flex-end;padding:30px;flex-wrap:wrap';
    const add = (def, h, et) => { const c = pinCanvas(def), i = document.createElement('canvas'); i.width = c.width * h / c.height; i.height = h; const x = i.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, i.width, i.height); const w = document.createElement('div'); w.style.cssText = 'color:#fff;font:12px system-ui;text-align:center'; w.append(i, document.createElement('br'), et); d.append(w); };
    add(PT_PINS.cierre, 30, 'impedimento 30 px'); add(PT_PINS.cierre, 54, '54 px'); add(PT_PINS.cierre, 144, '144'); add(PT_PINS.cierre, 432, '432 px');
    add(ptGrey(PT_PINS.cierre), 30, 'gris 30 px'); add(ptGrey(PT_PINS.cierre), 144, 'gris 144'); add(PT_PINS.puente, 30, 'puente 30 px'); add(PT_PINS.obstaculo, 30, 'obstáculo 30'); add(PT_PINS.acceso, 30, 'acceso 30');
    document.body.append(d); })()`); await espera(300); };

try {
  /* ---- A · escritorio, editor ---- */
  let s = await sesion(1280, 800, false, true);
  await hasta(s, `document.querySelectorAll('.imp').length === 3`, 'tres marcadores de impedimento (obra, derrumbe y el cierre sin motivo)', ESTADO);
  chk(await s.ev(`document.querySelectorAll('.imp').length === 3 && document.querySelectorAll('.imp.anim').length === 3`), 'marcadores animados = impedimentos vigentes (3 de 4 cierres; el de hace 60 días queda en la capa)');
  chk(await s.ev(`(() => { const f = map.getSource('est').serialize().data.features; const c = f.filter(x => x.properties.tipo === 'cierre'); return c.length === 2 && c.map(x => x.properties.id).sort().join() === 'c5,c6' && c.every(x => x.properties.estado === 'viejo' && x.properties.ic === 'g-cierre'); })()`), 'la capa «est» solo conserva los impedimentos viejos (grises); los vigentes no se dibujan dos veces');
  chk(await s.ev(`map.hasImage('pt-cierre') && map.hasImage('pt-g-cierre')`), 'existen las imágenes del pin normal y gris');
  chk(await s.ev(`[...document.querySelectorAll('.imp')].every(e => e.getAttribute('role') === 'button' && e.tabIndex === 0) && document.querySelector('.imp[aria-label$="Obra en la vía"]').getAttribute('aria-label') === 'Impedimento de acceso: Vía cerrada por obra, Obra en la vía'`), 'cada marcador es un botón enfocable con aria-label «Impedimento de acceso: motivo, nombre»');
  chk(await s.ev(`document.querySelector('.imp[aria-label$="sin motivo"]').getAttribute('aria-label') === 'Impedimento de acceso: Cierre antiguo sin motivo'`), 'un cierre antiguo sin motivo: aria-label sin motivo');
  chk(await s.ev(`(() => { const a = document.getAnimations().filter(x => x.effect && x.effect.target && x.effect.target.closest && x.effect.target.closest('.imp')); const props = new Set(a.flatMap(x => x.effect.getKeyframes().flatMap(k => Object.keys(k)))); const ok = ['offset', 'easing', 'composite', 'computedOffset', 'transform', 'opacity']; return a.length === 6 && a.every(x => x.playState === 'running') && [...props].every(p => ok.includes(p)) && props.has('transform') && props.has('opacity'); })()`), '6 animaciones CSS en marcha (aro y pin por marcador), solo con transform y opacity');
  chk(await s.ev(`!!document.querySelector('.imp .imp-pin canvas') && document.querySelector('.imp .imp-pin canvas').width === 56`), 'el pin es el dibujo de pinCanvas (56 × 72)');
  // mismo tamaño visual que los pines de emergencia y la Estación SEI, a cualquier zoom (los dos escalan con PT_STOPS) y área táctil de al menos 40 px
  { const v = await s.ev(`({ center: map.getCenter().toArray(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() })`);
    chk(await s.ev(`JSON.stringify(map.getLayoutProperty('est', 'icon-size')) === JSON.stringify(['interpolate', ['linear'], ['zoom'], ...PT_STOPS.flat()])`), 'la capa de pines de la estación usa la escala PT_STOPS (la misma de los marcadores)');
    const filas = `(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let a = -1, b = -1; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 40) { if (a < 0) a = y; b = y; break; } return (b - a + 1) / c.height; })`;
    for (const z of [10, 12, 13, 14.5, 16]) {
      await s.ev(`map.jumpTo({ zoom: ${z}, pitch: 0, bearing: 0 })`); await quieto(s);
      const r = await s.ev(`(() => { const f = ${filas}, k = ptK(map.getZoom()), c = document.querySelector('.imp .imp-pin canvas'), m = document.querySelector('.imp'),   // medidas de diseño (offset*): el pulso escala el pin con transform y getBoundingClientRect lo incluiría
        vis = def => f(pinCanvas(def)) * 36 * k;       // alto visible en px CSS de un pin de la capa (imagen de 72 px a pixelRatio 2 por icon-size)
        return { k, tri: f(pinCanvas(PT_PINS.cierre)) * c.offsetHeight, hosp: vis(PT_PINS.hospital), sei: vis(PT_PINS.estacionsei), lienzo: c.offsetHeight, caja: [m.offsetWidth, m.offsetHeight] }; })()`);
      chk(Math.abs(r.tri - r.hosp) <= 2 && Math.abs(r.tri - r.sei) <= 2, `zoom ${z}: alto visible del triángulo ${r.tri.toFixed(1)} px = hospital ${r.hosp.toFixed(1)} y Estación SEI ${r.sei.toFixed(1)} (±2 px)`);
      chk(r.caja[0] >= 40 && r.caja[1] >= 40, `zoom ${z}: área táctil ${r.caja.join(' × ')} px (≥ 40) con el dibujo de ${r.lienzo.toFixed(1)} px de alto`); }
    await s.ev(`map.jumpTo({ center: ${JSON.stringify(v.center)}, zoom: ${v.zoom}, pitch: ${v.pitch}, bearing: ${v.bearing} })`); await quieto(s); }
  // hover y clic con el PUNTERO REAL (CDP Input.dispatchMouseEvent) con el mapa inclinado
  chk(await s.ev(`matchMedia('(hover: hover) and (pointer: fine)').matches`), 'el emulador reporta ratón (hover)');
  const mover = (x, y) => s.c('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  const clic = async (x, y) => { await s.c('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await s.c('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
  const TIP = `(document.querySelector('.hovtip') || {}).textContent || ''`;
  const apunta = async (id, dom) => {                       // centra el mapa en el punto, inclinado, y devuelve dónde apuntar con el puntero
    await s.ev(`(() => { const p = est.pts.get('${id}'); map.jumpTo({ center: [p.lon, p.lat], zoom: 16, pitch: 60, bearing: 20 }); })()`); await quieto(s);
    await hasta(s, dom ? `!!document.querySelector('.imp[aria-label*="' + est.pts.get('${id}').nombre + '"]')` : `map.queryRenderedFeatures({ layers: ['est'] }).some(f => f.properties.id === '${id}')`, `el punto ${id} listo en pantalla`, ESTADO);
    return s.ev(dom ? `(() => { const r = document.querySelector('.imp[aria-label*="' + est.pts.get('${id}').nombre + '"] .imp-pin canvas').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * 0.45) }; })()`
      : `(() => { const p = est.pts.get('${id}'), q = map.project([p.lon, p.lat]); return { x: Math.round(q.x), y: Math.round(q.y - 14) }; })()`);
  };
  const AFUERA = [1100, 740];
  const hover = async (id, dom, esperado, etiqueta) => {
    await mover(...AFUERA); await hasta(s, `!document.querySelector('.hovtip')`, 'sin cartel antes de apuntar', `(${TIP})`);
    const { x, y } = await apunta(id, dom);
    const bajo = await s.ev(`(() => { const e = document.elementFromPoint(${x}, ${y}); return e ? (e.closest('.imp') ? 'marcador' : e.className || e.tagName) : null; })()`);
    chk(dom ? bajo === 'marcador' : true, `${etiqueta}: el puntero queda sobre ${dom ? 'el marcador DOM (' + bajo + ')' : 'la capa del mapa'}`);
    await mover(x - 30, y + 6); await mover(x - 6, y + 2); await mover(x, y);
    await hasta(s, `${TIP} === ${JSON.stringify(esperado)}`, `el cartel «${esperado}» (${etiqueta})`, `(${TIP})`);
    let estable = true, visto = ''; for (let i = 0; i < 8; i++) { await espera(100); visto = await s.ev(TIP); if (visto !== esperado) estable = false; }   // sigue ahí: no lo borra el mapa un instante después
    chk(estable, `${etiqueta}: el cartel permanece mientras el puntero sigue encima (${JSON.stringify(visto)})`);
    await mover(...AFUERA);
    await hasta(s, `!document.querySelector('.hovtip')`, `el cartel se cierra al salir (${etiqueta})`, `(${TIP})`);
    return { x, y };
  };
  const clicEn = async (id, dom, etiqueta) => {
    const { x, y } = await apunta(id, dom); await mover(x - 20, y); await mover(x, y); await clic(x, y);
    await hasta(s, `document.querySelectorAll('.maplibregl-popup:not(.hovtip)').length >= 1`, `el popup tras el clic real (${etiqueta})`, ESTADO);
    const r = await s.ev(`({ n: document.querySelectorAll('.maplibregl-popup:not(.hovtip)').length, txt: [...document.querySelectorAll('.maplibregl-popup:not(.hovtip)')].map(p => p.textContent).join(' || '), tip: ${TIP} })`);
    chk(r.n === 1 && /Impedimento de acceso/.test(r.txt) && !/Terreno \(DEM\)|^Punto/.test(r.txt), `${etiqueta}: el clic abre SOLO el popup del impedimento, no el genérico de «Punto» (${r.n} popup; ${JSON.stringify(r.txt.slice(0, 90))})`);
    chk(r.tip === '', `${etiqueta}: el cartel de hover no queda junto al popup`);
    await cerrarPopup(s); await mover(...AFUERA);
  };
  await hover('c1', true, 'Impedimento de acceso · Vía cerrada por obra · Obra en la vía', 'impedimento vigente con motivo (marcador DOM)');
  await hover('c4', true, 'Impedimento de acceso · Cierre antiguo sin motivo', 'impedimento vigente sin motivo (marcador DOM)');
  await hover('c5', false, 'Impedimento de acceso · Inundación · Paso inundado', 'impedimento viejo gris con motivo (capa)');
  await hover('c6', false, 'Impedimento de acceso · Cierre viejo sin motivo', 'impedimento viejo gris sin motivo (capa)');
  await hover('r1', false, 'Restricción · Puente angosto · Puente o paso restringido', 'puente (capa, control)');
  await clicEn('c1', true, 'clic en el marcador DOM con motivo');
  await clicEn('c4', true, 'clic en el marcador DOM sin motivo');
  await clicEn('c5', false, 'clic en el impedimento gris de la capa');
  // popups
  await s.ev(`document.querySelector('.imp[aria-label$="Obra en la vía"]').click()`);
  await hasta(s, `/Motivo: Vía cerrada por obra/.test(${POPUP})`, 'el popup con «Motivo: Vía cerrada por obra»', ESTADO);
  chk(await s.ev(`(document.querySelector('.ptban') || {}).textContent === 'Impedimento de acceso' && document.querySelector('.maplibregl-popup-content b + br + b, .maplibregl-popup-content b') && [...document.querySelectorAll('.maplibregl-popup-content b')].some(b => b.textContent === 'Motivo: Vía cerrada por obra')`), 'popup de un impedimento: banda «Impedimento de acceso» y «Motivo: …» en negrilla');
  await cerrarPopup(s);
  await s.ev(`estPopup('r1')`); await hasta(s, `/Puente angosto/.test(${POPUP})`, 'el popup del puente', ESTADO);
  chk(await s.ev(`(document.querySelector('.ptban') || {}).textContent === 'Restricción' && !/Motivo/.test(${POPUP})`), 'el puente conserva la banda «Restricción» y no tiene motivo');
  await cerrarPopup(s);
  await s.ev(`estPopup('c4')`); await hasta(s, `/Cierre antiguo sin motivo/.test(${POPUP})`, 'el popup del cierre sin motivo', ESTADO);
  chk(await s.ev(`(document.querySelector('.ptban') || {}).textContent === 'Impedimento de acceso' && !/Motivo/.test(${POPUP})`), 'un impedimento sin motivo se muestra como «Impedimento de acceso», sin línea de motivo');
  await cerrarPopup(s);
  await s.ev(`estPopup('c5')`); await hasta(s, `/Paso inundado/.test(${POPUP})`, 'el popup del impedimento viejo', ESTADO);
  chk(await s.ev(`/Motivo: Inundación/.test(${POPUP}) && /Sin verificar/.test(${POPUP})`), 'el impedimento viejo conserva «Sin verificar» y muestra el motivo');
  await cerrarPopup(s);
  // teclado
  await s.ev(`(() => { const m = document.querySelector('.imp[aria-label$="Derrumbe km 3"]'); m.focus(); m.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
  await hasta(s, `/Motivo: Derrumbe o deslizamiento/.test(${POPUP})`, 'Enter sobre el marcador abre el mismo popup', ESTADO);
  await cerrarPopup(s);
  // formulario
  await s.ev(`estForm({ lat: 5.3205, lng: -72.381 })`);
  await hasta(s, `document.getElementById('emo')`, 'el formulario con el selector de motivo', ESTADO);
  chk(await s.ev(`et.value === 'cierre' && !emo.hidden && getComputedStyle(emo).display !== 'none' && emo.value === '' && emo.options[0].textContent === 'Elige el motivo'`), 'formulario nuevo: tipo Impedimento de acceso, selector de motivo visible y SIN opción preseleccionada');
  chk(await s.ev(`[...et.options].find(o => o.value === 'cierre').textContent === 'Impedimento de acceso' && [...emo.options].slice(1).map(o => o.textContent).join('|') === 'Puente averiado o caído|Vía cerrada por obra|Derrumbe o deslizamiento|Inundación|Cierre por evento|Portón o barrera cerrada|Otro'`), 'etiquetas del tipo y de los 7 motivos');
  chk(await s.ev(`eh.textContent === 'El carro del SEI no puede pasar. PERISEI lo evitará al trazar rutas.'`), 'ayuda del impedimento bajo el selector de tipo');
  chk(await s.ev(`ev.value === ''`), 'sin motivo no se propone vencimiento');
  await s.ev(`(() => { en.value = 'Prueba'; es.click(); })()`);
  await hasta(s, `/Elige el motivo/.test(document.getElementById('em').textContent)`, 'el aviso «Elige el motivo.»', ESTADO);
  chk(await s.ev(`window.__writes.length === 0`), 'sin motivo no se publica nada');
  await s.ev(`(() => { emo.value = 'obra'; emo.dispatchEvent(new Event('change')); })()`);
  chk(await s.ev(`ev.value !== ''`), 'motivo «obra»: se propone vencer a 30 días');
  await s.ev(`(() => { emo.value = 'derrumbe'; emo.dispatchEvent(new Event('change')); })()`);
  chk(await s.ev(`ev.value === ''`), 'otro motivo: la sugerencia se quita');
  await s.ev(`(() => { et.value = 'puente'; et.dispatchEvent(new Event('change')); })()`);
  chk(await s.ev(`emo.hidden && emo.value === '' && eh.textContent === 'Se puede pasar con cuidado. Si el carro no pasa, use Impedimento de acceso.'`), 'tipo puente: sin selector de motivo y con la ayuda de «se puede pasar con cuidado»');
  await s.ev(`(() => { et.value = 'obstaculo'; et.dispatchEvent(new Event('change')); })()`);
  chk(await s.ev(`emo.hidden && /Se puede pasar con cuidado/.test(eh.textContent)`), 'tipo obstáculo: igual');
  await s.ev(`(() => { et.value = 'agua'; et.dispatchEvent(new Event('change')); })()`);
  chk(await s.ev(`emo.hidden && eh.hidden`), 'otros tipos: sin ayuda ni motivo');
  await s.ev(`(() => { et.value = 'cierre'; et.dispatchEvent(new Event('change')); emo.value = 'inundacion'; emo.dispatchEvent(new Event('change')); en.value = 'Crecida del río'; es.click(); })()`);
  await hasta(s, `window.__writes.length === 1`, 'una publicación del impedimento con motivo', ESTADO);
  chk(await s.ev(`window.__writes[0].d.tipo === 'cierre' && window.__writes[0].d.motivo === 'inundacion' && window.__writes[0].d.vence === null`), 'se publica tipo cierre con motivo «inundacion» (sin vencimiento)');
  await hasta(s, `document.querySelectorAll('.imp').length === 4`, 'el nuevo impedimento como marcador', ESTADO);
  await s.ev(`estForm({ lat: 5.3207, lng: -72.3815 })`); await hasta(s, `document.getElementById('emo')`, 'el formulario', ESTADO);
  await s.ev(`(() => { et.value = 'puente'; et.dispatchEvent(new Event('change')); en.value = 'Puente 2'; es.click(); })()`);
  await hasta(s, `window.__writes.length === 2`, 'la publicación de un puente', ESTADO);
  chk(await s.ev(`window.__writes[1].d.tipo === 'puente' && !('motivo' in window.__writes[1].d)`), 'un puente se publica sin el campo «motivo»');
  // editar un impedimento sin motivo: se pide elegirlo
  await s.ev(`estForm(null, est.pts.get('c4'))`); await hasta(s, `document.getElementById('emo')`, 'el formulario de edición', ESTADO);
  chk(await s.ev(`emo.value === '' && !emo.hidden`), 'editar un cierre sin motivo: el selector sale vacío');
  await s.ev(`es.click()`); await hasta(s, `/Elige el motivo/.test(document.getElementById('em').textContent)`, '«Elige el motivo.» al editar', ESTADO);
  chk(await s.ev(`window.__writes.length === 2`), 'no se publicó nada sin motivo');
  await cerrarPopup(s);
  await s.ev(`estForm(null, est.pts.get('c1'))`); await hasta(s, `document.getElementById('emo')`, 'el formulario de edición del cierre con motivo', ESTADO);
  chk(await s.ev(`emo.value === 'obra'`), 'editar un cierre con motivo: viene elegido');
  await cerrarPopup(s);
  // más de 30
  const nVig = await s.ev(`[...est.pts.values()].filter(p => p.tipo === 'cierre' && estState(p) === 'ok').length`);
  await s.ev(`(() => { for (let i = 0; i < 32; i++) est.pts.set('x' + i, { id: 'x' + i, tipo: 'cierre', motivo: 'otro', nombre: 'X' + i, nota: '', lat: 5.30 + i * 0.0003, lon: -72.392, verificado: new Date(), vence: null }); estRender(); })()`);
  await hasta(s, `document.querySelectorAll('.imp').length === ${nVig + 32}`, `${nVig + 32} marcadores`, ESTADO);
  chk(await s.ev(`document.querySelectorAll('.imp.anim').length === 30 && document.querySelectorAll('.imp:not(.anim)').length === ${nVig + 2}`), `con ${nVig + 32} impedimentos: 30 animados y ${nVig + 2} quietos`);
  chk(await s.ev(`document.getAnimations().filter(x => x.effect && x.effect.target && x.effect.target.closest && x.effect.target.closest('.imp')).length === 60`), 'solo 60 animaciones (30 marcadores × 2), las de los quietos no existen');
  await s.ev(`(() => { for (let i = 0; i < 32; i++) est.pts.delete('x' + i); estRender(); })()`);
  await hasta(s, `document.querySelectorAll('.imp').length === ${nVig}`, 'de vuelta a los marcadores originales', ESTADO);
  // reduce motion
  await s.c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await hasta(s, `document.getAnimations().filter(x => x.effect && x.effect.target && x.effect.target.closest && x.effect.target.closest('.imp')).length === 0 && getComputedStyle(document.querySelector('.imp .imp-ring')).animationName === 'none'`, 'sin animaciones con prefers-reduced-motion: reduce', `({n: document.getAnimations().length, nombre: getComputedStyle(document.querySelector('.imp .imp-ring')).animationName})`);
  chk(await s.ev(`document.querySelectorAll('.imp').length === ${nVig}`), 'con movimiento reducido los marcadores siguen, estáticos');
  await s.c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await hasta(s, `getComputedStyle(document.querySelector('.imp .imp-ring')).animationName === 'impring'`, 'la animación vuelve sin la preferencia', `getComputedStyle(document.querySelector('.imp .imp-ring')).animationName`);
  // pestaña oculta
  await s.ev(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  await hasta(s, `document.body.classList.contains('tabhidden') && getComputedStyle(document.querySelector('.imp .imp-ring')).animationPlayState === 'paused'`, 'animación en pausa con la pestaña oculta', `getComputedStyle(document.querySelector('.imp .imp-ring')).animationPlayState`);
  await s.ev(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  await hasta(s, `!document.body.classList.contains('tabhidden') && getComputedStyle(document.querySelector('.imp .imp-ring')).animationPlayState === 'running'`, 'la animación sigue al volver a la pestaña', `getComputedStyle(document.querySelector('.imp .imp-ring')).animationPlayState`);
  // casilla de la capa
  await s.ev(`document.querySelector('[data-l="est"]').click()`);
  await hasta(s, `[...document.querySelectorAll('.imp')].every(e => e.style.display === 'none')`, 'los marcadores ocultos con la casilla «Puntos de la estación» apagada', `[...document.querySelectorAll('.imp')].map(e => e.style.display)`);
  await s.ev(`document.querySelector('[data-l="est"]').click()`);
  await hasta(s, `[...document.querySelectorAll('.imp')].every(e => e.style.display === '')`, 'los marcadores visibles al volver a marcarla', `[...document.querySelectorAll('.imp')].map(e => e.style.display)`);
  // modo crear
  await s.ev(`document.getElementById('newpt').click()`); await hasta(s, `creando === true`, 'el modo crear', ESTADO);
  { const { x, y } = await apunta('c1', true); await mover(x - 20, y); await mover(x, y); await clic(x, y); }       // clic real sobre el marcador, ya en modo crear
  await hasta(s, `/Nuevo punto en la estación/.test(${POPUP})`, 'en modo crear el toque sobre el marcador coloca el punto (abre el formulario)', ESTADO);
  chk(await s.ev(`!/Motivo:/.test(${POPUP}) && creando === false`), 'en modo crear el marcador no abre su popup');
  await cerrarPopup(s);
  // capturas
  await s.ev(`map.jumpTo({ center: [-72.3855, 5.3205], zoom: 14.6, pitch: 0, bearing: 0 })`); await quieto(s);
  await s.ev(`document.getElementById('panel').style.opacity = '1'`);
  await foto(s, 'impedimentos-escritorio.png');
  await s.ev(`estPopup('c1')`); await hasta(s, `/Motivo/.test(${POPUP})`, 'popup para la captura', ESTADO); await foto(s, 'popup-impedimento-escritorio.png'); await cerrarPopup(s);
  await hoja(s); await foto(s, 'pin-ampliado.png'); await s.ev(`document.getElementById('hoja').remove()`);
  // cambio de estación
  await s.ev(`(() => { document.getElementById('code').value = 'SKMD'; document.getElementById('go').click(); })()`);
  await hasta(s, `cur.code === 'SKMD' && document.querySelectorAll('.imp').length === 0`, 'sin marcadores al cambiar de estación (SKMD)', ESTADO);
  await s.cerrar();

  /* ---- B · móvil ---- */
  s = await sesion(390, 844, true, true);
  await hasta(s, `document.querySelectorAll('.imp').length === 3`, 'tres marcadores en el móvil', ESTADO);
  await s.ev(`map.jumpTo({ center: [-72.3855, 5.3208], zoom: 14.9, pitch: 0, bearing: 0, padding: sheetPad() })`); await quieto(s);
  await foto(s, 'impedimentos-movil.png');
  await s.ev(`document.querySelector('.imp[aria-label$="Obra en la vía"]').click()`);
  await hasta(s, `/Motivo: Vía cerrada por obra/.test(${POPUP})`, 'tocar el marcador abre el popup (móvil)', ESTADO);
  await foto(s, 'popup-impedimento-movil.png');
  const tam = await s.ev(`(() => { const r = document.querySelector('.imp').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);
  chk(tam.w >= 30 && tam.h >= 40, 'tamaño real del marcador en el móvil: ' + JSON.stringify(tam) + ' px (CSS)');
  await s.cerrar();
} finally { chrome.kill(); srv.close(); }
console.log(`\n${ok} OK, ${mal} fallan`); process.exit(mal ? 1 : 0);
