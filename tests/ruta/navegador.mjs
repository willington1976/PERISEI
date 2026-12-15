// Ruta e isócronas en Chrome headless con Firestore, Overpass y /api/ruta SIMULADOS (no toca Firebase, ni Vercel, ni OpenRouteService).
// Acceso desactivado solo en esta prueba (firebase-config falso). Uso: node tests/ruta/navegador.mjs [carpeta de capturas]
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, normalize, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const RAIZ = resolve(new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), SALIDA = resolve(process.argv[2] || join(RAIZ, 'docs/ruta-capturas'));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const espera = ms => new Promise(r => setTimeout(r, ms));
const srv = createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html'));
  if (ruta === '/firebase-config.js') { res.setHeader('content-type', 'text/javascript'); return res.end("window.PERISEI_FIREBASE={apiKey:'PEGAR_AQUI'};window.PERISEI_DOMAINS=['aerocivil.gov.co'];"); }
  const f = normalize(join(RAIZ, ruta)); if (!f.startsWith(RAIZ)) { res.statusCode = 403; return res.end(); }
  try { const b = await readFile(f); res.setHeader('content-type', MIME[extname(f)] || 'application/octet-stream'); res.end(b); } catch { res.statusCode = 404; res.end('no'); }
}).listen(0);
const PUERTO = srv.address().port, PORT_CDP = 9357;
const perfil = await mkdtemp(join(tmpdir(), 'perisei-ruta-'));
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
  pts.set('c1', { tipo: 'cierre', nombre: 'Obra en la vía', nota: 'Un carril', lat: 5.3262, lon: -72.3800, verificado: ts(new Date()), vence: null });   // a ~94 m de la ruta: se evita y la ruta no lo cruza
  pts.set('c3', { tipo: 'cierre', nombre: 'Derrumbe viejo', nota: '', lat: 5.3300, lon: -72.3850, verificado: ts(new Date(Date.now() - 60 * 864e5)), vence: null, motivo: 'derrumbe' });   // viejo: también se evita, marcado
  pts.set('c4', { tipo: 'cierre', nombre: 'Cierre vencido', nota: '', lat: 5.3235, lon: -72.3815, verificado: ts(new Date()), vence: ts(new Date(Date.now() - 864e5)) });   // vencido: no se manda
  pts.set('o1', { tipo: 'obstaculo', nombre: 'Árbol caído', nota: '', lat: 5.3240, lon: -72.3811, verificado: ts(new Date()), vence: null });   // obstáculo: no se evita, sale en «Cerca de la ruta»
  pts.set('c2', { tipo: 'puente', nombre: 'Puente vencido', nota: '', lat: 5.3230, lon: -72.3822, verificado: ts(new Date()), vence: ts(new Date(Date.now() - 864e5)) });
  pts.set('r1', { tipo: 'puente', nombre: 'Puente angosto', nota: 'Solo livianos', lat: 5.3185, lon: -72.3865, verificado: ts(new Date(Date.now() - 60 * 864e5)), vence: null });
  if (window.__CONSEI) pts.set('estacion-sei', { tipo: 'estacionsei', nombre: 'Estación SEI', nota: '', lat: 5.3206, lon: -72.3843, verificado: viejo, vence: null });
  const snap = () => ({ metadata: { fromCache: false }, forEach(fn) { pts.forEach((v, id) => fn({ id, data: () => v })); } });
  window.PERISEI_FS = { email: EMAIL, db: {}, token: async () => 't', F: {
    doc: (a, ...p) => ({ p: (a && a.p ? a.p + '/' : '') + p.join('/') }), collection: (_, ...p) => ({ p: p.join('/') }),
    getDoc: async r => { if (!${editor}) throw { code: 'permission-denied' }; return { exists: () => true, data: () => ({ editores: [EMAIL] }) }; },
    onSnapshot: (r, cb) => { subs.push(cb); setTimeout(() => cb(snap()), 50); return () => {}; },
    setDoc: async (ref, d) => { writes.push({ ref: ref.p, d }); pts.set(ref.p.split('/').pop(), { ...d, verificado: ts(new Date()), vence: d.vence ? d.vence : null }); subs.forEach(cb => cb(snap())); },
    updateDoc: async () => {}, deleteDoc: async () => {}, serverTimestamp: () => 'TS', Timestamp: { fromDate: d => ts(d) } } };
  window.__reqs = []; window.__MODO = 'ok';
  const LIN = [[-72.3843, 5.3206], [-72.3820, 5.3230], [-72.3800, 5.3250], [-72.3775, 5.3275], [-72.3760, 5.3290]];
  const poly = (c, r) => ({ type: 'Polygon', coordinates: [Array.from({ length: 17 }, (_, i) => [c[0] + r * Math.cos(i * Math.PI / 8) * 1.0, c[1] + r * Math.sin(i * Math.PI / 8) * 0.9])] });
  const rutaFalsa = async (u, o) => { const b = JSON.parse(o.body); window.__reqs.push({ b, auth: o.headers.Authorization });
    await new Promise(r => setTimeout(r, window.__DEMORA || 400));
    const J = (st, j) => new Response(JSON.stringify(j), { status: st, headers: { 'content-type': 'application/json' } });
    if (window.__MODO === 'cuota') return J(429, { error: 'Se agotó el límite diario de consultas de rutas; intente mañana.' });
    if (window.__MODO === 'sinruta') return J(404, { error: 'No se encontró una ruta entre esos puntos (revise que estén cerca de una vía).' });
    if (b.tipo === 'ruta' && b.evitar && window.__MODO === 'sinrutacierres') return J(404, { error: 'No hay ruta que evite los impedimentos de acceso.', codigo: 'sin_ruta_con_cierres' });
    const ev = b.evitar || [], todos = ev.map((_, i) => i);
    if (b.tipo === 'ruta' && window.__MODO === 'cruza') return J(200, { coordenadas: [[-72.3843, 5.3206], [-72.3800, 5.3262], [-72.3760, 5.3290]], distancia_m: 1900, duracion_s: 220, evitados: ev.length, evitados_idx: todos, sin_evitar: [] });
    if (b.tipo === 'ruta' && window.__MODO === 'cerca') return J(200, { coordenadas: [[-72.3843, 5.3206], [-72.38041, 5.3250], [-72.38041, 5.3275], [-72.3760, 5.3290]], distancia_m: 1850, duracion_s: 215, evitados: ev.length, evitados_idx: todos, sin_evitar: [] });
    if (b.tipo === 'ruta' && window.__MODO === 'lejos') return J(200, { coordenadas: LIN.slice(0, 4), distancia_m: 1500, duracion_s: 180, evitados: ev.length, evitados_idx: todos, sin_evitar: [] });
    if (b.tipo === 'ruta' && window.__MODO === 'retorno') return J(200, { coordenadas: [[-72.3843, 5.3206], [-72.3800, 5.3250], [-72.3761, 5.3280], [-72.3761, 5.3330], [-72.37595, 5.3330], [-72.37595, 5.3290]], distancia_m: 2600, duracion_s: 300, evitados: ev.length, evitados_idx: todos, sin_evitar: [] });
    if (b.tipo === 'ruta' && window.__MODO === 'sinevitar') return J(200, { coordenadas: LIN, distancia_m: 1830, duracion_s: 212, evitados: ev.length - 1, evitados_idx: todos.slice(1), sin_evitar: [ev[0]] });
    if (b.tipo === 'ruta') return J(200, { coordenadas: LIN, distancia_m: 1830, duracion_s: 212, evitados: ev.length, evitados_idx: todos, sin_evitar: [] });
    return J(200, { poligonos: [5, 10, 15].map(m => ({ minutos: m, geometria: poly(b.origen, m * 0.0009) })) }); };
  const f0 = window.fetch; window.fetch = (u, o) => String(u).endsWith('/api/ruta') ? rutaFalsa(u, o) : /overpass|osm\\.lat/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ elements: [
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
const UBICA = c => `(() => { loctxt.value = '${c}'; locate(); })()`;
const quieto = s => s.ev(`new Promise(r => { const t = setInterval(() => { if (!map.isMoving()) { clearInterval(t); r(); } }, 300); })`);
const DEST = '5.3290, -72.3760';
/* Espera con sondeo (tope 20 s) en vez de una pausa fija: si se agota, cuenta como fallo y dice qué se esperaba y qué se vio. */
const hasta = async (s, cond, esperaba, visto, paso = 250) => {
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) { let v = false; try { v = await s.ev(`!!(${cond})`); } catch { v = false; } if (v) return true; await espera(paso); }
  let obs; try { obs = await s.ev(visto || `(${cond})`); } catch (e) { obs = 'sin lectura: ' + e.message; }
  chk(false, `ESPERA AGOTADA (20 s): se esperaba ${esperaba}; se vio ${JSON.stringify(obs)}`); return false;
};
const RUTA1 = `map.getSource('ruta').serialize().data.features.length === 1`, RUTA0 = `map.getSource('ruta').serialize().data.features.length === 0`;
// Medidas del resultado de «Ubicar»: sin desborde horizontal, botones completos (no cortados) y «≈ N min» en una sola línea
const MIDE = `(() => { const r = (document.querySelector('#locres .row') || document.body).getBoundingClientRect(), row = document.querySelector('#locres .row'), pn = document.getElementById('panel'), n = document.querySelector('#rutabox .res .n');
  const bs = [...row.querySelectorAll('button')].map(b => { const q = b.getBoundingClientRect(); return { t: b.textContent, ok: q.left >= r.left - 0.5 && q.right <= r.right + 0.5 && b.scrollWidth <= b.clientWidth + 0.5, w: Math.round(q.width) }; });
  const lh = parseFloat(getComputedStyle(n).lineHeight) || parseFloat(getComputedStyle(n).fontSize) * 1.4, fs = parseFloat(getComputedStyle(n).fontSize);
  return { pagina: document.documentElement.scrollWidth <= innerWidth + 1, panel: pn.scrollWidth <= pn.clientWidth + 1, fila: row.scrollWidth <= row.clientWidth + 1, botones: bs, filas: new Set([...row.children].map(c => Math.round(c.getBoundingClientRect().top))).size,
    n: { txt: n.textContent, linea: n.getClientRects().length === 1 && n.getBoundingClientRect().height < lh * 1.6, peso: +getComputedStyle(n).fontWeight, fs, debajo: !!n.nextElementSibling && n.nextElementSibling.getBoundingClientRect().top >= n.getBoundingClientRect().bottom - 1 } }; })()`;
