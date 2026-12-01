// Funciones de datos que ve el bombero: distancias, rumbos, variación magnética, umbrales y elevaciones del AIP.
// Se extraen de index.html sin modificarlo. Las pruebas con { todo } describen el comportamiento correcto de un hallazgo
// confirmado de la revisión (docs/revision-codigo-2026-12-01.md): hoy FALLAN, no rompen "npm test" y se activan al corregir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarDatos, datos } from './aislar.mjs';

const D = cargarDatos();
const { distance, bearing, dest, esc, aipRunways, aipMagVar, aipVar, aipNota } = D;
const AER = datos.aerodromes;

/* ---------- distancia, rumbo y destino ---------- */
function vincenty(p, q) {                                  // elipsoide WGS-84: referencia para medir el error de la esfera
  const f = 1 / 298.257223563, b = 6378137 * (1 - f), R = Math.PI / 180, L = (q.lon - p.lon) * R;
  const U1 = Math.atan((1 - f) * Math.tan(p.lat * R)), U2 = Math.atan((1 - f) * Math.tan(q.lat * R)), s1 = Math.sin(U1), c1 = Math.cos(U1), s2 = Math.sin(U2), c2 = Math.cos(U2);
  let l = L, pr, sS, cS, sg, c2a, cm, i = 0;
  do {
    const sl = Math.sin(l), cl = Math.cos(l); sS = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl); cS = s1 * s2 + c1 * c2 * cl; sg = Math.atan2(sS, cS);
    const sa = c1 * c2 * sl / sS; c2a = 1 - sa * sa; cm = c2a ? cS - 2 * s1 * s2 / c2a : 0;
    const C = f / 16 * c2a * (4 + f * (4 - 3 * c2a)); pr = l; l = L + (1 - C) * f * sa * (sg + C * sS * (cm + C * cS * (-1 + 2 * cm * cm)));
  } while (Math.abs(l - pr) > 1e-12 && ++i < 100);
  const u2 = c2a * (6378137 ** 2 - b * b) / (b * b), A = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), B = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const ds = B * sS * (cm + B / 4 * (cS * (-1 + 2 * cm * cm) - B / 6 * cm * (-3 + 4 * sS * sS) * (-3 + 4 * cm * cm)));
  return b * A * (sg - ds);
}
test('distance: unidades en metros y valores conocidos', () => {
  assert.equal(distance(5, -72, 5, -72), 0);
  assert.ok(Math.abs(distance(0, 0, 0, 1) - 111195) < 5);                                 // 1° de arco en la esfera de la app
  assert.ok(Math.abs(distance(5.311922, -72.3912, 5.326272, -72.376881) - 2249) < 4);     // umbrales de SKYP: ≈ 2249 m (CLAUDE.md)
});
test('distance, bearing y dest son coherentes entre sí (ida y vuelta)', () => {
  for (const [lat, lon] of [[5.3, -72.4], [-4.2, -69.9], [12.5, -81.7]]) for (const brg of [0, 45, 90, 137, 180, 271, 359]) for (const m of [100, 2500, 10000, 25000]) {
    const [x, y] = dest(lat, lon, brg, m); assert.ok(Math.abs(distance(lat, lon, y, x) - m) < 0.01, `${lat} ${brg} ${m}`);
    const d = ((bearing(lat, lon, y, x) - brg + 540) % 360) - 180; assert.ok(Math.abs(d) < 1e-6, `rumbo ${brg} → ${bearing(lat, lon, y, x)}`);
  }
});
test('bearing: puntos cardinales y rango [0, 360)', () => {
  assert.ok(Math.abs(bearing(5, -72, 6, -72) - 0) < 1e-9); assert.ok(Math.abs(bearing(5, -72, 5, -71) - 90) < 0.05);
  assert.ok(Math.abs(bearing(5, -72, 4, -72) - 180) < 1e-9); assert.ok(Math.abs(bearing(5, -72, 5, -73) - 270) < 0.05);
  const r = bearing(5.3, -72.4, 5.2999, -72.4001); assert.ok(r >= 0 && r < 360);
});
test('la esfera de la app difiere de WGS-84 entre 0.4 % y 0.6 % en Colombia (medido: hasta 0.56 %, ≈ 28 m en 5 km; hallazgo H-08)', () => {
  let mx = 0;
  for (const lat of [-4, 1, 5.3, 8, 12.5]) for (const lon of [-81, -75, -72.4, -67]) for (const brg of [0, 30, 90, 150, 225, 300]) for (const m of [100, 2000, 10000, 25000]) {
    const [x, y] = dest(lat, lon, brg, m), e = Math.abs(vincenty({ lat, lon }, { lat: y, lon: x }) - m) / m; mx = Math.max(mx, e);
  }
  assert.ok(mx < 0.006, `error máximo ${(mx * 100).toFixed(3)} %`);
  assert.ok(mx > 0.004, `si baja de 0.4 % la nota del informe (H-08) ya no es cierta: ${(mx * 100).toFixed(3)} %`);
});
test('esc escapa & < > " y la comilla simple, y convierte null/undefined en texto vacío', () => {
  assert.equal(esc(`<img src=x onerror="alert('x')">&`), '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;');
  assert.equal(esc(null), ''); assert.equal(esc(undefined), ''); assert.equal(esc(0), '0');
});

