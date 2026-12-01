// H-03: los ejes prolongados y sus marcas de km parten del umbral del AIP (rw.thr), no del extremo físico (a/b).
// H-01: resolveAirport entrega la elevación del AIP (elevAip) para el panel.
import test from 'node:test'; import assert from 'node:assert/strict';
import { cargarDatos, datos } from './aislar.mjs';

const G = cargarDatos({ fetch: async () => ({ ok: true, json: async () => datos }) });
const orig = (code, R = 10) => G.aipRunways(datos.aerodromes[code]).flatMap(rw => {
  const os = G.rwOrigins(rw);
  return os.map(o => ({ rw, o, marcas: Array.from({ length: Math.floor(R) }, (_, i) => G.dest(o.from[0], o.from[1], o.dir, (i + 1) * 1000)) }));
});
// marcas del código anterior (desde a/b), para comparar
const viejo = rw => { const brg = G.bearing(rw.a[0], rw.a[1], rw.b[0], rw.b[1]); return [{ from: rw.b, dir: brg }, { from: rw.a, dir: (brg + 180) % 360 }]; };

test('SKYP (sin desplazado): orígenes idénticos a los de antes', () => {
  for (const rw of G.aipRunways(datos.aerodromes.SKYP)) {
    const n = G.rwOrigins(rw), v = viejo(rw);
    for (let i = 0; i < 2; i++) {
      assert.ok(G.distance(n[i].from[0], n[i].from[1], v[i].from[0], v[i].from[1]) < 0.01, 'origen igual');
      assert.equal(n[i].dir, v[i].dir);
    }
  }
});

test('Todos los aeródromos sin desplazado: sin cambio (< 1 cm)', () => {
  let sin = 0;
  for (const code of Object.keys(datos.aerodromes)) for (const rw of G.aipRunways(datos.aerodromes[code])) {
    const A = datos.aerodromes[code], r = A.runways.find(x => x.ref === rw.ref);
    if (r.fisica || (r.desplazado && r.desplazado.length)) continue;
    sin++; const n = G.rwOrigins(rw), v = viejo(rw);
    for (let i = 0; i < 2; i++) assert.ok(G.distance(n[i].from[0], n[i].from[1], v[i].from[0], v[i].from[1]) < 0.01, `${code} ${rw.ref}`);
  }
  assert.ok(sin > 40);
});

for (const [code, esperado] of [['SKSA', 400], ['SKUI', 400]]) {
  test(`${code}: con umbral desplazado el origen se mueve ~${esperado} m hacia adentro en el extremo desplazado`, () => {
    const rws = G.aipRunways(datos.aerodromes[code]), difs = [];
    for (const rw of rws) {
      const n = G.rwOrigins(rw), v = viejo(rw);
      for (let i = 0; i < 2; i++) difs.push(G.distance(n[i].from[0], n[i].from[1], v[i].from[0], v[i].from[1]));
    }
    const mayor = Math.max(...difs), menor = Math.min(...difs);
    assert.ok(Math.abs(mayor - esperado) < 25, `${code}: diferencia máxima ${mayor.toFixed(0)} m`);
    assert.ok(menor < 25, `${code}: el otro extremo no cambia (${menor.toFixed(1)} m)`);
  });
  test(`${code}: la marca de 1 km queda sobre el eje, a 1000 m del umbral`, () => {
    for (const { rw, o, marcas } of orig(code)) {
      assert.ok(Math.abs(G.distance(o.from[0], o.from[1], marcas[0][1], marcas[0][0]) - 1000) < 1);
    }
  });
}

test('Pista sin umbral (OSM): cae a los extremos a/b como antes', () => {
  const rw = { a: [5.0, -72.0], b: [5.0, -72.02] }, n = G.rwOrigins(rw), v = viejo(rw);
  assert.deepEqual(n.map(x => x.from), v.map(x => x.from)); assert.deepEqual(n.map(x => x.dir), v.map(x => x.dir));
});

test('H-01: resolveAirport entrega elevAip del AIP (elev_m) y ninguna si falta', async () => {
  const r = await G.resolveAirport('SKYP');
  assert.equal(r.elevAip, datos.aerodromes.SKYP.elev_m);
  const sin = Object.entries(datos.aerodromes).find(([, A]) => A.elev_m == null && A.elev_ft == null);
  if (sin) assert.equal((await G.resolveAirport(sin[0])).elevAip, null);
});
