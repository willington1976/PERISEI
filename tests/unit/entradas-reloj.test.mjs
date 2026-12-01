// H-05 (variación magnética con un reloj mal puesto) y H-07 ("lat, lon" fuera de rango). El código se extrae de index.html sin modificarlo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarDatos, datos, A } from './aislar.mjs';
import { cargarLoadAirport } from './aislar-carga.mjs';

const AER = datos.aerodromes, PUB = 2026, NOTA = ' · fecha del equipo fuera de rango';
const ok = async () => ({ ok: true, json: async () => datos });
const antes = (a, hoy) => { const d = a.declinacion; return Math.round((d.grados + (d.cambio_min != null ? (hoy - d.anio) * d.cambio_min / 60 : 0)) * 10) / 10; };   // la fórmula de antes del arreglo

/* ---------- H-05 ---------- */
test('H-05: el año de publicación se toma del ciclo del JSON ("A 73/26 (2026-10-01)" → 2026)', () => {
  const R = cargarDatos(); assert.equal(typeof R.anioCiclo, 'function', 'falta anioCiclo en index.html');
  assert.equal(R.anioCiclo(datos.ciclo), 2026); assert.equal(R.anioCiclo('A 1/27 (2027-03-04)'), 2027);
  for (const x of [undefined, null, '', 'desconocido', 'A 73/26']) assert.equal(R.anioCiclo(x), null, String(x));
});
test('H-05: con el reloj correcto el resultado es IDÉNTICO al de antes, en los 46 aeródromos', () => {
  const R = cargarDatos(); let n = 0;
  for (const [c, a] of Object.entries(AER)) {
    const v = R.aipVar(a, 2026, PUB);
    if (a.declinacion && !a.declinacion.descartada) { n++; assert.equal(v.magvar, antes(a, 2026), c); assert.ok(!v.magsrc.includes('fuera de rango'), c); }
    else assert.equal(v.magsrc, 'estimada con los rumbos de pista', c);
  }
  assert.equal(n, 45);                                                                             // 46 menos SKPP, que usa la derivada
});
test('H-05: casos de CLAUDE.md con el reloj correcto: SKYP 10,2° W, SKCO 5,7, SKSA 10,8, SKPP "6° W estimada"', () => {
  const R = cargarDatos();
  assert.deepEqual(R.aipVar(AER.SKYP, 2026, PUB), { magvar: 10.2, magsrc: 'AIP 2025, +10′/año' });
  assert.equal(R.aipVar(AER.SKCO, 2026, PUB).magvar, 5.7); assert.equal(R.aipVar(AER.SKSA, 2026, PUB).magvar, 10.8);
  assert.deepEqual(R.aipVar(AER.SKPP, 2026, PUB), { magvar: 6, magsrc: 'estimada con los rumbos de pista' });
  assert.deepEqual(R.aipVar(AER.SKLT, 2026, PUB), { magvar: 10, magsrc: 'AIP 2024' });
});
test('H-05: relojes en el pasado (1970, 2000, 2025) usan el año de publicación y llevan la nota', () => {
  const R = cargarDatos();
  for (const y of [1970, 2000, 2025]) assert.deepEqual(R.aipVar(AER.SKYP, y, PUB), { magvar: 10.2, magsrc: 'AIP 2025, +10′/año' + NOTA }, String(y));
});
test('H-05: relojes en el futuro lejano (2030, 2035, 2099) usan publicación + 3 años (2029) y llevan la nota', () => {
  const R = cargarDatos();                                                                         // SKYP: 10° + (2029 − 2025) × 10′ = 10,67 → 10,7
  for (const y of [2030, 2035, 2099]) assert.deepEqual(R.aipVar(AER.SKYP, y, PUB), { magvar: 10.7, magsrc: 'AIP 2025, +10′/año' + NOTA }, String(y));
});
test('H-05: dentro del rango (2026 a 2029) se proyecta normal y sin nota', () => {
  const R = cargarDatos(); const esp = { 2026: 10.2, 2027: 10.3, 2028: 10.5, 2029: 10.7 };
  for (const [y, v] of Object.entries(esp)) assert.deepEqual(R.aipVar(AER.SKYP, +y, PUB), { magvar: v, magsrc: 'AIP 2025, +10′/año' }, y);
});
test('H-05: un reloj mal puesto nunca mueve la variación más de 0,5° del valor de 2029 ni 0° del de 2026 (los 45 con proyección)', () => {
  const R = cargarDatos();
  for (const [c, a] of Object.entries(AER)) {
    if (!a.declinacion || a.declinacion.descartada) continue;
    const base = R.aipVar(a, 2026, PUB).magvar, tope = R.aipVar(a, 2029, PUB).magvar;
    for (const y of [1970, 2000, 2025]) assert.equal(R.aipVar(a, y, PUB).magvar, base, `${c} ${y}`);
    for (const y of [2030, 2040, 2100]) assert.equal(R.aipVar(a, y, PUB).magvar, tope, `${c} ${y}`);
    assert.ok(Math.abs(tope - base) <= 1.0, `${c}: ${base} → ${tope}`);                            // 3 años de cambio anual (máx. 19′/año ≈ 0,95°)
  }
});
test('H-05: sin cambio anual el valor no depende del reloj y no lleva nota', () => {
  const R = cargarDatos();
  for (const y of [1970, 2026, 2099]) assert.deepEqual(R.aipVar(AER.SKLT, y, PUB), { magvar: 10, magsrc: 'AIP 2024' }, String(y));
});
test('H-05: la variación derivada de las pistas tampoco depende del reloj ni lleva nota', () => {
  const R = cargarDatos(); for (const y of [1970, 2099]) assert.deepEqual(R.aipVar(AER.SKPP, y, PUB), { magvar: 6, magsrc: 'estimada con los rumbos de pista' });
});
test('H-05: sin fecha de publicación el rango parte del año de AD 2.2 (SKYP 2025–2028)', () => {
  const R = cargarDatos();
  assert.deepEqual(R.aipVar(AER.SKYP, 2026, null), { magvar: 10.2, magsrc: 'AIP 2025, +10′/año' });
  assert.deepEqual(R.aipVar(AER.SKYP, 1970, null), { magvar: 10, magsrc: 'AIP 2025, +10′/año' + NOTA });
  assert.deepEqual(R.aipVar(AER.SKYP, 2040, null), { magvar: 10.5, magsrc: 'AIP 2025, +10′/año' + NOTA });
});
test('H-05: un año no numérico (reloj dañado) no produce NaN', () => {
  const R = cargarDatos(); for (const y of [NaN, Infinity, -Infinity]) { const v = R.aipVar(AER.SKYP, y, PUB); assert.ok(Number.isFinite(v.magvar), String(y)); }
});
test('H-05: resolveAirport usa el año de publicación y el reloj del equipo (reloj 1970 y 2035 simulados)', async () => {
  for (const [anio, magvar, nota] of [[2026, 10.2, ''], [1970, 10.2, NOTA], [2035, 10.7, NOTA]]) {
    const R = cargarDatos({ fetch: ok, anio }); const a = await R.resolveAirport('SKYP');
    assert.equal(a.magvar, magvar, `reloj ${anio}`); assert.equal(a.magsrc, 'AIP 2025, +10′/año' + nota, `reloj ${anio}`);
  }
});

