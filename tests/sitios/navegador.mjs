// «Por coordenada» y servicios de la estación en Chrome headless con Firestore SIMULADO (no toca Firebase) y Overpass simulado.
// Acceso desactivado solo en esta prueba (firebase-config falso). Uso: node tests/sitios/navegador.mjs [carpeta de capturas]
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, normalize, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const RAIZ = resolve(new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), SALIDA = resolve(process.argv[2] || join(RAIZ, 'docs/sitios-capturas'));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const espera = ms => new Promise(r => setTimeout(r, ms));
const srv = createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html'));
  if (ruta === '/firebase-config.js') { res.setHeader('content-type', 'text/javascript'); return res.end("window.PERISEI_FIREBASE={apiKey:'PEGAR_AQUI'};window.PERISEI_DOMAINS=['aerocivil.gov.co'];"); }
  const f = normalize(join(RAIZ, ruta)); if (!f.startsWith(RAIZ)) { res.statusCode = 403; return res.end(); }
  try { const b = await readFile(f); res.setHeader('content-type', MIME[extname(f)] || 'application/octet-stream'); res.end(b); } catch { res.statusCode = 404; res.end('no'); }
}).listen(0);
const PUERTO = srv.address().port, PORT_CDP = 9355;
const perfil = await mkdtemp(join(tmpdir(), 'perisei-sit-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT_CDP}`, `--user-data-dir=${perfil}`, '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-dev-shm-usage', '--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 150 && !ws; i++) { await espera(100); try { const j = await (await fetch(`http://127.0.0.1:${PORT_CDP}/json/version`)).json(); ws = new WebSocket(j.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); } catch { ws = null; } }
if (!ws) throw new Error('No conecta con Chrome');
let n = 0; const pend = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (process.env.DEPURA && d.method === 'Runtime.exceptionThrown') console.log('EXC', JSON.stringify(d.params.exceptionDetails).slice(0, 400)); if (process.env.DEPURA && d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') console.log('CONSOLA', JSON.stringify(d.params.args.map(a => a.value || a.description)).slice(0, 300)); if (d.id && pend.has(d.id)) { const { ok, no } = pend.get(d.id); pend.delete(d.id); d.error ? no(new Error(JSON.stringify(d.error))) : ok(d.result); } };
const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++n; pend.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

// Firestore simulado + Overpass simulado (un hospital de OSM a ~45 m del servicio de la estación, otro lejos, y unos bomberos junto a él)
const SIM = editor => `(() => {
  const EMAIL = 'editor@aerocivil.gov.co', pts = new Map(), subs = [], writes = (window.__writes = []);
  const ts = d => ({ toDate: () => d });
  pts.set('s1', { tipo: 'hospital', nombre: 'Hospital de la estación', nota: '', lat: 5.3195, lon: -72.3842, verificado: ts(new Date(Date.now() - 900 * 864e5)), vence: null });
  pts.set('r1', { tipo: 'puente', nombre: 'Puente angosto', nota: 'Solo livianos', lat: 5.33, lon: -72.39, verificado: ts(new Date(Date.now() - 60 * 864e5)), vence: null });
  const snap = () => ({ metadata: { fromCache: false }, forEach(fn) { pts.forEach((v, id) => fn({ id, data: () => v })); } });
  window.PERISEI_FS = { email: EMAIL, db: {}, token: async () => 't', F: {
    doc: (_, ...p) => ({ p: p.join('/') }), collection: (_, ...p) => ({ p: p.join('/') }),
    getDoc: async r => { if (!${editor}) throw { code: 'permission-denied' }; return { exists: () => true, data: () => ({ editores: [EMAIL] }) }; },
    onSnapshot: (r, cb) => { subs.push(cb); setTimeout(() => cb(snap()), 50); return () => {}; },
    setDoc: async (ref, d) => { writes.push({ ref: ref.p, d }); pts.set(ref.p.split('/').pop() || 'n' + writes.length, { ...d, verificado: ts(new Date()), vence: d.vence ? d.vence : null }); subs.forEach(cb => cb(snap())); },
    updateDoc: async () => {}, deleteDoc: async () => {}, serverTimestamp: () => 'TS', Timestamp: { fromDate: d => ts(d) } } };
  const f0 = window.fetch; window.fetch = (u, o) => /overpass|osm\\.lat/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ elements: [
    { type: 'node', id: 1, lat: 5.31955, lon: -72.3842, tags: { amenity: 'hospital', name: 'Hospital OSM cerca' } },
    { type: 'node', id: 2, lat: 5.3250, lon: -72.384, tags: { amenity: 'hospital', name: 'Hospital OSM lejos' } },
    { type: 'node', id: 3, lat: 5.31955, lon: -72.3841, tags: { amenity: 'fire_station', name: 'Bomberos OSM' } }] }), { headers: { 'content-type': 'application/json' } })) : f0(u, o);
})()`;

async function sesion(ancho, alto, movil, editor) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const c = (m, p) => cdp(m, p, sessionId);
  await c('Page.enable'); await c('Runtime.enable'); await c('Network.enable'); await c('Network.setBypassServiceWorker', { bypass: true }); await c('Network.setBlockedURLs', { urls: ['*arcgisonline.com*', '*tile.openstreetmap.org*', '*elevation-tiles-prod*'] });   // imagen base y relieve no se prueban: no se descargan (ninguna comprobación usa su contenido)
  await c('Emulation.setDeviceMetricsOverride', { width: ancho, height: alto, deviceScaleFactor: movil ? 2 : 1, mobile: movil });
  if (movil) await c('Emulation.setTouchEmulationEnabled', { enabled: true });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.clear()}catch(e){}` });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: SIM(editor) });
  const ev = async expr => { const r = await c('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'error en la página'); return r.result.value; };
  await c('Page.navigate', { url: `http://127.0.0.1:${PUERTO}/` });
  for (let i = 0; i < 480; i++) { const t = await ev(`(document.getElementById('sr')||{}).textContent||''`).catch(() => ''); if (t.includes('Listo: SKYP')) break; if (i === 479) throw new Error('No cargó SKYP: ' + t); await espera(250); }
  await ev(`['slope', 'hillshade', 'grid'].forEach(l => { const k = document.querySelector('[data-l=' + l + ']'); if (k && k.checked) k.click(); })`);   // menos trabajo para el render por software
  await ev(`new Promise(r => { const t = setInterval(() => { if (map.loaded() && !map.isMoving()) { clearInterval(t); r(); } }, 300); })`); await espera(1500);
  return { c, ev, cerrar: () => cdp('Target.closeTarget', { targetId }) };
}
const foto = async (s, nombre) => { const { data } = await s.c('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); writeFileSync(join(SALIDA, nombre), Buffer.from(data, 'base64')); console.log('  captura', nombre); };
let ok = 0, mal = 0; const chk = (c, d) => { c ? ok++ : mal++; console.log(`${c ? 'OK   ' : 'FALLA'} ${d}`); };
await mkdir(SALIDA, { recursive: true });

try {
  /* ---- lector: sin controles ---- */
  let s = await sesion(1280, 800, false, false);
  chk(await s.ev(`document.getElementById('ptrow').hidden`), 'lector: la fila «Nuevo punto / Por coordenada» está oculta');
  chk(await s.ev(`[...est.pts.values()].filter(p => estServ(p.tipo)).length === 1 && estState(est.pts.get('s1')) === 'ok'`), 'lector: el servicio de 900 días se lee como ok');
  await s.cerrar();

  /* ---- editor, escritorio ---- */
  s = await sesion(1280, 800, false, true);
  chk(await s.ev(`!document.getElementById('ptrow').hidden && !document.getElementById('bycoord').hidden && document.getElementById('bycoord').parentElement === document.getElementById('newpt').parentElement`), 'editor: «Por coordenada» está junto a «Nuevo punto»');
  const dup = await s.ev(`({ dibujados: map.getSource('pois').serialize().data.features.map(f => f.properties.name).sort(), todos: cur.pois.map(f => f.properties.name).sort(), est: map.getSource('est').serialize().data.features.map(f => f.properties.ic).sort() })`);
  chk(JSON.stringify(dup.dibujados) === JSON.stringify(['Bomberos OSM', 'Hospital OSM lejos']), 'mapa: el hospital OSM a ~45 m del servicio no se dibuja (' + dup.dibujados + ')');
  chk(dup.todos.length === 3 && dup.todos.includes('Hospital OSM cerca'), 'cur.pois conserva los 3 pines OSM');
  chk(dup.est.includes('hospital') && dup.est.includes('g-puente') && !dup.est.some(x => x.startsWith('g-hospital')), 'capa est: el hospital de 900 días no es gris; el puente de 60 días sí (' + dup.est + ')');
  await s.ev(`document.getElementById('bycoord').click()`); await espera(300);
  chk(await s.ev(`document.getElementById('coordlg').open && document.activeElement.id === 'cdin'`), 'el diálogo se abre como modal con el foco en el campo');
  await foto(s, 'dialogo-escritorio.jpg');
  await s.ev(`(() => { cdin.value = 'hola'; cdf.requestSubmit(); })()`); await espera(100);
  chk((await s.ev(`cder.textContent`)).length > 5 && await s.ev(`coordlg.open && window.__writes.length === 0`), 'coordenada inválida: error en línea, el diálogo sigue abierto y no escribe');
  await s.ev(`(() => { cdin.value = '5.50, -72.38'; cdin.oninput(); cdf.requestSubmit(); })()`); await espera(100);
  const av = await s.ev(`cdav.textContent`);
  chk(/fuera del radio/.test(av) && await s.ev(`coordlg.open`), 'coordenada fuera del radio: aviso, el primer «Continuar» solo lo muestra (' + av + ')');
  await foto(s, 'dialogo-avisos-escritorio.jpg');
  await s.ev(`cdf.requestSubmit()`); await espera(900);
  chk(await s.ev(`!coordlg.open && !!document.querySelector('#et') && window.__writes.length === 0`), 'segundo «Continuar»: cierra, abre el formulario y NO escribe en Firestore');
  const c0 = await s.ev(`JSON.stringify(map.getCenter())`); chk(Math.abs(JSON.parse(c0).lat - 5.50) < 0.02, 'el mapa se centró en la coordenada');
  chk(await s.ev(`[...document.querySelectorAll('#et optgroup')].map(g => g.label + ':' + g.children.length).join('|')`) === 'Servicios de emergencia:8|Puntos de la estación:6', 'el formulario agrupa 8 servicios (7 de emergencia + Estación SEI) y 6 puntos');
  chk(await s.ev(`[...document.querySelectorAll('#et optgroup')[0].children].map(o => o.value).join()`) === 'hospital,clinica,bomberos,policia,cruzroja,defensacivil,ejercito,estacionsei' && await s.ev(`[...document.querySelectorAll('#et optgroup')[1].children].map(o => o.value).join()`) === 'cierre,puente,obstaculo,acceso,agua,otro', 'las opciones del formulario son esas 8 y esas 6 claves');
  chk(await s.ev(`et.value === 'cierre' && !et.closest('div,form,body').querySelector('#ev').closest('label').hidden`), 'por defecto «Impedimento de acceso» con campo Vence visible');
  await s.ev(`(() => { et.value = 'hospital'; et.onchange(); })()`);
  chk(await s.ev(`document.querySelector('#ev').closest('label').hidden && document.querySelector('#ev').value === ''`), 'al elegir un servicio el campo Vence se oculta y queda vacío');
  await foto(s, 'formulario-servicio-escritorio.jpg');
  await s.ev(`(() => { document.querySelector('#en').value = 'Clínica nueva'; document.querySelector('#es').click(); })()`); await espera(500);
  const w = await s.ev(`window.__writes.map(x => ({ tipo: x.d.tipo, vence: x.d.vence, nombre: x.d.nombre, lat: x.d.lat }))`);
  chk(w.length === 1 && w[0].tipo === 'hospital' && w[0].vence === null && Math.abs(w[0].lat - 5.50) < 1e-6, 'publicar un servicio: tipo hospital, vence = null (' + JSON.stringify(w) + ')');
  // «Cerca de otro punto»: 30 m del servicio existente
  await s.ev(`document.getElementById('bycoord').click()`); await espera(200);
  await s.ev(`(() => { cdin.value = '5.31975, -72.3842'; cdf.requestSubmit(); })()`); await espera(100);
  chk(/a \d+ m de otro punto/.test(await s.ev(`cdav.textContent`)), 'aviso de punto vecino a menos de 50 m');
  await s.ev(`cdno.click()`); chk(await s.ev(`!coordlg.open`), 'Cancelar cierra');
  await s.ev(`document.getElementById('bycoord').click()`); await espera(200);
  await s.c('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await s.c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await espera(200);
  chk(await s.ev(`!coordlg.open`), 'Esc cierra');
  await s.ev(`(() => { window.__geo = []; navigator.geolocation.getCurrentPosition = (ok, no) => window.__geo.push({ ok, no }); document.getElementById('bycoord').click(); cdgeo.click(); cdno.click(); document.getElementById('bycoord').click(); __geo[0].no({ code: 1 }); __geo[0].ok({ coords: { latitude: 5.32, longitude: -72.38, accuracy: 90 } }); })()`); await espera(200);
  chk(await s.ev(`coordlg.open && cder.textContent === '' && cdav.textContent === '' && cdin.value === ''`), 'al reabrir no queda nada del uso anterior, ni una respuesta del GPS que llega tarde');
  await s.ev(`cdno.click()`);
  // popup del servicio: «Registrado el», sin «Verificado hoy»; un puente sí lo tiene
  await s.ev(`estPopup('s1')`); await espera(300);
  const ph = await s.ev(`document.querySelector('.maplibregl-popup-content').textContent`);
  chk(/Registrado el/.test(ph) && !/Verificado/.test(ph) && !/Restricción/.test(ph) && !/Sin verificar/.test(ph) && !!(await s.ev(`!!document.querySelector('#ee') && !!document.querySelector('#ed') && !document.querySelector('#ev')`)), 'popup del servicio: «Registrado el», sin «Verificado hoy» ni banda; con Editar y Eliminar');
  await foto(s, 'popup-servicio-escritorio.jpg');
  await s.ev(`estPopup('r1')`); await espera(300);
  const pr = await s.ev(`document.querySelector('.maplibregl-popup-content').textContent`);
  chk(/Restricción/.test(pr) && /Sin verificar/.test(pr) && await s.ev(`!!document.querySelector('#ev')`), 'popup del puente: banda Restricción, «Sin verificar» y «Verificado hoy» como antes');
  await s.cerrar();

  /* ---- editor, móvil: hoja inferior, 44 px, ubicación ---- */
  await cdp('Browser.grantPermissions', { permissions: ['geolocation'] }).catch(() => {});
  s = await sesion(390, 844, true, true);
  await s.c('Emulation.setGeolocationOverride', { latitude: 5.3193, longitude: -72.3843, accuracy: 120 });
  await s.ev(`document.getElementById('bycoord').click()`); await espera(400);
  const g = await s.ev(`(() => { const r = coordlg.getBoundingClientRect(); return { b: Math.round(innerHeight - r.bottom), w: Math.round(r.width), h: ['cdin', 'cdgeo', 'cdok', 'cdno'].map(i => Math.round(document.getElementById(i).getBoundingClientRect().height)) }; })()`);
  chk(g.b <= 1 && g.w === 390, 'móvil: el diálogo es una hoja inferior a todo el ancho (' + JSON.stringify(g) + ')');
  chk(g.h.every(h => h >= 44), 'móvil: campo y botones de al menos 44 px (' + g.h + ')');
  await s.ev(`cdgeo.click()`); await espera(1500);
  const ub = await s.ev(`({ v: cdin.value, a: cdav.textContent, e: cder.textContent })`);
  chk(/5\.3193/.test(ub.v) && /±120 m/.test(ub.a) && /pasa de 50 m/.test(ub.a), 'ubicación simulada: rellena el campo, muestra ±120 m y avisa que pasa de 50 m (' + JSON.stringify(ub) + ')');
  await foto(s, 'dialogo-movil.jpg');
  await s.cerrar();
} finally { chrome.kill(); srv.close(); }
console.log(`\n${ok} OK, ${mal} fallan`); process.exit(mal ? 1 : 0);