const chkMide = (m, ctx) => { chk(m.pagina && m.panel && m.fila, ctx + ': sin barra de scroll horizontal (página, panel y fila de botones) ' + JSON.stringify({ p: m.pagina, pn: m.panel, f: m.fila }));
  chk(m.botones.length >= 3 && m.botones.every(b => b.ok), ctx + ': los botones caben completos, sin texto cortado ' + JSON.stringify(m.botones));
  chk(m.n.linea && m.n.peso >= 700 && m.n.fs >= 20 && /^≈ \d+ min$/.test(m.n.txt.trim()) && m.n.debajo, ctx + ': «≈ N min» en una sola línea, grande, en negrilla y con km y fuente debajo ' + JSON.stringify(m.n)); };
const LR = `(() => { const b = document.getElementById('lr'); return !!b && !b.hidden && !b.disabled; })()`, ISO3 = `document.querySelectorAll('.isolbl').length === 3`;
const ESTADO = `({ruta: map.getSource('ruta').serialize().data.features.length, box: rutabox.textContent.slice(0, 120), alert: !document.getElementById('alert').hidden, msg: alertmsg.textContent, iso: document.getElementById('iso').checked, reqs: window.__reqs.length, status: (document.getElementById('status') || {}).textContent})`;

try {
  /* ---- A · escritorio, con Estación SEI ---- */
  let s = await sesion(1280, 800, false, true, true);
  chk(await s.ev(`(() => { const b = document.getElementById('lr'), h = document.getElementById('lrhelp'); return !!b && !b.hidden && b.disabled && !h.hidden && /Ubica un punto/.test(h.textContent); })()`), 'sin punto ubicado el botón «Ruta desde la estación» está desactivado y el texto de ayuda se ve');
  await s.ev(UBICA(DEST)); await hasta(s, LR, 'el botón «Ruta desde la estación»', ESTADO); await quieto(s);
  chk(await s.ev(`(() => { const b = document.getElementById('lr'), fila = document.getElementById('loctxt').parentElement, pn = document.getElementById('panel'), q = b.getBoundingClientRect(), p = b.parentElement.getBoundingClientRect(), cs = getComputedStyle(b); return b.textContent === 'Ruta desde la estación' && !b.disabled && document.getElementById('lrhelp').hidden && b.previousElementSibling === fila && b.parentElement === document.getElementById('locres').parentElement && !document.getElementById('locres').contains(b) && Math.abs(q.width - p.width) < 20 && cs.color === 'rgb(255, 255, 255)' && cs.backgroundColor === 'rgb(196, 78, 0)' && !!b.querySelector('svg') && (document.getElementById('locres').compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING) !== 0; })()`), 'con punto ubicado el botón se activa, va a todo el ancho justo bajo la fila de Ubicar y encima del resultado, con color de acento, texto claro e ícono; la ayuda se oculta');
  chk(await s.ev(`window.__reqs.length === 0`), 'no se consultó nada solo');
  // el estado «Calculando» se lee en la MISMA evaluación del clic (rutaCalcular es síncrona hasta su primer await): sin carreras con un equipo lento
  { const st = await s.ev(`(() => { const b = document.getElementById('lr'); b.click(); b.click(); return { dis: b.disabled, tx: rutabox.textContent.slice(0, 60) }; })()`);
    chk(st.dis && /Calculando/.test(st.tx), 'mientras calcula: botón bloqueado y estado «Calculando ruta…» (' + JSON.stringify(st) + ')'); }
  await hasta(s, RUTA1, 'la ruta dibujada', ESTADO); await quieto(s);
  chk(await s.ev(`window.__reqs.length === 1`), 'doble toque: un solo pedido');
  const rq = await s.ev(`window.__reqs[0]`);
  chk(rq.auth === 'Bearer t' && rq.b.tipo === 'ruta' && Math.abs(rq.b.origen[0] + 72.3843) < 1e-6 && Math.abs(rq.b.origen[1] - 5.3206) < 1e-6 && Math.abs(rq.b.destino[1] - 5.329) < 1e-6 && Object.keys(rq.b).sort().join() === 'destino,evitar,origen,tipo', 'pedido: tipo, origen = Estación SEI, destino = la mira, con ID token (' + JSON.stringify(rq.b) + ')');
  const tx = await s.ev(`rutabox.textContent`);
  chk(/≈ 4 min\s*1,8 km por vías de OSM \(vehículo pesado, sin tráfico\)/.test(tx) && /desde la Estación SEI/.test(tx) && /Estimado, no verificado: confirme en campo\./.test(tx), 'resultado: ≈ 4 min · 1,8 km …, desde la Estación SEI, aviso de estimado (' + tx.replace(/\s+/g, ' ') + ')');
  chk(/Cerca de la ruta: Árbol caído/.test(tx) && !/Cerca de la ruta:[^]*(Puente vencido|Puente angosto|Obra en la vía|Derrumbe)/.test(tx), 'Cerca de la ruta: solo el obstáculo (puentes lejanos o vencidos y los impedimentos de acceso no)');
  chk(rq.b.evitar.length === 2 && rq.b.evitar.some(c => Math.abs(c[0] + 72.38) < 1e-9 && Math.abs(c[1] - 5.3262) < 1e-9) && rq.b.evitar.some(c => Math.abs(c[0] + 72.385) < 1e-9 && Math.abs(c[1] - 5.33) < 1e-9), 'pedido: evitar lleva SOLO los impedimentos de acceso no vencidos (la obra y el derrumbe viejo; ni el vencido, ni el puente, ni el obstáculo)');
  chk(await s.ev(`!!rutabox.querySelector('b') && [...rutabox.querySelectorAll('b')].map(e => e.textContent).includes('evita 2 impedimentos de acceso') && [...rutabox.querySelectorAll('b')].map(e => e.textContent).includes('1,8 km') && !rutabox.querySelector('.lerr')`), 'resultado: «1,8 km» y «evita 2 impedimentos de acceso» en negrilla, sin aviso fuerte');
  chk(/Evitados, sin verificar hace más de 30 días: Derrumbe viejo/.test(tx) && !/Evitados, sin verificar[^]*Obra en la vía/.test(tx), 'el impedimento viejo se marca «sin verificar hace más de 30 días» y el reciente no');
  chk(await s.ev(`!/Cerca de la ruta/.test(rutabox.textContent) === false && /No considera los impedimentos de acceso/.test(document.getElementById('isoaviso').textContent)`), 'el aviso de isócronas dice que no considera los impedimentos de acceso');
  chk(await s.ev(`(() => { const L = map.getStyle().layers.map(l => l.id), r = L.indexOf('ruta'); return map.getSource('ruta').serialize().data.features.length === 1 && r > 0 && r < L.indexOf('pois-x') && r < L.indexOf('est') && L.indexOf('ruta-halo') < r; })()`), 'la línea (con halo) está en la capa «ruta», debajo de los pines de servicio y de la estación');
  await foto(s, 'ruta-con-sei-restriccion-escritorio.png');
  chk(await s.ev(`!!document.querySelector('.locpin canvas')`), 'la mira (pin) sigue encima');
  chkMide(await s.ev(MIDE), 'escritorio');
  chk(await s.ev(`map.getSource('ruta-enlace').serialize().data.features.length === 0`), 'enlace punteado: sin él cuando la ruta empieza en el origen (menos de 15 m)');
  // repetir Ubicar borra la ruta
  await s.ev(UBICA('5.3270, -72.3780')); await hasta(s, `${RUTA0} && rutabox.textContent === ''`, 'la ruta borrada al repetir Ubicar', ESTADO);
  chk(await s.ev(`map.getSource('ruta').serialize().data.features.length === 0 && rutabox.textContent === ''`), 'repetir Ubicar borra la ruta');
  await s.ev(`document.getElementById('lr').click()`); await hasta(s, RUTA1, 'la nueva ruta', ESTADO);
  chk(await s.ev(`map.getSource('ruta').serialize().data.features.length === 1`), 'nueva ruta tras repetir Ubicar');
  await s.ev(`document.getElementById('lq').click()`); await hasta(s, `${RUTA0} && document.getElementById('locres').hidden`, 'la ruta borrada al quitar la mira', ESTADO);
  chk(await s.ev(`map.getSource('ruta').serialize().data.features.length === 0`), 'Quitar la mira borra la ruta');
  // sin conexión
  await s.ev(UBICA(DEST)); await hasta(s, LR, 'el botón de ruta', ESTADO);
  await s.ev(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })`); const n0 = await s.ev(`window.__reqs.length`);
  await s.ev(`document.getElementById('lr').click()`); await hasta(s, `/Sin conexión/.test(rutabox.textContent)`, 'el mensaje «Sin conexión»', ESTADO);
  chk(/Sin conexión/.test(await s.ev(`rutabox.textContent`)) && await s.ev(`window.__reqs.length`) === n0, 'sin conexión: mensaje y no llama');
  await s.ev(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })`);
  // isócronas
  await s.ev(`document.getElementById('lq').click()`); await s.ev(`map.jumpTo({ center: [-72.3843, 5.3206], zoom: 14.2, pitch: 0, bearing: 0 })`); await quieto(s);
  const n1 = await s.ev(`window.__reqs.length`);
  chk(await s.ev(`!document.getElementById('iso').checked && window.__reqs.length === ${n1}`), 'las isócronas no se piden solas (casilla apagada)');
  await s.ev(`document.getElementById('iso').click()`);
  chk(await hasta(s, `/Calculando alcance/.test(document.getElementById('status').textContent || '')`, 'el estado «Calculando alcance…»', ESTADO, 50), 'estado de carga mientras se piden las isócronas');
  await hasta(s, ISO3, 'los tres rótulos de isócronas', ESTADO); await quieto(s);
  chk(await s.ev(`window.__reqs.length === ${n1} + 1 && window.__reqs[${n1}].b.tipo === 'isocronas' && window.__reqs[${n1}].b.destino === undefined`), 'una sola consulta de isócronas, sin destino');
  chk(await s.ev(`[...document.querySelectorAll('.isolbl')].map(e => e.textContent).sort().join('|') === '10 min|15 min|5 min' && !document.getElementById('isoaviso').hidden && /Estimado, no verificado/.test(document.getElementById('isoaviso').textContent)`), 'tres rótulos «5 min», «10 min», «15 min» y aviso «Estimado, no verificado»');
  chk(await s.ev(`(() => { const f = map.getSource('iso').serialize().data.features; return f.length === 3 && f[0].properties.min === 15 && f[2].properties.min === 5 && f[2].properties.op > f[1].properties.op && f[1].properties.op > f[0].properties.op; })()`), 'polígonos anidados: 15 min abajo y 5 min el más intenso');
  chk(await s.ev(`map.getLayoutProperty('iso-fill', 'visibility') === 'visible' && !!localStorage.getItem(claveIso('SKYP', [-72.3843, 5.3206]))`), 'capa visible y caché guardada con la clave estación + origen + perfil');
  await foto(s, 'isocronas-escritorio.png');
  await s.ev(`document.getElementById('iso').click()`); await hasta(s, `document.getElementById('isoaviso').hidden`, 'el aviso de isócronas oculto', ESTADO);
  chk(await s.ev(`map.getLayoutProperty('iso-fill', 'visibility') === 'none' && [...document.querySelectorAll('.isolbl')].every(e => e.style.display === 'none') && document.getElementById('isoaviso').hidden && !!localStorage.getItem(claveIso('SKYP', [-72.3843, 5.3206]))`), 'desmarcar oculta las isócronas y conserva la caché');
  await s.ev(`isoLimpiar()`); await s.ev(`document.getElementById('iso').click()`); await hasta(s, ISO3, 'las isócronas dibujadas desde la caché', ESTADO);
  chk(await s.ev(`window.__reqs.length === ${n1} + 1 && document.querySelectorAll('.isolbl').length === 3`), 'al marcar de nuevo se dibuja desde la caché sin consultar');
  await s.ev(`document.getElementById('iso').click()`);
  await s.ev(`(() => { const k = claveIso('SKYP', [-72.3843, 5.3206]), r = JSON.parse(localStorage.getItem(k)); r.t -= 8 * 864e5; localStorage.setItem(k, JSON.stringify(r)); isoLimpiar(); })()`);
  await s.ev(`document.getElementById('iso').click()`); await hasta(s, `window.__reqs.length === ${n1} + 2 && ${ISO3}`, 'una nueva consulta por caché vencida', ESTADO);
  chk(await s.ev(`window.__reqs.length === ${n1} + 2`), 'con la caché de más de 7 días se vuelve a consultar');
  // origen distinto: la caché no aplica
  await s.ev(`document.getElementById('iso').click()`);
  await s.ev(`(() => { est.pts.set('estacion-sei', { ...est.pts.get('estacion-sei'), lat: 5.3190 }); isoLimpiar(); document.getElementById('iso').click(); })()`); await hasta(s, `window.__reqs.length === ${n1} + 3 && ${ISO3}`, 'otra consulta al moverse la estación', ESTADO);
  chk(await s.ev(`window.__reqs.length === ${n1} + 3 && window.__reqs[${n1} + 2].b.origen[1] === 5.319`), 'si la Estación SEI se mueve, la caché no aplica y se pide de nuevo');
  await s.cerrar();

  /* ---- B · escritorio, sin Estación SEI, y errores ---- */
  s = await sesion(1280, 800, false, true, false);
  await s.ev(UBICA(DEST)); await hasta(s, LR, 'el botón de ruta (sin Estación SEI)', ESTADO);
  await s.ev(`document.getElementById('lr').click()`); await hasta(s, `${RUTA1} && /≈/.test(rutabox.textContent)`, 'la ruta desde el ARP', ESTADO); await quieto(s);
  const rq2 = await s.ev(`window.__reqs[0].b.origen`);
  chk(Math.abs(rq2[0] + 72.384228) < 1e-5 && Math.abs(rq2[1] - 5.319144) < 1e-5 && /desde el centro del aeródromo \(no hay Estación SEI\)/.test(await s.ev(`rutabox.textContent`)), 'sin Estación SEI: origen = ARP y rótulo «desde el centro del aeródromo (no hay Estación SEI)»');
  chk(await s.ev(`/Cerca de la ruta/.test(rutabox.textContent) === (restriccionesCercanas(map.getSource('ruta').serialize().data.features[0].geometry.coordinates, [...est.pts.values()].filter(p => p.tipo !== 'cierre')).length > 0)`), 'la frase «Cerca de la ruta» aparece solo si hay restricciones cercanas');
  chk(await s.ev(`(() => { const f = map.getSource('ruta-enlace').serialize().data.features; return f.length === 1 && f[0].geometry.coordinates.length === 2 && Math.abs(f[0].geometry.coordinates[0][0] + 72.384228) < 1e-5 && Math.abs(f[0].geometry.coordinates[1][0] + 72.3843) < 1e-9 && map.getPaintProperty('ruta-enlace', 'line-dasharray').join() === '1,2' && map.getPaintProperty('ruta-enlace', 'line-opacity') < 1; })()`), 'enlace punteado tenue del origen (ARP) al primer punto de la ruta cuando hay más de 15 m');
  await foto(s, 'ruta-sin-sei-escritorio.png');
  await s.ev(`(() => { window.__MODO = 'cuota'; document.getElementById('lr').click(); })()`); await hasta(s, `/Se agotó el límite diario/.test(rutabox.textContent) && !document.getElementById('alert').hidden`, 'el mensaje de cuota en el resultado y en el aviso rojo', ESTADO);
  chk(/Se agotó el límite diario de consultas de rutas; intente mañana\./.test(await s.ev(`rutabox.textContent`)) && !document_hidden(await s.ev(`!document.getElementById('alert').hidden`)), 'error 429: mensaje en el resultado y en el aviso rojo');
  await foto(s, 'ruta-error-cuota-escritorio.png');
  await s.ev(`(() => { window.__MODO = 'ok'; document.getElementById('alertx').click(); document.getElementById('lr').click(); })()`); await hasta(s, RUTA1, 'la ruta tras reintentar', ESTADO);
  chk(await s.ev(`map.getSource('ruta').serialize().data.features.length === 1`), 'tras el error se puede reintentar');
  // b) sin ruta que evite los impedimentos: UN solo pedido, NO se dibuja ruta ni minutos, caja roja y botón de referencia
  await hasta(s, `!document.getElementById('lr').disabled && window.__reqs.length === 3`, 'el botón libre (la ruta anterior terminó)', ESTADO);
  const nA = await s.ev(`window.__reqs.length`);
  await s.ev(`(() => { window.__MODO = 'sinrutacierres'; document.getElementById('lr').click(); })()`); await hasta(s, `window.__reqs.length === ${nA} + 1 && !!rutabox.querySelector('.lbox')`, 'la caja roja de sin ruta posible', ESTADO); await quieto(s);
  const rr = await s.ev(`({ q: window.__reqs.slice(${nA}).map(r => !!r.b.evitar), tx: rutabox.textContent, rol: rutabox.querySelector('.lbox').getAttribute('role'), ruta: map.getSource('ruta').serialize().data.features.length, ref: map.getSource('ruta-ref').serialize().data.features.length, btn: (document.getElementById('lref') || {}).textContent, n: !!rutabox.querySelector('.res') })`);
  chk(rr.q.join() === 'true' && rr.ruta === 0 && rr.ref === 0 && !rr.n && !/≈|min|km/.test(rr.tx), 'b) sin_ruta_con_cierres: un solo pedido (con evitar), ninguna ruta dibujada y ni minutos ni km (' + rr.q + ')');
  chk(/No hay ruta posible que evite los impedimentos de acceso activos/.test(rr.tx) && rr.rol === 'alert' && /Considerados: Obra en la vía/.test(rr.tx) && rr.btn === 'Ver ruta de referencia (ignora los impedimentos)' && !/evita \d|atraviesa/.test(rr.tx), 'b) caja roja con el texto exacto, los impedimentos considerados y el botón secundario de referencia, sin mensajes contradictorios');
  const clr = await s.ev(`(() => { const e = rutabox.querySelector('.lbox'), c = getComputedStyle(e); return { borde: c.borderTopColor, txt: getComputedStyle(e.querySelector('b')).color, pag: document.documentElement.scrollWidth <= innerWidth + 1 }; })()`);
  chk(/^rgb\(2[0-9]{2}/.test(clr.borde) && clr.pag, 'b) la caja es roja y no desborda ' + JSON.stringify(clr));
  await foto(s, 'ruta-sin-ruta-posible-escritorio.png');
  await s.ev(`document.getElementById('lref').click()`); await hasta(s, `window.__reqs.length === ${nA} + 2 && map.getSource('ruta-ref').serialize().data.features.length === 1 && /referencia/.test(rutabox.textContent)`, 'la ruta de referencia', ESTADO); await quieto(s);
  const rf = await s.ev(`({ q: window.__reqs.slice(${nA}).map(r => !!r.b.evitar), tx: rutabox.textContent, ruta: map.getSource('ruta').serialize().data.features.length, dash: map.getPaintProperty('ruta-ref', 'line-dasharray').join(), col: map.getPaintProperty('ruta-ref', 'line-color'), gris: getComputedStyle(rutabox.querySelector('.lref')).color, otro: !!document.getElementById('lref'), caja: !!rutabox.querySelector('.lbox') })`);
  chk(rf.q.join() === 'true,false' && rf.ruta === 0 && /≈ 4 min · 1,8 km — referencia, no transitable/.test(rf.tx) && rf.col === '#e5322d' && rf.dash === '2,1.5' && !rf.otro && rf.caja, 'b) «Ver ruta de referencia»: segundo pedido SIN evitar, línea roja discontinua, nada en la capa naranja, tiempo y «referencia, no transitable», la caja roja sigue (' + rf.q + ')');
  chk(!/comparar/i.test(await s.ev(`document.getElementById('panel').textContent`)), 'no hay botón de comparar con la ruta sin impedimentos');
  await foto(s, 'ruta-referencia-escritorio.png');
  // c) ORS la dio como evitando pero la geometría cruza el polígono de 30 m: mismo tratamiento que (b), con console.warn, y la referencia sale sin pedir otra
  await hasta(s, `!document.getElementById('lr').disabled`, 'el botón libre', ESTADO);
  await s.ev(`(() => { window.__warns = []; const w = console.warn; console.warn = (...a) => { window.__warns.push(a.join(' ')); w.apply(console, a); }; window.__MODO = 'cruza'; document.getElementById('lr').click(); })()`); await hasta(s, `window.__reqs.length === ${nA} + 3 && !!rutabox.querySelector('.lbox')`, 'la caja roja cuando la geometría cruza', ESTADO); await quieto(s);
  const rc = await s.ev(`({ tx: rutabox.textContent, ruta: map.getSource('ruta').serialize().data.features.length, warn: window.__warns.length && window.__warns[0], n: !!rutabox.querySelector('.res') })`);
  chk(/No hay ruta posible que evite los impedimentos de acceso activos/.test(rc.tx) && rc.ruta === 0 && !rc.n && !/≈/.test(rc.tx) && !/evita \d/.test(rc.tx), 'c) el servidor dice que evitó pero la geometría cruza: caja roja, sin ruta, sin minutos y sin «evita N»');
  chk(/geometría los cruza/.test(rc.warn || '') && /Obra en la vía/.test(rc.warn || ''), 'c) console.warn con el nombre del impedimento cruzado');
  await s.ev(`document.getElementById('lref').click()`); await hasta(s, `map.getSource('ruta-ref').serialize().data.features.length === 1 && /Atraviesa: Obra en la vía/.test(rutabox.textContent)`, 'la referencia del caso (c) con lo que atraviesa', ESTADO);
  chk(await s.ev(`window.__reqs.length === ${nA} + 3`), 'c) la referencia reutiliza la ruta ya recibida (no hace otro pedido)');
  // a) evitó todo y la ruta pasa a 45 m de un impedimento: nota ámbar suave, la ruta SÍ se dibuja
  await hasta(s, `!document.getElementById('lr').disabled`, 'el botón libre', ESTADO);
  await s.ev(`(() => { window.__MODO = 'cerca'; document.getElementById('lr').click(); })()`); await hasta(s, `window.__reqs.length === ${nA} + 4 && ${RUTA1} && !!rutabox.querySelector('.lamb')`, 'la nota ámbar de impedimento cercano', ESTADO); await quieto(s);
  const ra = await s.ev(`({ tx: rutabox.textContent, amb: rutabox.querySelector('.lamb').textContent, lbox: !!rutabox.querySelector('.lbox'), ref: map.getSource('ruta-ref').serialize().data.features.length, col: getComputedStyle(rutabox.querySelector('.lamb')).borderLeftColor })`);
  chk(/^Pasa cerca de un impedimento \(4[3-7] m\): Obra en la vía/.test(ra.amb) && !ra.lbox && ra.ref === 0 && /evita 2 impedimentos de acceso/.test(ra.tx), 'a) pasa a ~45 m de un impedimento (no lo cruza): ruta dibujada, «evita 2 impedimentos» y nota ámbar «pasa cerca de un impedimento (N m)» (' + ra.amb + ')');
  await foto(s, 'ruta-nota-ambar-escritorio.png');
  // destino: el último punto queda a más de 100 m del destino pedido → aviso y conector discontinuo
  await hasta(s, `!document.getElementById('lr').disabled`, 'el botón libre', ESTADO);
  await s.ev(`(() => { window.__MODO = 'lejos'; document.getElementById('lr').click(); })()`); await hasta(s, `window.__reqs.length === ${nA} + 5 && /El destino queda a/.test(rutabox.textContent)`, 'el aviso de destino lejos', ESTADO); await quieto(s);
  const rd = await s.ev(`({ tx: rutabox.textContent, enl: map.getSource('ruta-enlace').serialize().data.features.length, ret: /retorno/.test(rutabox.textContent) })`);
  chk(/El destino queda a 2[0-9]{2} m de la vía\./.test(rd.tx) && rd.enl === 2 && !rd.ret, 'destino a ~235 m del último punto: «el destino queda a N m de la vía» y conector (origen→vía y vía→destino) (' + (rd.tx.match(/queda a \d+ m/) || [''])[0] + ')');
  // ida y vuelta: NO es un error; nota neutra de retorno y sin «destino queda a»
  await hasta(s, `!document.getElementById('lr').disabled`, 'el botón libre', ESTADO);
  await s.ev(`(() => { window.__MODO = 'retorno'; document.getElementById('lr').click(); })()`); await hasta(s, `window.__reqs.length === ${nA} + 6 && /retorno/.test(rutabox.textContent)`, 'la nota de retorno', ESTADO); await quieto(s);
  const rt2 = await s.ev(`({ tx: rutabox.textContent, enl: map.getSource('ruta-enlace').serialize().data.features.length, err: !!rutabox.querySelector('.lerr, .lbox, .lamb') })`);
  chk(/Incluye un retorno de 4[0-9]{2} m \(calzada separada\); confirme en campo si el vehículo puede cruzar\./.test(rt2.tx) && !/El destino queda a/.test(rt2.tx) && rt2.enl === 1 && !rt2.err, 'ida y vuelta: nota neutra de retorno, sin «destino queda a», sin conector de destino y sin avisos rojos ni ámbar');
  chk(!/ · /.test(await s.ev(`rutabox.querySelector('.res span:not(.n)').textContent.slice(0, 3)`)), 'la segunda línea del resultado ya no empieza con «·» suelto');
  await foto(s, 'ruta-retorno-escritorio.png');
  // uno cerca del origen o destino quedó sin evitar
  await hasta(s, `!document.getElementById('lr').disabled`, 'el botón libre', ESTADO);
  await s.ev(`(() => { window.__MODO = 'sinevitar'; document.getElementById('lr').click(); })()`); await hasta(s, `window.__reqs.length === ${nA} + 7 && /Sin evitar/.test(rutabox.textContent)`, 'el aviso de lo que quedó sin evitar', ESTADO); await quieto(s);
  const rs = await s.ev(`rutabox.textContent`);
  chk(/evita 1 impedimento de acceso/.test(rs) && /Sin evitar \(a menos de 60 m del origen o del destino\): Obra en la vía/.test(rs) && !/evita 1 impedimentos/.test(rs), 'singular «evita 1 impedimento de acceso» y lista de los que quedaron sin evitar');
  await s.ev(`(() => { window.__MODO = 'ok'; })()`);
  await s.ev(`(() => { window.__MODO = 'cuota'; document.getElementById('lq').click(); document.getElementById('iso').click(); })()`); await hasta(s, `!document.getElementById('iso').checked && !document.getElementById('alert').hidden && /límite diario/.test(document.getElementById('alertmsg').textContent)`, 'casilla desmarcada y aviso rojo de cuota en isócronas', ESTADO);
  chk(await s.ev(`!document.getElementById('iso').checked && !document.getElementById('alert').hidden && /límite diario/.test(document.getElementById('alertmsg').textContent)`), 'isócronas con error: casilla desmarcada y aviso rojo');
  await s.cerrar();

  /* ---- C · móvil ---- */
  s = await sesion(390, 844, true, true, true);
  await s.ev(UBICA(DEST)); await hasta(s, LR, 'el botón de ruta (móvil)', ESTADO); await quieto(s);
  const bh = await s.ev(`Math.round(document.getElementById('lr').getBoundingClientRect().height)`);
  chk(bh >= 44, 'móvil: el botón de ruta mide al menos 44 px (' + bh + ')');
  chk(await s.ev(`(() => { const q = document.getElementById('lr').getBoundingClientRect(), p = document.getElementById('panel').getBoundingClientRect(); return q.top >= p.top && q.bottom <= innerHeight && sheetState() === 'mid'; })()`), 'móvil: tras Ubicar, con la hoja a media altura, el botón de ruta queda a la vista sin desplazar más');
  await s.ev(`document.getElementById('lr').click()`); await hasta(s, RUTA1, 'la ruta dibujada (móvil)', ESTADO); await quieto(s);
  const sheet = await s.ev(`(() => { const p = document.getElementById('panel').getBoundingClientRect(), m = map.project(map.getSource('ruta').serialize().data.features[0].geometry.coordinates[0]); return { top: Math.round(p.top), y: Math.round(m.y) }; })()`);
  chk(sheet.y < sheet.top, 'móvil: la ruta se encuadra por encima de la hoja (' + JSON.stringify(sheet) + ')');
  chkMide(await s.ev(MIDE), 'móvil 390');
  await foto(s, 'ruta-movil.png');
  await s.ev(`(() => { window.__MODO = 'sinruta'; document.getElementById('lr').click(); })()`); await hasta(s, `/No se encontró una ruta/.test(rutabox.textContent)`, 'el mensaje «sin ruta» (móvil)', ESTADO);
  await foto(s, 'ruta-error-movil.png');
  await s.ev(`(() => { window.__MODO = 'ok'; document.getElementById('alertx').click(); })()`);
  await s.ev(`document.getElementById('iso').click()`); await hasta(s, ISO3, 'los tres rótulos de isócronas (móvil)', ESTADO); await quieto(s);
  await foto(s, 'isocronas-movil.png');
  await s.cerrar();

  /* ---- D · 310 px de ancho (la fila de botones debe envolver) ---- */
  s = await sesion(310, 700, true, true, true);
  await s.ev(UBICA(DEST)); await hasta(s, LR, 'el botón de ruta (310 px)', ESTADO); await quieto(s);
  await s.ev(`document.getElementById('lr').click()`); await hasta(s, `${RUTA1} && /≈ \\d+ min/.test(rutabox.textContent) && !document.getElementById('lr').disabled`, 'la ruta dibujada (310 px)', ESTADO); await quieto(s);
  const m310 = await s.ev(MIDE);
  chkMide(m310, '310 px');
  chk(await s.ev(`(() => { const b = document.getElementById('lr'), q = b.getBoundingClientRect(), p = document.getElementById('panel').getBoundingClientRect(); return q.left >= p.left - 0.5 && q.right <= p.right + 0.5 && b.scrollWidth <= b.clientWidth + 0.5 && q.height >= 44 && document.documentElement.scrollWidth <= innerWidth + 1; })()`), '310 px: el botón «Ruta desde la estación» sale completo, de 44 px y sin desborde');
  await s.ev(`(() => { sheet('max'); document.getElementById('rutabox').scrollIntoView({ block: 'center' }); })()`); await quieto(s);
  await foto(s, 'ruta-310px.png');
  await s.ev(`(() => { window.__MODO = 'sinrutacierres'; document.getElementById('lr').click(); })()`); await hasta(s, `!!rutabox.querySelector('.lbox') && !!document.getElementById('lref') && !document.getElementById('lr').disabled`, 'la caja roja (310 px)', ESTADO); await quieto(s);
  const caja = () => `(() => { const r = (document.querySelector('#locres') || document.body).getBoundingClientRect(), bs = [...rutabox.querySelectorAll('.lbox, .lbtn, .lref')].map(e => { const q = e.getBoundingClientRect(); return { c: e.className, ok: q.left >= r.left - 0.5 && q.right <= r.right + 0.5 && e.scrollWidth <= e.clientWidth + 0.5, h: Math.round(q.height) }; });
    return { pag: document.documentElement.scrollWidth <= innerWidth + 1, panel: document.getElementById('panel').scrollWidth <= document.getElementById('panel').clientWidth + 1, bs }; })()`;
  let c310 = await s.ev(caja());
  chk(c310.pag && c310.panel && c310.bs.length >= 2 && c310.bs.every(b => b.ok) && c310.bs.find(b => /lbtn/.test(b.c)).h >= 44, '310 px: caja roja y botón de referencia caben completos, sin barra horizontal y con botón de 44 px ' + JSON.stringify(c310));
  await s.ev(`document.getElementById('lref').click()`); await hasta(s, `/referencia, no transitable/.test(rutabox.textContent)`, 'la referencia (310 px)', ESTADO); await quieto(s);
  c310 = await s.ev(caja());
  chk(c310.pag && c310.panel && c310.bs.length >= 2 && c310.bs.every(b => b.ok), '310 px: con la referencia, la caja, el tiempo gris y el botón caben sin desborde ' + JSON.stringify(c310));
  await s.ev(`document.getElementById('rutabox').scrollIntoView({ block: 'center' })`); await quieto(s);
  await foto(s, 'ruta-referencia-310px.png');
  await s.cerrar();
} finally { chrome.kill(); srv.close(); }
console.log(`\n${ok} OK, ${mal} fallan`); process.exit(mal ? 1 : 0);
function document_hidden(v) { return !v; }