/* ---------- H-07 ---------- */
test('H-07: la coordenada "lat, lon" fuera de rango se rechaza con un mensaje claro y marcado como error de entrada', async () => {
  const R = cargarDatos({ fetch: ok });
  for (const t of ['999, 999', '91, 10', '10, 200', '-91, 0', '0, -181', '90.0001, 0', '0, 180.0001', '99999999999999999999, 1']) {
    await assert.rejects(() => R.resolveAirport(t), e => { assert.match(e.message, /fuera de rango/, t); assert.match(e.message, /90/); assert.match(e.message, /180/); assert.equal(e.entrada, true, t); return true; }, t);
  }
});
test('H-07: si latitud y longitud parecen invertidas, el mensaje lo sugiere', async () => {
  const R = cargarDatos({ fetch: ok });
  await assert.rejects(() => R.resolveAirport('151.2, -33.8'), /invirti/i);
  await assert.rejects(() => R.resolveAirport('999, 999'), e => !/invirti/i.test(e.message));          // 999 no es una longitud válida: no se sugiere invertir
  assert.equal((await R.resolveAirport('-72.38, 5.31')).lat, -72.38);                                   // válido como latitud: se acepta tal cual
});
test('H-07: los límites exactos y las coordenadas válidas se siguen aceptando', async () => {
  const R = cargarDatos({ fetch: ok });
  for (const [t, la, lo] of [['90, 180', 90, 180], ['-90, -180', -90, -180], ['0, 0', 0, 0], ['5.3191, -72.3842', 5.3191, -72.3842], ['5.3191,-72.3842', 5.3191, -72.3842], ['-33.8688, 151.2093', -33.8688, 151.2093]]) {
    const a = await R.resolveAirport(t); assert.equal(a.code, 'PUNTO', t); assert.equal(a.lat, la); assert.equal(a.lon, lo);
  }
});
test('H-07: una entrada fuera de rango no cambia el estado: mismo aeródromo, panel sin tocar, solo el aviso', async () => {
  const R = cargarDatos({ fetch: ok }); let texto = 'SKYP';
  const { loadAirport, getCur, getLoading, llamadas } = cargarLoadAirport({ resolveAirport: () => R.resolveAirport(texto), getOSM: async () => ({ t: Date.now(), data: { elements: [] }, missing: [] }), sampleDEM: async () => null });
  await loadAirport(); const antes = getCur(); assert.equal(antes.code, 'SKYP'); const info = llamadas.renderInfo.length;
  for (const t of ['999, 999', '91, 10', '10, 200']) {
    texto = t; await loadAirport();
    assert.strictEqual(getCur(), antes, `${t}: cur fue reemplazado`); assert.equal(getCur().lat, antes.lat); assert.equal(getLoading(), false);
    assert.equal(llamadas.renderInfo.length, info, `${t}: el panel de datos fue repintado`);
  }
  assert.equal(llamadas.errores.length, 3); assert.ok(llamadas.errores.every(m => /fuera de rango/.test(m)), llamadas.errores.join(' | '));
});
test('H-07: sin aeródromo cargado, una entrada fuera de rango tampoco crea uno', async () => {
  const R = cargarDatos({ fetch: ok });
  const { loadAirport, getCur, llamadas } = cargarLoadAirport({ resolveAirport: () => R.resolveAirport('999, 999'), getOSM: async () => ({}), sampleDEM: async () => null });
  await loadAirport(); assert.equal(getCur(), null); assert.equal(llamadas.renderInfo.length, 0); assert.equal(llamadas.errores.length, 1);
});
test('H-07: los demás errores (por ejemplo, sin red) siguen repintando el panel como antes', async () => {
  const R = cargarDatos({ fetch: ok }); let texto = 'SKYP';
  const { loadAirport, getCur, llamadas } = cargarLoadAirport({ resolveAirport: () => R.resolveAirport(texto), getOSM: async () => { throw new Error('OpenStreetMap no responde'); }, sampleDEM: async () => null });
  await loadAirport(); assert.equal(getCur().code, 'SKYP'); assert.equal(llamadas.errores.length, 1); assert.ok(llamadas.renderInfo.length >= 2, 'el panel debe mostrar «Sin datos OSM»');
});

/* ---------- "Ubicar coordenada" (parseCoord) ---------- */
test('H-07 / Ubicar: 999,999 y otros fuera de rango dan error y no devuelven ninguna coordenada', () => {
  for (const t of ['999, 999', '91, 200', '-91, -200', '90.0001N 10E', '10N 180.0001E', '95, 200']) assert.throws(() => A.parseCoord(t), /fuera de rango/, t);
});
test('H-07 / Ubicar: se conserva la regla de lat/lon invertidas (primer valor > 90° y latitud válida al invertir)', () => {
  const r = A.parseCoord('91, 10'); assert.equal(r.lat, 10); assert.equal(r.lon, -91); assert.match(r.notes.join(' '), /primer valor no cabe como latitud/);
  const s = A.parseCoord('151.2093, -33.8688'); assert.equal(s.lat, -33.8688); assert.equal(s.lon, 151.2093);
  assert.throws(() => A.parseCoord('95, 200'), /fuera de rango/);                                  // al invertir la latitud (200) tampoco es válida
});