/* ---------- umbrales, elevaciones y pista física ---------- */
test('aipRunways: SKYP, umbrales en el orden de la referencia y elevación en metros', () => {
  const [r] = aipRunways(AER.SKYP); assert.equal(r.ref, '05/23'); assert.deepEqual(r.ids, ['05', '23']);
  assert.deepEqual(r.thr[0], [5.311922, -72.3912]); assert.deepEqual(r.thr[1], [5.326272, -72.376881]);
  assert.ok(Math.abs(r.thrElev[0] - 1006 * 0.3048) < 1e-9); assert.ok(Math.abs(r.thrElev[1] - 1025 * 0.3048) < 1e-9);
  assert.deepEqual(r.a, r.thr[0]); assert.deepEqual(r.b, r.thr[1]);                       // sin umbral desplazado: pista = umbrales
});
test('aipRunways: con umbral desplazado, a/b son el extremo físico y thr sigue siendo el umbral (SKSA 16 y SKUI 31, 400 m)', () => {
  const [sa] = aipRunways(AER.SKSA), [ui] = aipRunways(AER.SKUI);
  assert.ok(Math.abs(distance(...sa.a, ...sa.thr[0]) - 400) < 1.5, String(distance(...sa.a, ...sa.thr[0]))); assert.deepEqual(sa.b, sa.thr[1]);
  assert.ok(Math.abs(distance(...ui.b, ...ui.thr[1]) - 400) < 1.5, String(distance(...ui.b, ...ui.thr[1]))); assert.deepEqual(ui.a, ui.thr[0]);
  assert.match(aipNota(AER.SKSA), /umbral desplazado 16 400 m/); assert.match(aipNota(AER.SKUI), /umbral desplazado 31 400 m/); assert.equal(aipNota(AER.SKYP), '');
});
test('aipRunways: en los 46 aeródromos las unidades y los órdenes son coherentes', () => {
  let n = 0;
  for (const [c, a] of Object.entries(AER)) for (const r of aipRunways(a)) {
    n++; assert.equal(r.ref, `${r.ids[0]}/${r.ids[1]}`, c);
    const largo = distance(...r.thr[0], ...r.thr[1]), fis = distance(...r.a, ...r.b); assert.ok(fis >= largo - 0.5, `${c}: la pista física no puede ser más corta que entre umbrales`);
    r.thrElev.forEach((e, i) => {
      const ft = a.runways.find(x => x.ref === r.ref).ends[i].elev_ft;
      assert.ok(ft == null ? e == null : Math.abs(e - ft * 0.3048) < 1e-9, c);
      if (e != null) assert.ok(e > -50 && e < 3200, `${c}: ${e} m fuera de lo plausible para Colombia`);
    });
  }
  assert.equal(n, 48);
});
test('elevación de umbral: las 7 que el AIP da en metros ya están convertidas a pies y vuelven al valor del AIP', () => {
  const m = { SKAS: [245, 248], SKPC: [51, 54], SKSA: [204, 203], SKSM: [2, 7], SKTM: [378, 341], SKVP: [136, 147], SKVV: [421, 410] };
  for (const [c, v] of Object.entries(m)) { const [r] = aipRunways(AER[c]); r.thrElev.forEach((e, i) => assert.ok(Math.abs(e - v[i]) < 0.05, `${c}: ${e} vs ${v[i]}`)); }
});

