// Modo precisión al colocar puntos (vista cenital, zoom al tope de imagen, pendiente apagada y restaurada) en Chrome headless con Firestore y Overpass SIMULADOS.
// Acceso desactivado solo en esta prueba. Uso: node tests/precision/navegador.mjs [carpeta de capturas]
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, normalize, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const RAIZ = resolve(new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), SALIDA = resolve(process.argv[2] || join(RAIZ, 'docs/precision-capturas'));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const espera = ms => new Promise(r => setTimeout(r, ms));
const srv = createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html'));
  if (ruta === '/firebase-config.js') { res.setHeader('content-type', 'text/javascript'); return res.end("window.PERISEI_FIREBASE={apiKey:'PEGAR_AQUI'};window.PERISEI_DOMAINS=['aerocivil.gov.co'];"); }
  const f = normalize(join(RAIZ, ruta)); if (!f.startsWith(RAIZ)) { res.statusCode = 403; return res.end(); }
  try { const b = await readFile(f); res.setHeader('content-type', MIME[extname(f)] || 'application/octet-stream'); res.end(b); } catch { res.statusCode = 404; res.end('no'); }
}).listen(0);
const PUERTO = srv.address().port, PORT_CDP = 9359;
const perfil = await mkdtemp(join(tmpdir(), 'perisei-prec-'));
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
  await ev(`['grid'].forEach(l => { const k = document.querySelector('[data-l=' + l + ']'); if (k && k.checked) k.click(); })`);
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
const VISTA = `({ pitch: Math.round(map.getPitch() * 10) / 10, bearing: Math.round(map.getBearing() * 10) / 10, zoom: Math.round(map.getZoom() * 100) / 100, slope: document.querySelector('[data-l=slope]').checked, vis: map.getLayoutProperty('slope', 'visibility') || 'visible',
  hill: document.querySelector('[data-l=hillshade]').checked, hvis: map.getLayoutProperty('hillshade', 'visibility') || 'visible', exag: map.getTerrain().exaggeration,
  otras: [...document.querySelectorAll('[data-l]')].filter(k => !['slope', 'hillshade'].includes(k.dataset.l)).map(k => k.dataset.l + ':' + k.checked).join(','), prec: typeof prec !== 'undefined' && prec !== null, creando })`;
