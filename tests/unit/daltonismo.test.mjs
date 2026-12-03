// D-17 de la auditoría de diseño (docs/auditoria-diseno-2026-12-01.md): la escala de pendiente debe leerse con visión normal y con daltonismo.
// Se extrae de index.html (sin modificarlo) la lista SLOPE_CLASSES y el código que pinta la leyenda, y se comprueba con la simulación de Machado (2009):
// (1) luminosidad L* estrictamente decreciente (más pendiente = más oscuro), (2) bins consecutivos distinguibles en normal y en las 3 simulaciones,
// (3) la leyenda y la capa del mapa usan la MISMA lista, (4) lo que no debía cambiar: umbrales, marcas, opacidad y suavizado por defecto.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { medir, TIPOS, simular } from '../daltonismo/simulacion.mjs';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const entre = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error(`No se encontró: ${a}`); return html.slice(i, j); };
const clases = entre('const SLOPE_CLASSES = [', '];') + '];';
const { SLOPE_CLASSES, slopeColor } = new Function(`${clases}\n${entre('function slopeColor', '\n')}\nreturn { SLOPE_CLASSES, slopeColor };`)();
const paleta = SLOPE_CLASSES.map(c => c.rgb);

// Criterio objetivo (el mismo con el que se eligió la paleta): ΔE2000 ≥ 10 y ΔL* ≥ 10 entre bins consecutivos, en visión normal y en las 3 simulaciones.
const MIN_DE = 10, MIN_DL = 10;

test('umbrales y marcas de la leyenda no cambian: 1°, 3°, 5°, 10°, 15° y más', () => {
  assert.deepEqual(SLOPE_CLASSES.map(c => c.max), [1, 3, 5, 10, 15, 91]);
  assert.deepEqual(SLOPE_CLASSES.map(c => c.label), ['< 1° casi plano', '1–3°', '3–5°', '5–10°', '10–15°', '> 15°']);
  for (const c of SLOPE_CLASSES) assert.ok(c.rgb.length === 3 && c.rgb.every(v => Number.isInteger(v) && v >= 0 && v <= 255), c.label);
});

test('luminosidad monótona: más pendiente = más oscuro, en visión normal y en protanopía, deuteranopía y tritanopía', () => {
  const m = medir(paleta);
  for (const t of TIPOS) {
    assert.ok(m[t].monotona, `${t}: L* ${m[t].L.map(v => v.toFixed(0))}`);
    assert.ok(m[t].minDL >= MIN_DL, `${t}: salto de L* mínimo ${m[t].minDL.toFixed(1)}`);
  }
});

test('bins consecutivos distinguibles: ΔE2000 ≥ 10 en visión normal y en las 3 simulaciones', () => {
  const m = medir(paleta);
  for (const t of TIPOS) assert.ok(m[t].minDE >= MIN_DE, `${t}: ΔE mínimo ${m[t].minDE.toFixed(1)} (${m[t].dE.map(v => v.toFixed(0))})`);
});

test('casi plano se ve claro y más de 15° se ve oscuro', () => {
  const L = medir(paleta).normal.L;
  assert.ok(L[0] > 85, 'el plano debe verse claro: L* ' + L[0].toFixed(0));
  assert.ok(L[L.length - 1] < 25, 'lo más empinado debe ser oscuro: L* ' + L[L.length - 1].toFixed(0));
});

test('la capa usa SLOPE_CLASSES: cada rango de pendiente da el color de su clase, en orden', () => {
  const medios = [0, 0.99, 1, 2.99, 3, 4.99, 5, 9.99, 10, 14.99, 15, 60, 90];
  const esperado = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5];
  medios.forEach((d, i) => assert.deepEqual(slopeColor(d), paleta[esperado[i]], `${d}°`));
});

test('la leyenda pinta exactamente los mismos colores y marcas que la capa (se ejecuta el código real de la leyenda)', () => {
  const inicio = html.indexOf("$('legend').innerHTML ="), fin = html.indexOf(';\n', inicio);
  assert.ok(inicio > 0 && fin > inicio, 'no se encontró el código de la leyenda');
  let salida = ''; const $ = () => ({ set innerHTML(v) { salida = v; } });
  new Function('$', 'SLOPE_CLASSES', html.slice(inicio, fin + 1))($, SLOPE_CLASSES);
  const colores = [...salida.matchAll(/background:rgb\((\d+),\s*(\d+),\s*(\d+)\)/g)].map(m => [+m[1], +m[2], +m[3]]);
  assert.deepEqual(colores, paleta, 'los colores de la barra son los de SLOPE_CLASSES');
  assert.deepEqual([...salida.matchAll(/>(\d+)°<\/span>/g)].map(m => +m[1]), [1, 3, 5, 10, 15], 'marcas 1/3/5/10/15°');
  assert.equal((salida.match(/rgb\(/g) || []).length, 6, 'la leyenda no añade otros colores');
});

test('no quedan otras copias de la paleta: SLOPE_CLASSES se define una vez y slopeColor devuelve de ella', () => {
  assert.equal(html.split('const SLOPE_CLASSES').length - 1, 1);
  assert.match(entre('function slopeColor', '\n'), /SLOPE_CLASSES/);
  assert.ok(!/\[46, 160, 67\]|\[128, 40, 140\]/.test(html), 'colores de la paleta anterior (verde/morado) todavía presentes');
});

test('lo que no debía cambiar: opacidad por defecto 55 % y suavizado 110 m', () => {
  assert.match(html, /id="slop"[^>]*value="55"/);
  assert.match(html, /slopeSmoothM\s*=\s*110/);
});

test('la simulación de daltonismo es coherente: blanco, negro y grises no cambian', () => {
  for (const t of TIPOS) { assert.deepEqual(simular([0, 0, 0], t), [0, 0, 0]); for (const g of [255, 128]) assert.ok(simular([g, g, g], t).every(v => Math.abs(v - g) <= 1), `${t} gris ${g}`); }
});
