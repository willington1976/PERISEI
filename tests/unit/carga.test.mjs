// Carga y red: H-02 (elevación tardía sobre otro aeródromo), H-04 (teselas de elevación) y H-06 (data/aerodromes.json).
// Reproducen fallos pasajeros con sustitutos de fetch/sampleDEM; el código se extrae de index.html sin modificarlo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarTeselas, cargarElevAt, cargarLoadAirport } from './aislar-carga.mjs';
import { cargarDatos } from './aislar.mjs';

const pendiente = () => { let ok; const p = new Promise(r => { ok = r; }); return { p, ok }; };
const tick = () => new Promise(r => setTimeout(r, 0));

/* ---------- H-02 ---------- */
function escenario() {
  const A = { key: 'A', code: 'AAAA', name: 'A', lat: 1, lon: 1, runways: [] }, B = { key: 'B', code: 'BBBB', name: 'B', lat: 2, lon: 2, runways: [] };
  const cola = [A, B], demoras = new Map();
  const d = {
    resolveAirport: async () => cola.shift(),
    getOSM: async () => ({ t: Date.now(), data: { elements: [] }, missing: [] }),
    sampleDEM: lat => { const x = pendiente(); demoras.set(lat, x); return x.p; },
  };
  return { ...cargarLoadAirport(d), demoras };
}
test('H-02: la elevación tardía de A no se escribe en B (A tarda, el usuario ya cargó B)', async () => {
  const { loadAirport, getCur, demoras, llamadas } = escenario();
  await loadAirport(); assert.equal(getCur().code, 'AAAA');                         // OSM llega al instante; el DEM de A sigue pendiente
  await loadAirport(); assert.equal(getCur().code, 'BBBB');
  demoras.get(2).ok({ elev: 222, slope: 1 }); await tick();                         // B termina primero
  assert.equal(getCur().elev, 222);
  demoras.get(1).ok({ elev: 1111, slope: 1 }); await tick();                        // llega tarde la de A
  assert.equal(getCur().code, 'BBBB'); assert.equal(getCur().elev, 222, 'la elevación de B fue sobrescrita por la de A');
  assert.ok(llamadas.renderInfo.every(x => x == null || x.elev !== 1111), 'el panel llegó a pintar la elevación de A sobre B');
});
test('H-02: si solo llega la de A, B no muestra una elevación que no es suya', async () => {
  const { loadAirport, getCur, demoras } = escenario();
  await loadAirport(); await loadAirport(); demoras.get(1).ok({ elev: 1111, slope: 1 }); await tick();
  assert.equal(getCur().elev, undefined, 'B no debe mostrar una elevación que no es suya');
});
test('H-02: sin cambio de aeródromo la elevación se escribe como siempre', async () => {
  const { loadAirport, getCur, demoras } = escenario();
  await loadAirport(); demoras.get(1).ok({ elev: 311.4, slope: 1 }); await tick();
  assert.equal(getCur().code, 'AAAA'); assert.equal(getCur().elev, 311.4);
});
test('H-02: si el DEM llega mientras OSM sigue en curso, pero A sigue siendo el aeródromo cargado, se escribe', async () => {
  const A = { key: 'A', code: 'AAAA', name: 'A', lat: 1, lon: 1, runways: [] }, osm = pendiente(), dem = pendiente();
  const { loadAirport, getCur } = cargarLoadAirport({ resolveAirport: async () => A, getOSM: () => osm.p, sampleDEM: () => dem.p });
  const carga = loadAirport(); await tick(); dem.ok({ elev: 500, slope: 1 }); await tick();
  assert.equal(getCur().elev, 500); osm.ok({ t: Date.now(), data: { elements: [] }, missing: [] }); await carga;
});

