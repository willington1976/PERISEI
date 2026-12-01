// Nombre de celda de la cuadrícula de referencia (gridCellName). La función se extrae de index.html sin modificarlo.
// Regla: celda "MM/mm" = minuto de latitud / minuto de longitud (valor absoluto, dentro de su grado). 30″ y 15″ añaden cuadrantes.
// Una celda incluye su borde más cercano al ecuador y a Greenwich. El oráculo de abajo usa aritmética entera exacta (BigInt), sin decimales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A } from './aislar.mjs';

const { gridCellName } = A, NANO = 1_000_000_000n;
const pad2 = n => String(n).padStart(2, '0');
function oraculo(lat, lon, sec) {                          // lat y lon como enteros BigInt en nanograd (1e-9°)
  const f = (v) => { const a = v < 0n ? -v : v, m = a * 60n, i = m / NANO; return { i, fr: m % NANO }; };
  const la = f(lat), lo = f(lon);
  let t = `${pad2(la.i % 60n)}/${pad2(lo.i % 60n)}`, fa = la.fr, fo = lo.fr;
  for (let n = sec === 30 ? 1 : sec === 15 ? 2 : 0; n > 0; n--) {
    const hi = fa >= NANO / 2n, hj = fo >= NANO / 2n;
    t += '-' + ((lat >= 0n) === hi ? 'N' : 'S') + ((lon >= 0n) === hj ? 'E' : 'W');       // la mitad de mayor magnitud queda al sur (lat<0) o al oeste (lon<0)
    fa = (fa * 2n) % NANO; fo = (fo * 2n) % NANO;
  }
  return t;
}
const nano = x => BigInt(Math.round(x * 1e9));
const nombre = (lat, lon, sec) => gridCellName(Number(nano(lat)) / 1e9, Number(nano(lon)) / 1e9, sec);

test('SKYP (ARP 5.319144, -72.384228): 19/23, 19/23-SE, 19/23-SE-SE como en CLAUDE.md', () => {
  assert.equal(gridCellName(5.319144, -72.384228, 60), '19/23');
  assert.equal(gridCellName(5.319144, -72.384228, 30), '19/23-SE');
  assert.equal(gridCellName(5.319144, -72.384228, 15), '19/23-SE-SE');
});
test('los extremos de la pista de SKYP caen en celdas vecinas con nombres distintos', () => {
  assert.equal(gridCellName(5.311922, -72.3912, 60), '18/23');
  assert.equal(gridCellName(5.326272, -72.376881, 60), '19/22');
});

