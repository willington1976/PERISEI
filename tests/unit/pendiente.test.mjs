// Aritmética de elevación y pendiente que ve el bombero (decodeTerrarium, pixelSizeM, slopeAt, slopeColor). Se extrae de index.html sin modificarlo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const entre = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error(`No se encontró: ${a}`); return html.slice(i, j); };
const clases = entre('const SLOPE_CLASSES = [', '];') + '];';
const { decodeTerrarium, pixelSizeM, tileCenterLat, slopeAt, slopeColor } = new Function('RAD', `${clases}\n${entre('const decodeTerrarium', 'const tileCache')}\nreturn { decodeTerrarium, pixelSizeM, tileCenterLat, slopeAt, slopeColor };`)(Math.PI / 180);

test('Terrarium: nivel del mar y valores conocidos (m = R·256 + G + B/256 − 32768)', () => {
  assert.equal(decodeTerrarium(128, 0, 0), 0); assert.equal(decodeTerrarium(128, 100, 0), 100); assert.equal(decodeTerrarium(128, 0, 128), 0.5); assert.equal(decodeTerrarium(131, 232, 0), 1000);
  assert.equal(decodeTerrarium(0, 0, 0), -32768); assert.ok(Math.abs(decodeTerrarium(131, 232, 255) - 1000.99609375) < 1e-9);
});
test('tamaño de píxel: 38.22 m en el ecuador a z12 y proporcional al coseno de la latitud', () => {
  assert.ok(Math.abs(pixelSizeM(12, 0) - 40075016.686 / (256 * 4096)) < 1e-9); assert.ok(Math.abs(pixelSizeM(12, 0) - 38.2185) < 1e-3);
  assert.ok(Math.abs(pixelSizeM(12, 5.3) / pixelSizeM(12, 0) - Math.cos(5.3 * Math.PI / 180)) < 1e-12); assert.ok(Math.abs(pixelSizeM(11, 5) / pixelSizeM(12, 5) - 2) < 1e-12);
});
test('latitud del centro de una tesela de Web Mercator', () => {
  assert.ok(Math.abs(tileCenterLat(0, 0)) < 1e-9);                                     // la tesela única del mundo: centro en el ecuador
  assert.ok(tileCenterLat(12, 1987) > 5 && tileCenterLat(12, 1987) < 5.5, String(tileCenterLat(12, 1987)));   // tesela de SKYP
});
const rejilla = (f, S = 5) => { const e = new Float32Array(S * S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) e[j * S + i] = f(i, j); return e; };
test('pendiente de un plano inclinado en cada dirección: atan(desnivel / distancia)', () => {
  const px = 30;
  for (const [nombre, f, grados] of [['10 % al este', (i) => i * 3, Math.atan(0.1)], ['10 % al sur', (i, j) => j * 3, Math.atan(0.1)], ['10 % al oeste', (i) => -i * 3, Math.atan(0.1)], ['45°', (i) => i * px, Math.PI / 4], ['diagonal de 5 %', (i, j) => (i + j) * 1.5, Math.atan(Math.hypot(0.05, 0.05))]]) {
    const s = slopeAt(rejilla(f), 5, 2 * 5 + 2, px); assert.ok(Math.abs(s - grados * 180 / Math.PI) < 1e-4, `${nombre}: ${s}`);
  }
});
test('pendiente: terreno plano = 0° y un pico aislado de 1 píxel no se amplifica más de lo que corresponde a Horn', () => {
  assert.equal(slopeAt(rejilla(() => 1500), 5, 12, 30), 0);
  const pico = rejilla((i, j) => i === 2 && j === 2 ? 10 : 0); assert.equal(slopeAt(pico, 5, 12, 30), 0);        // el píxel central no entra en su propio cálculo (Horn)
});
test('clases de pendiente: bordes 1°, 3°, 5°, 10°, 15° y más', () => {
  const idx = d => { const c = slopeColor(d); return [[244, 239, 192], [210, 192, 108], [149, 143, 120], [102, 105, 112], [49, 68, 107], [0, 32, 77]].findIndex(x => x.join() === c.join()); };
  assert.deepEqual([0, 0.99, 1, 2.99, 3, 4.99, 5, 9.99, 10, 14.99, 15, 60, 90].map(idx), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5]);
});