/* ---------- variación magnética ---------- */
test('aipVar: Oeste positivo, M = V + variación, para los casos que verifica CLAUDE.md', () => {
  const y = 2026;
  assert.deepEqual(aipVar(AER.SKYP, y), { magvar: 10.2, magsrc: 'AIP 2025, +10′/año' });                 // 10° W (2025) + 1 año × 10′
  assert.deepEqual(aipVar(AER.SKCC, y), { magvar: 10, magsrc: 'AIP 2026, +8′/año' });                    // año del dato = año actual: sin cambio
  assert.deepEqual(aipVar(AER.SKLT, y), { magvar: 10, magsrc: 'AIP 2024' });                             // sin cambio anual: tal cual
  assert.equal(aipVar(AER.SKCO, y).magvar, 5.7); assert.equal(aipVar(AER.SKUI, y).magvar, 6.2);        // SKCO y SKUI ya sin el signo invertido
});
test('aipVar: SKPP usa la derivada de las pistas (AD 2.2 descartada por contradecir AD 2.19)', () => {
  assert.ok(AER.SKPP.declinacion.descartada); assert.deepEqual(aipVar(AER.SKPP, 2026), { magvar: 6, magsrc: 'estimada con los rumbos de pista' });
});
test('aipVar: sin declinación usa la derivada; sin nada, null', () => {
  const sin = { ...AER.SKYP, declinacion: undefined }; assert.deepEqual(aipVar(sin, 2026), { magvar: 8, magsrc: 'estimada con los rumbos de pista' });
  assert.deepEqual(aipVar({ runways: [] }, 2026), { magvar: null, magsrc: '' });
  assert.equal(aipVar({ declinacion: { grados: -3, anio: 2020, cambio_min: -10 }, runways: [] }, 2026).magvar, -4);
});
test('aipVar: los 46 aeródromos dan una variación Oeste entre 2° y 14° para 2026', () => {
  for (const [c, a] of Object.entries(AER)) { const v = aipVar(a, 2026); assert.ok(v.magvar > 2 && v.magvar < 14, `${c}: ${v.magvar}`); assert.ok(v.magsrc, c); }
});
test('aipMagVar (derivada): coincide con var_mag redondeado en los 46', () => {
  for (const [c, a] of Object.entries(AER)) assert.equal(aipMagVar(a), Math.round(a.var_mag), c);
});
test('con el rumbo verdadero 090° y variación 10.2° W el magnético es 100.2°', () => { assert.ok(Math.abs(90 + aipVar(AER.SKYP, 2026).magvar - 100.2) < 1e-9); });

/* ---------- hallazgos confirmados (hoy fallan; ver informe) ---------- */
test('H-05: un reloj del equipo mal puesto no debería mover la variación más de 2° (SKYP, años 1970, 2000 y 2040)', { todo: 'H-05: aipVar extrapola con el año del reloj sin límite' }, () => {
  const base = aipVar(AER.SKYP, 2026).magvar;
  for (const y of [1970, 2000, 2040]) assert.ok(Math.abs(aipVar(AER.SKYP, y).magvar - base) <= 2, `año ${y}: ${aipVar(AER.SKYP, y).magvar} vs ${base}`);
});
test('H-06: un fallo pasajero al leer data/aerodromes.json no debería quedar guardado para siempre', { todo: 'H-06: loadAIP cachea el null del primer fallo' }, async () => {
  let llamadas = 0;
  const R = cargarDatos({ fetch: async () => { llamadas++; if (llamadas === 1) throw new TypeError('Failed to fetch'); return { ok: true, json: async () => ({ aerodromes: { SKYP: { arp: { lat: 5.3, lon: -72.4 } } } }) }; } });
  assert.equal(await R.loadAIP(), null); const segundo = await R.loadAIP();
  assert.ok(segundo && segundo.aerodromes, 'el segundo intento debería volver a pedir el archivo');
});
test('H-07: "lat, lon" fuera de rango (999, 999) debería rechazarse al resolver el aeródromo', { todo: 'H-07: resolveAirport acepta cualquier número' }, async () => {
  const R = cargarDatos({ fetch: async () => ({ ok: true, json: async () => ({ aerodromes: {} }) }) });
  await assert.rejects(() => R.resolveAirport('999, 999'), /rango|latitud|longitud/i);
  await assert.rejects(() => R.resolveAirport('91, 10'), /rango|latitud|longitud/i);
});
test('resolveAirport: "lat, lon" válido se acepta, y el código OACI exige 4 letras', async () => {
  const R = cargarDatos({ fetch: async () => ({ ok: true, json: async () => ({ aerodromes: {} }) }) });
  const p = await R.resolveAirport('5.3191, -72.3842'); assert.equal(p.code, 'PUNTO'); assert.equal(p.lat, 5.3191); assert.equal(p.lon, -72.3842); assert.equal(p.key, '5.3191,-72.3842');
  await assert.rejects(() => R.resolveAirport('SKY'), /4 letras/); await assert.rejects(() => R.resolveAirport('SKYP1'), /4 letras/);
});