for (const sec of [60, 30, 15]) {
  test(`borde de celda a ${sec}″: la celda incluye el borde más cercano al ecuador y a Greenwich (4 hemisferios)`, () => {
    const paso = sec === 60 ? 60 : sec === 30 ? 120 : 240;                  // celdas por grado
    for (const [sl, so] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (const k of [1, 7, 33, 59, 60 * 5 + 17]) {
      const lat0 = sl * (5 + k / paso), lon0 = so * (72 + k / paso);       // borde interior (hacia el ecuador/Greenwich) de una celda
      const sobre = gridCellName(lat0, lon0, sec);
      const dentro = gridCellName(lat0 + sl * 1e-6, lon0 + so * 1e-6, sec);     // un poco más lejos del ecuador: misma celda que el borde
      const fuera = gridCellName(lat0 - sl * 1e-6, lon0 - so * 1e-6, sec);      // un poco hacia el ecuador: la celda anterior
      assert.equal(sobre, dentro, `${lat0}, ${lon0}`);
      assert.notEqual(sobre, fuera, `${lat0}, ${lon0}`);
    }
  });
}
test('el borde lejano (hacia el polo) pertenece a la celda siguiente', () => {
  assert.equal(gridCellName(5 + 20 / 60, -(72 + 23 / 60), 60), '20/23');       // 5°20′ es el borde sur de la celda 20, no el norte de la 19
  assert.equal(gridCellName(-(5 + 20 / 60), 72 + 23 / 60, 60), '20/23');
  assert.equal(gridCellName(5 + 19.999999 / 60, -(72 + 22.999999 / 60), 60), '19/22');
});
test('exactamente en un grado entero: minuto 00', () => {
  assert.equal(gridCellName(5, -72, 60), '00/00'); assert.equal(gridCellName(-5, 72, 60), '00/00');
  assert.equal(gridCellName(5, -72, 30), '00/00-SE');      // 5°N: la celda crece hacia el norte, el borde es su lado sur; 72°W: crece hacia el oeste, el borde es su lado este
  assert.equal(gridCellName(-5, 72, 30), '00/00-NW');
  assert.equal(gridCellName(0, 0, 60), '00/00'); assert.equal(gridCellName(-0, -0, 60), '00/00');
});
test('el nombre solo se repite cada grado (no depende del grado)', () => {
  assert.equal(gridCellName(5.319144, -72.384228, 60), gridCellName(6.319144, -71.384228, 60));
  assert.equal(gridCellName(5.319144, -72.384228, 60), gridCellName(-5.319144, 72.384228, 60));
});
test('hemisferios: el cuadrante sale de la geografía de la celda, no del signo', () => {
  const lat = 5 + 19.5 / 60, lon = 72 + 23.1 / 60;     // dentro de su celda de 1′: a mitad de la latitud (mitad de mayor magnitud) y a un 10 % de la longitud (mitad de menor magnitud)
  assert.equal(gridCellName(lat, lon, 30), '19/23-NW');       // NE del globo: mayor magnitud en lat = norte; menor magnitud en lon = oeste
  assert.equal(gridCellName(lat, -lon, 30), '19/23-NE');      // NW: mayor magnitud en lat = norte; menor magnitud en lon = el lado de Greenwich = este
  assert.equal(gridCellName(-lat, lon, 30), '19/23-SW');      // SE: mayor magnitud en lat = sur; menor magnitud en lon = oeste
  assert.equal(gridCellName(-lat, -lon, 30), '19/23-SE');     // SW: mayor magnitud en lat = sur; lado de Greenwich = este
});
test('los nombres de 30″ y 15″ empiezan con el de 1′ y los de 15″ con el de 30″', () => {
  for (const [lat, lon] of [[5.319144, -72.384228], [-4.2, -69.9], [12.5, -81.7], [0.0001, -0.0001], [-33.8688, 151.2093]]) {
    const a = gridCellName(lat, lon, 60), b = gridCellName(lat, lon, 30), c = gridCellName(lat, lon, 15);
    assert.ok(b.startsWith(a + '-') && b.length === a.length + 3); assert.ok(c.startsWith(b + '-') && c.length === b.length + 3);
    assert.match(c, /^\d\d\/\d\d(-[NS][EW]){2}$/);
  }
});

test('oráculo exacto (BigInt): 4000 puntos al azar en los 4 hemisferios y las 3 escalas, 0 diferencias', () => {
  let s = 2024, n = 0; const rnd = () => (s = (s * 6364136223846793005n % (2n ** 63n) + 1442695040888963407n) % (2n ** 63n));
  let seed = 987654321; const r = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const mal = [];
  for (let i = 0; i < 4000; i++) {
    const lat = nano((r() * 2 - 1) * 90), lon = nano((r() * 2 - 1) * 180);
    for (const sec of [60, 30, 15]) { n++; const e = oraculo(lat, lon, sec), g = gridCellName(Number(lat) / 1e9, Number(lon) / 1e9, sec); if (e !== g) mal.push(`${Number(lat) / 1e9}, ${Number(lon) / 1e9} @${sec}: ${g} vs ${e}`); }
  }
  assert.deepEqual(mal.slice(0, 5), []); assert.equal(n, 12000);
});
test('oráculo exacto: puntos EN los bordes (múltiplos de 15″ en nanogrados) coinciden en las 3 escalas', () => {
  const mal = [];
  for (const sl of [1n, -1n]) for (const so of [1n, -1n]) for (let k = 0; k <= 240; k += 1) for (const base of [5n, 72n]) {
    const lat = sl * (base * NANO + BigInt(k) * NANO / 240n), lon = so * ((base + 1n) * NANO + BigInt(k) * NANO / 240n);
    for (const sec of [60, 30, 15]) { const e = oraculo(lat, lon, sec), g = gridCellName(Number(lat) / 1e9, Number(lon) / 1e9, sec); if (e !== g) mal.push(`${Number(lat) / 1e9}, ${Number(lon) / 1e9} @${sec}: ${g} vs ${e}`); }
  }
  assert.deepEqual(mal.slice(0, 5), []);
});
