// Ruta e isócronas: funciones puras del cliente (bloque /*RUTA-START*/…/*RUTA-END*/ de index.html, extraído sin modificarlo).
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i = html.indexOf('/*RUTA-START*/'), j = html.indexOf('/*RUTA-END*/');
const R = new Function(`${html.slice(i, j)}\nreturn { distPuntoSegmento, distPuntoLinea, restriccionesCercanas, impedimentosAEvitar, impedimentosCerca, analizaRuta, impTxt, claveIso, isoVigente, puntoRotulo, msgRuta, minTxt, kmTxt, RUTA_CERCA_M, ISO_VIGENCIA_MS };`)();
const M = 1 / 111320;                                        // grados de latitud por metro
const lin = [[-72.4, 5.3], [-72.4, 5.3 + 1000 * M]];         // 1 km hacia el norte

test('distancia punto-línea: perpendicular, extremos y línea de un punto', () => {
  const dx = m => m / (111320 * Math.cos(5.3 * Math.PI / 180));
  assert.ok(Math.abs(R.distPuntoLinea([-72.4 + dx(100), 5.3 + 500 * M], lin) - 100) < 0.5);
  assert.ok(Math.abs(R.distPuntoLinea([-72.4, 5.3 - 200 * M], lin) - 200) < 0.5);              // antes del inicio: distancia al extremo
  assert.ok(Math.abs(R.distPuntoLinea([-72.4 + dx(30), 5.3 + 1200 * M], lin) - Math.hypot(30, 200)) < 0.5);
  assert.ok(R.distPuntoLinea([-72.4, 5.3 + 300 * M], lin) < 0.001);
  assert.equal(R.distPuntoLinea([0, 0], []), Infinity);
  assert.ok(Math.abs(R.distPuntoLinea([-72.4 + dx(50), 5.3], [lin[0]]) - 50) < 0.5);
});
test('distancia punto-línea: toma el segmento más cercano de una línea quebrada', () => {
  const l = [[-72.4, 5.3], [-72.4, 5.3 + 1000 * M], [-72.39, 5.3 + 1000 * M]];
  assert.ok(R.distPuntoLinea([-72.395, 5.3 + 1010 * M], l) < 11);
});
const pt = (tipo, dLat, extra = {}) => ({ tipo, nombre: tipo + dLat, lat: 5.3 + dLat * M, lon: -72.4, vence: null, ...extra });
test('restricciones cercanas: solo cierre, puente y obstáculo a menos de 150 m, ordenadas por cercanía', () => {
  const dx = m => m / (111320 * Math.cos(5.3 * Math.PI / 180));
  const pts = [{ ...pt('puente', 500), lon: -72.4 + dx(149) }, { ...pt('cierre', 600), lon: -72.4 + dx(151) }, { ...pt('obstaculo', 700), lon: -72.4 + dx(40) },
    pt('acceso', 400), pt('agua', 400), pt('otro', 400), pt('hospital', 400), pt('estacionsei', 400)];
  const r = R.restriccionesCercanas(lin, pts, Date.now());
  assert.deepEqual(r.map(x => x.tipo), ['obstaculo', 'puente']);
  assert.ok(r[0].d < r[1].d && r[1].d < 150 && r[1].d > 148);
});
test('restricciones cercanas: un punto vencido no cuenta; uno con vencimiento futuro sí; sin cercanas → lista vacía', () => {
  const ahora = Date.now();
  assert.equal(R.restriccionesCercanas(lin, [pt('cierre', 500, { vence: new Date(ahora - 1000) })], ahora).length, 0);
  assert.equal(R.restriccionesCercanas(lin, [pt('cierre', 500, { vence: new Date(ahora + 864e5) })], ahora).length, 1);
  assert.deepEqual(R.restriccionesCercanas(lin, [pt('puente', 5000)], ahora), []);
  assert.deepEqual(R.restriccionesCercanas(lin, [], ahora), []);
});
test('clave de caché: estación + origen (5 decimales) + perfil; cambia si el origen se mueve', () => {
  const a = R.claveIso('SKYP', [-72.384228, 5.319144]);
  assert.equal(a, 'perisei:iso:SKYP:-72.38423,5.31914:driving-hgv');
  assert.notEqual(a, R.claveIso('SKYP', [-72.3843, 5.319144])); assert.notEqual(a, R.claveIso('SKMD', [-72.384228, 5.319144]));
  assert.notEqual(a, R.claveIso('SKYP', [-72.384228, 5.319144], 'driving-car'));
  assert.equal(a, R.claveIso('SKYP', [-72.3842281, 5.3191441]));                          // ruido por debajo de ~1 m no la cambia
});
test('vigencia de 7 días de la caché', () => {
  const t = 1.7e12, rec = { t, poligonos: [{}] };
  assert.equal(R.ISO_VIGENCIA_MS, 7 * 864e5);
  assert.equal(R.isoVigente(rec, t + 7 * 864e5 - 1), true); assert.equal(R.isoVigente(rec, t + 7 * 864e5), false);
  assert.equal(R.isoVigente(rec, t + 8 * 864e5), false);
  assert.equal(R.isoVigente({ t, poligonos: [] }, t), false); assert.equal(R.isoVigente(null, t), false); assert.equal(R.isoVigente({ t: 'x', poligonos: [{}] }, t), false);
  assert.equal(R.isoVigente({ t: t + 5 * 864e5, poligonos: [{}] }, t), false);            // reloj atrasado: fecha futura no es vigente
});
test('punto del rótulo: vértice más al norte (y del polígono mayor en un MultiPolygon)', () => {
  assert.deepEqual(R.puntoRotulo({ type: 'Polygon', coordinates: [[[0, 0], [1, 2], [2, 0], [0, 0]]] }), [1, 2]);
  assert.deepEqual(R.puntoRotulo({ type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 1], [0, 0]]], [[[0, 0], [1, 3], [2, 0], [3, 5], [0, 0]]]] }), [3, 5]);
});
test('mensajes del cliente y formatos', () => {
  assert.match(R.msgRuta('offline'), /Sin conexión/); assert.match(R.msgRuta(401), /Sesión/); assert.match(R.msgRuta(403), /Sesión/);
  assert.equal(R.msgRuta(429, 'Se agotó el límite diario'), 'Se agotó el límite diario'); assert.match(R.msgRuta(500), /No se pudo calcular/);
  assert.equal(R.minTxt(29), 1); assert.equal(R.minTxt(750), 13); assert.equal(R.kmTxt(3449), '3,4'); assert.equal(R.kmTxt(12000), '12,0');
});
test('index.html: botón solo con resultado de Ubicar y sesión; capas bajo los pines; casilla de una fila; nada se consulta solo', () => {
  assert.match(html, /const rutaOk = \(\) => !!\(window\.PERISEI_FS && window\.PERISEI_FS\.token && cur && loc\)/);
  for (const id of ['iso-fill', 'iso-line', 'ruta-halo', 'ruta']) assert.match(html, new RegExp(`addLayer\\(\\{ id: '${id}'[^\\n]*'pois-x'\\)`));
  assert.equal((html.match(/data-l="iso"/g) || []).length, 1);
  assert.match(html, /Alcance desde la estación \(5, 10 y 15 min\)/);
  assert.match(html, /Estimado, no verificado: confirme en campo\./); assert.match(html, /por vías de OSM \(vehículo pesado, sin tráfico\)/);
  assert.match(html, /desde el centro del aeródromo \(no hay Estación SEI\)/); assert.match(html, /desde la Estación SEI/);
  assert.equal((html.match(/rutaPedir\(/g) || []).length, 4);                              // definición + ruta (clic) + reintento sin evitar + isócronas (casilla)
});

/* ---------- Ruta que evita impedimentos de acceso ---------- */
const est = p => p.vence && +p.vence < Date.now() ? 'vencido' : (p.viejo ? 'viejo' : 'ok');
const imp = (nombre, extra = {}) => ({ tipo: 'cierre', nombre, lon: -72.4, lat: 5.3 + 500 * M, vence: null, ...extra });
test('impedimentosAEvitar: solo tipo cierre, sin los vencidos; los viejos entran marcados; puentes y obstáculos no', () => {
  const pts = [imp('a'), imp('b', { viejo: true }), imp('c', { vence: new Date(Date.now() - 1000) }), imp('d', { vence: new Date(Date.now() + 864e5) }),
    { ...imp('e'), tipo: 'puente' }, { ...imp('f'), tipo: 'obstaculo' }, { ...imp('g'), tipo: 'hospital' }, { ...imp('h'), tipo: 'estacionsei' }, imp('sin-coord', { lon: undefined }), imp('nan', { lat: NaN })];
  const r = R.impedimentosAEvitar(pts, est);
  assert.deepEqual(r.map(x => [x.nombre, x.viejo]), [['a', false], ['b', true], ['d', false]]);
  assert.deepEqual(Object.keys(r[0]).sort(), ['lat', 'lon', 'nombre', 'viejo']);
  assert.deepEqual(R.impedimentosAEvitar([], est), []);
  assert.equal(R.impedimentosAEvitar(Array.from({ length: 700 }, (_, i) => imp('n' + i)), est).length, 500);
});
test('analizaRuta: evitados por índice, sin evitar por coordenada, y cruce a menos de 40 m (límite exacto)', () => {
  const dx = m => m / (111320 * Math.cos(5.3 * Math.PI / 180));
  const e = [{ nombre: 'A', lon: -72.4 + dx(39), lat: 5.3 + 500 * M, viejo: false }, { nombre: 'B', lon: -72.4 + dx(41), lat: 5.3 + 600 * M, viejo: true }, { nombre: 'C', lon: -72.3, lat: 5.4, viejo: false }];
  const d = { coordenadas: lin, evitados_idx: [0, 1], sin_evitar: [[-72.3, 5.4]] };
  const a = R.analizaRuta(d, e, false);
  assert.deepEqual(a.evitados.map(x => x.nombre), ['A', 'B']); assert.deepEqual(a.sinEvitar.map(x => x.nombre), ['C']);
  assert.deepEqual(a.cruzan.map(x => x.nombre), ['A']); assert.equal(a.fuerte, true);                                 // 39 m cruza; 41 m no
  const b = R.analizaRuta({ ...d, evitados_idx: [], sin_evitar: [] }, e.slice(1), false);
  assert.deepEqual(b.cruzan, []); assert.equal(b.fuerte, false);
  assert.deepEqual(R.analizaRuta({ coordenadas: lin }, e, false).evitados, []);                                           // respuesta sin los campos nuevos
  assert.deepEqual(R.analizaRuta({ ...d, evitados_idx: [9] }, e, false).evitados, []);                                    // índice fuera de rango
});
test('analizaRuta tras el reintento sin evitar: aviso fuerte siempre y lista a menos de 150 m', () => {
  const dx = m => m / (111320 * Math.cos(5.3 * Math.PI / 180));
  const e = [{ nombre: 'cerca', lon: -72.4 + dx(120), lat: 5.3 + 500 * M, viejo: false }, { nombre: 'lejos', lon: -72.4 + dx(160), lat: 5.3 + 500 * M, viejo: false }];
  const a = R.analizaRuta({ coordenadas: lin }, e, true);
  assert.equal(a.fuerte, true); assert.deepEqual(a.cruzan.map(x => x.nombre), ['cerca']); assert.deepEqual(a.evitados, []);
  const sin = R.analizaRuta({ coordenadas: lin }, [], true); assert.equal(sin.fuerte, true); assert.deepEqual(sin.cruzan, []);
});
test('texto: «evita 1 impedimento de acceso» / «evita N impedimentos de acceso»', () => {
  assert.equal(R.impTxt(1), 'evita 1 impedimento de acceso'); assert.equal(R.impTxt(2), 'evita 2 impedimentos de acceso'); assert.equal(R.impTxt(20), 'evita 20 impedimentos de acceso');
});
