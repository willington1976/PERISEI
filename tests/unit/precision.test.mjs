// Modo precisión: guardar y restaurar el estado de la vista (funciones puras de index.html) y la constante única del tope de imagen.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i = html.indexOf('/*PREC-START*/'), j = html.indexOf('/*PREC-END*/'); assert.ok(i > 0 && j > i);
const P = new Function(`${html.slice(i, j)}\nreturn { precEstado, precZoom, precRestaurar };`)();

test('precEstado guarda inclinación, rumbo y si la pendiente estaba encendida', () => {
  assert.deepEqual(P.precEstado(55, 40, true), { pitch: 55, bearing: 40, pendiente: true, manual: false });
  assert.equal(P.precEstado(0, 0, undefined).pendiente, false);
});
test('precRestaurar devuelve inclinación y rumbo guardados y enciende solo si estaba encendida y nadie la tocó', () => {
  const st = P.precEstado(60, -20, true);
  assert.deepEqual(P.precRestaurar(st, false), { pitch: 60, bearing: -20, encender: true });
  assert.equal(P.precRestaurar({ ...st, manual: true }, false).encender, false, 'la cambió a mano: se respeta');
  assert.equal(P.precRestaurar(P.precEstado(60, -20, false), false).encender, false, 'estaba apagada: sigue apagada');
  assert.equal(P.precRestaurar(st, true).encender, false, 'ya está encendida: no se vuelve a encender');
});
test('precZoom: nunca aleja, y acerca hasta tope − 0,3', () => {
  assert.equal(P.precZoom(12, 17), 16.7); assert.equal(P.precZoom(17.2, 17), 17.2); assert.equal(P.precZoom(16.7, 17), 16.7);
});
test('una sola constante MAX_IMG_Z (17) fija maxzoom de Esri y maxZoom del mapa', () => {
  assert.match(html, /const MAX_IMG_Z = 17;/);
  assert.match(html, /maxZoom: MAX_IMG_Z \+ 0\.5/);
  assert.match(html, /map\.addSource\('sat', \{ type: 'raster', tileSize: 256, maxzoom: MAX_IMG_Z,/);
  assert.equal((html.match(/const MAX_IMG_Z/g) || []).length, 1);
});
