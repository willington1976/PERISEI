// Ruta e isócronas: funciones puras del cliente (bloque /*RUTA-START*/…/*RUTA-END*/ de index.html, extraído sin modificarlo).
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i = html.indexOf('/*RUTA-START*/'), j = html.indexOf('/*RUTA-END*/');
const R = new Function(`${html.slice(i, j)}\nreturn { distPuntoSegmento, distPuntoLinea, restriccionesCercanas, impedimentosAEvitar, analizaRuta, analizaDestino, lineaCruzaImp, poligonoImp, impTxt, claveIso, isoVigente, puntoRotulo, msgRuta, minTxt, kmTxt, RUTA_CERCA_M, ISO_VIGENCIA_MS };`)();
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
const api = createRequire(import.meta.url)('../../api/ruta.js');
const dxm = m => m / (111320 * Math.cos(5.3 * Math.PI / 180));
const imp2 = (n, mE, mN) => ({ nombre: n, lon: -72.4 + dxm(mE), lat: 5.3 + mN * M, viejo: false });
test('polígono del cliente = polígono que manda api/ruta.js a ORS (mismo constructor, mismos números)', () => {
  for (const [lon, lat] of [[-72.386489, 5.322555], [-75.5, 6.2], [-81.7, 12.5]]) assert.deepEqual(R.poligonoImp(lon, lat), api.poligonoEvitar([lon, lat])[0]);
});
test('cruce por geometría: entra en el polígono de 30 m, no por cercanía de 40 m', () => {
  assert.equal(R.lineaCruzaImp(lin, imp2('a', 25, 500)), true);                 // a 25 m de la línea: dentro del polígono
  assert.equal(R.lineaCruzaImp(lin, imp2('b', 31, 500)), false);                // a 31 m: fuera (el criterio viejo de 40 m lo habría marcado)
  assert.equal(R.lineaCruzaImp(lin, imp2('c', 0, 500)), true);                  // sobre la línea
  assert.equal(R.lineaCruzaImp([[-72.4, 5.3 + 400 * M]], imp2('d', 0, 400)), true);   // un solo punto dentro
  assert.equal(R.lineaCruzaImp([[-72.4 + dxm(100), 5.3], [-72.4 + dxm(100), 5.3 + 900 * M]], imp2('e', 0, 500)), false);
  assert.equal(R.lineaCruzaImp([[-72.4 - dxm(100), 5.3 + 500 * M], [-72.4 + dxm(100), 5.3 + 500 * M]], imp2('f', 0, 500)), true);   // segmento que la atraviesa sin vértices dentro
});
test('analizaRuta: evitados por índice, sin evitar por coordenada; cruce por polígono; ámbar entre 30 y 60 m', () => {
  const e = [imp2('A', 25, 500), imp2('B', 45, 600), imp2('C', 80, 700), { nombre: 'S', lon: -72.3, lat: 5.4, viejo: false }];
  const d = { coordenadas: lin, evitados_idx: [1, 2], sin_evitar: [[-72.3, 5.4]] };
  const a = R.analizaRuta(d, e);
  assert.deepEqual(a.evitados.map(x => x.nombre), ['B', 'C']); assert.deepEqual(a.sinEvitar.map(x => x.nombre), ['S']);
  assert.deepEqual(a.cruzan.map(x => x.nombre), ['A']); assert.equal(a.cruza, true);
  assert.deepEqual(a.cerca.map(x => x.nombre), ['B']); assert.ok(Math.abs(a.cerca[0].d - 45) < 0.5);        // C a 80 m: ni cruza ni ámbar
  const b = R.analizaRuta({ ...d, evitados_idx: [1, 2] }, e.slice(1));
  assert.equal(b.cruza, false); assert.deepEqual(b.cruzan, []);
  assert.deepEqual(R.analizaRuta({ coordenadas: lin }, e).evitados, []);                                      // respuesta sin los campos nuevos
  assert.deepEqual(R.analizaRuta({ ...d, evitados_idx: [9] }, e).evitados, []);                               // índice fuera de rango
});
test('analizaRuta: un impedimento «sin evitar» (a menos de 60 m de un extremo) no cuenta como cruce ni como ámbar', () => {
  const s = imp2('S', 0, 20), d = { coordenadas: lin, evitados_idx: [], sin_evitar: [[s.lon, s.lat]] };
  const a = R.analizaRuta(d, [s]); assert.equal(a.cruza, false); assert.deepEqual(a.cerca, []); assert.deepEqual(a.sinEvitar.map(x => x.nombre), ['S']);
});
test('estados excluyentes: evitó todo (ok) · cruza aunque el servidor diga que evitó (c) · sin impedimentos', () => {
  const ok = R.analizaRuta({ coordenadas: lin, evitados_idx: [0] }, [imp2('A', 120, 500)]); assert.equal(ok.cruza, false); assert.equal(ok.evitados.length, 1);
  const c = R.analizaRuta({ coordenadas: lin, evitados_idx: [0] }, [imp2('A', 10, 500)]); assert.equal(c.cruza, true); assert.equal(c.evitados.length, 1);   // dice que evitó, la geometría lo cruza
  assert.equal(R.analizaRuta({ coordenadas: lin }, []).cruza, false);
});
const N = m => [-72.4, 5.3 + m * M], E = (m, n) => [-72.4 + dxm(m), 5.3 + n * M];
test('destino: a más de 100 m del último punto → «queda a N m»; a 100 m exactos o menos no', () => {
  assert.deepEqual(R.analizaDestino(lin, E(0, 1000 + 250)), { lejos: 250 });
  assert.deepEqual(R.analizaDestino(lin, E(0, 1000 + 99)), {});
  assert.deepEqual(R.analizaDestino(lin, E(60, 1000)), {});                     // 60 m al lado del final: no es aviso
});
test('ida y vuelta (calzada separada): la ruta pasa del destino y regresa por el mismo camino → retorno, no «destino lejos»', () => {
  // sube por una calzada, pasa junto al destino (en y=600), sigue 300 m hasta el retorno y baja por la otra calzada (20 m al lado) hasta el destino
  const ruta = [N(0), N(400), N(600), N(900), E(20, 900), E(20, 600)];
  assert.deepEqual(R.analizaDestino(ruta, E(20, 600)), { retorno: 300 });
  assert.equal(R.analizaDestino(ruta, E(20, 600)).lejos, undefined);
});
test('ida y vuelta: una llegada normal, un lazo corto y un regreso por otra vía no son retorno', () => {
  assert.deepEqual(R.analizaDestino([N(0), N(500), N(1000)], N(1000)), {});
  assert.deepEqual(R.analizaDestino([N(0), N(500), N(540), E(15, 540), E(15, 500)], E(15, 500)), {});          // lazo de unos 80 m: llegada normal
  const otra = [N(0), N(500), N(800), E(300, 800), E(300, 500)];                                                // vuelve 300 m al lado: otra vía
  assert.deepEqual(R.analizaDestino(otra, E(300, 500)), {});
});
test('texto: «evita 1 impedimento de acceso» / «evita N impedimentos de acceso»', () => {
  assert.equal(R.impTxt(1), 'evita 1 impedimento de acceso'); assert.equal(R.impTxt(2), 'evita 2 impedimentos de acceso'); assert.equal(R.impTxt(20), 'evita 20 impedimentos de acceso');
});
test('ida y vuelta con vértices escasos (un solo tramo largo de ida): se parte en el punto más cercano al destino', () => {
  const ruta = [N(0), E(-11, 300), E(-11, 1050), E(0, 1050), E(0, 600)];
  assert.deepEqual(R.analizaDestino(ruta, E(0, 600)), { retorno: 450 });
});