/* ---------- H-04 ---------- */
test('H-04: tras un fallo de red, el siguiente intento vuelve a pedir la tesela', async () => {
  let n = 0; const T = cargarTeselas({ fetch: async () => { n++; if (n === 1) throw new TypeError('Failed to fetch'); return { ok: true, blob: async () => ({}) }; } });
  assert.equal(await T.loadTile(12, 1, 1), null);
  const b = await T.loadTile(12, 1, 1); assert.deepEqual(b, { bitmap: true }, 'la tesela quedó en null aunque la red ya funciona'); assert.equal(n, 2);
});
test('H-04: lo mismo con una respuesta HTTP no OK (502) seguida de un éxito', async () => {
  let n = 0; const T = cargarTeselas({ fetch: async () => { n++; return n === 1 ? { ok: false, status: 502 } : { ok: true, blob: async () => ({}) }; } });
  assert.equal(await T.loadTile(12, 2, 2), null); assert.deepEqual(await T.loadTile(12, 2, 2), { bitmap: true });
});
test('H-04: los éxitos siguen en caché (una sola petición) y las peticiones simultáneas se comparten', async () => {
  let n = 0; const T = cargarTeselas({ fetch: async () => { n++; await tick(); return { ok: true, blob: async () => ({}) }; } });
  const [a, b] = await Promise.all([T.loadTile(12, 3, 3), T.loadTile(12, 3, 3)]); assert.equal(n, 1); assert.strictEqual(a, b);
  await T.loadTile(12, 3, 3); assert.equal(n, 1);
});
test('H-04: las peticiones simultáneas que fallan comparten el fallo y la siguiente reintenta', async () => {
  let n = 0; const T = cargarTeselas({ fetch: async () => { n++; await tick(); if (n === 1) throw new TypeError('Failed to fetch'); return { ok: true, blob: async () => ({}) }; } });
  const [a, b] = await Promise.all([T.loadTile(12, 5, 5), T.loadTile(12, 5, 5)]); assert.equal(a, null); assert.equal(b, null); assert.equal(n, 1);
  assert.deepEqual(await T.loadTile(12, 5, 5), { bitmap: true }); assert.equal(n, 2);
});
test('H-04: el tope de 240 teselas se mantiene', async () => {
  const T = cargarTeselas({ fetch: async () => ({ ok: true, blob: async () => ({}) }) });
  for (let i = 0; i < 300; i++) await T.loadTile(12, i, 0); assert.ok(T.tileCache.size <= 240, String(T.tileCache.size));
});
test('H-04: elevAt (sendas) no deja guardado un fallo de la rejilla y reintenta', async () => {
  let n = 0; const S = 256 + 10;
  const E = cargarElevAt({ demGrid: async () => { n++; return n === 1 ? null : new Float32Array(S * S).fill(311); } });
  assert.equal(await E.elevAt(5.32, -72.38), null);
  const v = await E.elevAt(5.32, -72.38); assert.ok(Math.abs(v - 311) < 1e-6, String(v)); assert.equal(n, 2);
  await E.elevAt(5.32, -72.38); assert.equal(n, 2, 'el éxito debe seguir en caché');
});

/* ---------- H-06 ---------- */
const datosOk = { aerodromes: { SKYP: { arp: { lat: 5.3, lon: -72.4 } } } };
test('H-06: un fallo pasajero al leer data/aerodromes.json no queda guardado: la siguiente petición reintenta', async () => {
  let n = 0; const R = cargarDatos({ fetch: async () => { n++; if (n === 1) throw new TypeError('Failed to fetch'); return { ok: true, json: async () => datosOk }; } });
  assert.equal(await R.loadAIP(), null); const segundo = await R.loadAIP();
  assert.ok(segundo && segundo.aerodromes, 'el segundo intento debería volver a pedir el archivo'); assert.equal(n, 2);
});
test('H-06: lo mismo con HTTP 503 y con JSON dañado', async () => {
  let n = 0; let R = cargarDatos({ fetch: async () => { n++; return n === 1 ? { ok: false, status: 503 } : { ok: true, json: async () => datosOk }; } });
  assert.equal(await R.loadAIP(), null); assert.ok((await R.loadAIP()).aerodromes);
  n = 0; R = cargarDatos({ fetch: async () => { n++; return n === 1 ? { ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } } : { ok: true, json: async () => datosOk }; } });
  assert.equal(await R.loadAIP(), null); assert.ok((await R.loadAIP()).aerodromes);
});
test('H-06: el éxito sigue en caché (una sola petición) y las peticiones simultáneas se comparten', async () => {
  let n = 0; const R = cargarDatos({ fetch: async () => { n++; await tick(); return { ok: true, json: async () => datosOk }; } });
  const [a, b] = await Promise.all([R.loadAIP(), R.loadAIP()]); assert.strictEqual(a, b); assert.equal(n, 1);
  await R.loadAIP(); assert.equal(n, 1);
});
test('H-06: resolveAirport se recupera solo tras el fallo (usa el AIP en el segundo intento)', async () => {
  let n = 0;
  const R = cargarDatos({ fetch: async () => { n++; if (n === 1) throw new TypeError('Failed to fetch'); return { ok: true, json: async () => ({ ciclo: 'x', aerodromes: { SKMD: { name: 'MEDELLÍN', arp: { lat: 6.2, lon: -75.6 }, runways: [] } } }) }; } });
  await assert.rejects(() => R.resolveAirport('SKMD'));                                  // sin el AIP cae a OSM (sustituto: falla)
  const a = await R.resolveAirport('SKMD'); assert.equal(a.code, 'SKMD'); assert.equal(a.lat, 6.2);
});