const mover = (s, x, y) => s.c('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
const clic = async (s, x, y) => { await mover(s, x, y); await s.c('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await s.c('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
const preparado = (s, pitch, bearing) => s.ev(`map.jumpTo({ pitch: ${pitch}, bearing: ${bearing}, zoom: 13, center: [-72.3843, 5.3191] })`).then(() => quieto(s));
const FORM = `/Nuevo punto en la estación/.test((document.querySelector('.maplibregl-popup-content') || {}).textContent || '')`;
const empieza = async (s, ctx) => { await s.ev(`document.getElementById('newpt').click()`); await hasta(s, `creando === true && prec !== null`, `el modo crear con precisión (${ctx})`, VISTA); await quieto(s); };
const ponePunto = async (s) => { const r = await s.ev(`(() => { const q = map.getContainer().getBoundingClientRect(); return { x: Math.round(q.left + q.width * 0.62), y: Math.round(q.top + q.height * 0.5) }; })()`); await clic(s, r.x, r.y); await hasta(s, FORM, 'el formulario de nuevo punto', VISTA); };
const enPrecision = (v, ctx, rumbo) => chk(v.pitch === 0 && v.bearing === rumbo && v.zoom >= 16.69 && v.zoom <= 17.5 && !v.slope && v.vis === 'none' && !v.hill && v.hvis === 'none' && v.exag === 0, `${ctx}: cenital (inclinación 0), rumbo ${rumbo} intacto, zoom ≥ tope − 0,3 terreno plano, pendiente y sombreado apagados ${JSON.stringify(v)}`);
const restaurada = (v, ctx, pitch, rumbo, pend, somb = true, exag = 1.5) => chk(v.pitch === pitch && v.bearing === rumbo && v.slope === pend && v.vis === (pend ? 'visible' : 'none') && v.hill === somb && v.hvis === (somb ? 'visible' : 'none') && v.exag === exag && !v.prec && !v.creando, `${ctx}: inclinación ${pitch}, rumbo ${rumbo} pendiente ${pend ? 'encendida' : 'apagada'}, sombreado ${somb ? 'encendido' : 'apagado'} y exageración ${exag} ${JSON.stringify(v)}`);

try {
  let s = await sesion(1280, 800, false, true);
  await hasta(s, `estCanEdit()`, 'sesión de editor en SKYP', `typeof est !== 'undefined' && est.editor`);
  /* tope de imagen: una sola constante */
  chk(await s.ev(`MAX_IMG_Z === 17 && map.getMaxZoom() === MAX_IMG_Z + 0.5 && map.getSource('sat').maxzoom === MAX_IMG_Z`), 'el tope de imagen (17) fija el maxzoom de la fuente de Esri y el maxZoom del mapa (17,5)');
  chk(await s.ev(`map.getSource('sat').tileSize === 256`), 'la fuente de Esri sigue con mosaicos de 256 px (nivel de mosaico = zoom de MapLibre)');
  await s.ev(`map.jumpTo({ zoom: 22 })`); await quieto(s);
  chk(await s.ev(`map.getZoom() <= 17.5 + 1e-9`), 'el mapa no pasa del tope aunque se pida zoom 22');
  const base = await (async () => { await preparado(s, 55, 40); return s.ev(VISTA); })();
  chk(base.pitch === 55 && base.slope && base.vis === 'visible' && base.hill && base.exag === 1.5, 'vista inicial en 3D con pendiente y sombreado encendidos ' + JSON.stringify(base));

  /* 1 · salida por GUARDAR, vista inicial 3D */
  await empieza(s, '3D'); enPrecision(await s.ev(VISTA), 'al empezar (3D)', 40);
  chk(await s.ev(`'otras:' && ${VISTA}.otras === ${JSON.stringify(base.otras)}`), 'no se apagó ninguna otra capa');
  await foto(s, 'precision-activa.png');
  await ponePunto(s); chk(await s.ev(`prec !== null`), 'con el formulario abierto el modo precisión sigue');
  await s.ev(`(() => { document.getElementById('et').value = 'otro'; document.getElementById('et').dispatchEvent(new Event('change')); document.getElementById('en').value = 'Punto de prueba'; document.getElementById('es').click(); })()`);
  await hasta(s, `window.__writes.length === 1 && prec === null`, 'publicado y modo precisión terminado', VISTA); await quieto(s);
  { const v = await s.ev(VISTA); restaurada(v, 'guardar', 55, 40, true); chk(v.zoom >= 16.69, 'guardar: el zoom NO se restaura (' + v.zoom + ')'); chk(v.otras === base.otras, 'guardar: las demás capas igual que al inicio'); }

  /* 2 · salida por CANCELAR (botón del formulario), vista inicial cenital */
  await preparado(s, 0, 0); await empieza(s, 'cenital'); enPrecision(await s.ev(VISTA), 'al empezar (cenital)', 0);
  await ponePunto(s); await s.ev(`document.getElementById('ec').click()`);
  await hasta(s, `prec === null`, 'modo precisión terminado al cancelar', VISTA); await quieto(s); restaurada(await s.ev(VISTA), 'cancelar (vista cenital)', 0, 0, true);

  /* 3 · salida por ESC con el formulario abierto, y Esc antes de colocar */
  await preparado(s, 55, 40); await empieza(s, 'Esc 1'); await ponePunto(s); await s.c('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await s.c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await hasta(s, `prec === null`, 'modo precisión terminado con Esc (formulario abierto)', VISTA); await quieto(s); restaurada(await s.ev(VISTA), 'Esc con el formulario', 55, 40, true);
  await preparado(s, 55, 40); await empieza(s, 'Esc 2'); await s.c('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await s.c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await hasta(s, `prec === null && creando === false`, 'modo precisión terminado con Esc antes de colocar', VISTA); await quieto(s); restaurada(await s.ev(VISTA), 'Esc antes de colocar', 55, 40, true);
  await preparado(s, 55, 40); await empieza(s, 'botón Cancelar'); await s.ev(`document.getElementById('crearx').click()`);
  await hasta(s, `prec === null`, 'modo precisión terminado con el botón Cancelar del modo crear', VISTA); await quieto(s); restaurada(await s.ev(VISTA), 'Cancelar el modo crear', 55, 40, true);

  /* 4 · salida por ERROR al publicar: el formulario sigue abierto (se puede reintentar) y al cerrarlo todo vuelve */
  await preparado(s, 55, 40); await s.ev(`(() => { window.__setDoc0 = PERISEI_FS.F.setDoc; PERISEI_FS.F.setDoc = async () => { throw { code: 'permission-denied' }; }; })()`);
  await empieza(s, 'error'); await ponePunto(s);
  await s.ev(`(() => { document.getElementById('et').value = 'otro'; document.getElementById('et').dispatchEvent(new Event('change')); document.getElementById('en').value = 'No se guarda'; document.getElementById('es').click(); })()`);
  await hasta(s, `/No tienes permiso/.test(document.getElementById('em').textContent)`, 'el error de permiso en el formulario', VISTA);
  chk(await s.ev(`prec !== null && !document.querySelector('[data-l=slope]').checked`), 'error al publicar: el formulario sigue y el modo precisión también (se puede reintentar)');
  await s.ev(`(() => { PERISEI_FS.F.setDoc = window.__setDoc0; document.getElementById('ec').click(); })()`);
  await hasta(s, `prec === null`, 'modo precisión terminado tras el error y cerrar', VISTA); await quieto(s); restaurada(await s.ev(VISTA), 'tras el error', 55, 40, true);
  // error al arrancar: si easeTo falla, se restaura y no queda nada apagado
  await preparado(s, 55, 40); await s.ev(`(() => { window.__ease0 = map.easeTo; map.easeTo = () => { throw new Error('falla simulada'); }; })()`);
  await s.ev(`(() => { try { document.getElementById('newpt').click(); } catch (e) {} })()`); await espera(500); await s.ev(`map.easeTo = window.__ease0`);
  { const v = await s.ev(VISTA); chk(v.slope && v.vis === 'visible' && v.hill && v.hvis === 'visible' && v.exag === 1.5 && !v.prec && v.creando, 'error al arrancar: capas y exageración intactas, sin modo precisión, y el modo crear sigue ' + JSON.stringify(v)); await s.ev(`crearOff()`); await quieto(s); }

  /* 5 · el usuario cambia la pendiente a mano durante la colocación: se respeta su decisión */
  await preparado(s, 55, 40); await empieza(s, 'manual'); await s.ev(`document.querySelector('[data-l=slope]').click()`);   // la vuelve a encender
  await ponePunto(s); await s.ev(`document.getElementById('ec').click()`);
  await hasta(s, `prec === null`, 'modo precisión terminado (cambio manual)', VISTA); await quieto(s);
  { const v = await s.ev(VISTA); restaurada(v, 'cambio manual: la dejó encendida y sigue encendida', 55, 40, true); }
  await s.ev(`document.querySelector('[data-l=slope]').click()`); await espera(300);          // la apaga a mano antes de empezar
  await empieza(s, 'estaba apagada'); chk(await s.ev(`!document.querySelector('[data-l=slope]').checked`), 'pendiente ya apagada al empezar: sigue apagada');
  await s.ev(`document.getElementById('crearx').click()`); await hasta(s, `prec === null`, 'fin (estaba apagada)', VISTA); await quieto(s);
  restaurada(await s.ev(VISTA), 'estaba apagada antes: NO se enciende al terminar', 55, 40, false);
  await s.ev(`document.querySelector('[data-l=slope]').click()`); await espera(300);
  await empieza(s, 'apagada a mano'); await s.ev(`(() => { const k = document.querySelector('[data-l=slope]'); k.click(); k.click(); })()`);   // la usuaria la enciende y apaga: sigue siendo decisión suya
  await s.ev(`document.getElementById('crearx').click()`); await hasta(s, `prec === null`, 'fin (apagada a mano)', VISTA); await quieto(s);
  restaurada(await s.ev(VISTA), 'cambió la casilla a mano y la dejó apagada: queda apagada', 55, 40, false);
  await s.ev(`document.querySelector('[data-l=slope]').click()`); await espera(300);

  /* 5b · sombreado cambiado a mano durante la colocación, ya apagado antes, y exageración elegida por el usuario */
  const casilla = () => s.ev(`document.querySelector('[data-l=hillshade]').click()`);
  await empieza(s, 'sombreado a mano'); await casilla(); await casilla();
  await s.ev(`document.getElementById('crearx').click()`); await hasta(s, `prec === null`, 'fin (sombreado a mano)', VISTA); await quieto(s);
  restaurada(await s.ev(VISTA), 'sombreado cambiado a mano y dejado apagado: queda apagado (la pendiente sí vuelve)', 55, 40, true, false);
  await s.ev(`(() => { const x = document.getElementById('exag'); x.value = 3; x.dispatchEvent(new Event('input')); })()`);
  await empieza(s, 'sombreado apagado'); await s.ev(`document.getElementById('crearx').click()`); await hasta(s, `prec === null`, 'fin (sombreado apagado)', VISTA); await quieto(s);
  restaurada(await s.ev(VISTA), 'sombreado apagado antes: sigue apagado; exageración 3 restaurada', 55, 40, true, false, 3);
  /* atenuación del sombreado con el zoom; la casilla apagada manda */
  for (const [z, e] of [[14, 0.6], [16, 0.2], [17.5, 0]]) {
    await s.ev(`map.jumpTo({ zoom: ${z} })`); await quieto(s);
    const r = await s.ev(`({ e: map.getPaintProperty('hillshade', 'hillshade-exaggeration'), vis: map.getLayoutProperty('hillshade', 'visibility') })`);
    chk(r.e === e && r.vis === 'none', `zoom ${z}: intensidad ${e} y la casilla apagada sigue apagada ${JSON.stringify(r)}`);
  }
  await casilla(); await s.ev(`(() => { const x = document.getElementById('exag'); x.value = 1.5; x.dispatchEvent(new Event('input')); })()`);

  /* 6 · «Crear punto aquí» desde Ubicar: centra en el punto */
  await preparado(s, 55, 40);
  await s.ev(`(() => { document.getElementById('loctxt').value = '5.3215, -72.3820'; document.getElementById('locgo').click(); })()`);
  await hasta(s, `!!document.getElementById('lp')`, 'el botón «Crear punto aquí»', VISTA); await quieto(s);
  await s.ev(`document.getElementById('lp').click()`); await hasta(s, `prec !== null && ${FORM}`, '«Crear punto aquí»: precisión y formulario', VISTA); await quieto(s);
  { const v = await s.ev(VISTA); enPrecision(v, '«Crear punto aquí»', 40); chk(await s.ev(`Math.abs(map.getCenter().lat - 5.3215) < 0.0003 && Math.abs(map.getCenter().lng + 72.3820) < 0.0003`), '«Crear punto aquí»: el mapa quedó centrado en el punto'); }
  await s.ev(`document.getElementById('ec').click()`); await hasta(s, `prec === null`, 'fin de «Crear punto aquí»', VISTA); await quieto(s); restaurada(await s.ev(VISTA), '«Crear punto aquí»', 55, 40, true);
  await s.cerrar();

  /* 7 · sin permiso de editor no hay modo precisión (no existe el botón) */
  s = await sesion(1280, 800, false, false);
  chk(await s.ev(`document.getElementById('ptrow').hidden && prec === null`), 'un lector no tiene «Nuevo punto» ni modo precisión');
  await s.cerrar();
} finally { chrome.kill(); srv.close(); }
console.log(`\n${ok} OK, ${mal} fallan`); process.exit(mal ? 1 : 0);
