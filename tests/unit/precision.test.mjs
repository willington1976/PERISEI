// Modo precisión: guardar y restaurar el estado de la vista (funciones puras de index.html) y la constante única del tope de imagen.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i = html.indexOf('/*PREC-START*/'), j = html.indexOf('/*PREC-END*/'); assert.ok(i > 0 && j > i);
const P = new Function(`${html.slice(i, j)}\nreturn { precEstado, precZoom, precRestaurar };`)();

test('precEstado guarda inclinación, rumbo y qué capas estaban encendidas', () => {
  assert.deepEqual(P.precEstado(55, 40, { slope: true, hillshade: false }), { pitch: 55, bearing: 40, capas: { slope: true, hillshade: false }, manual: {} });
});
test('precRestaurar devuelve inclinación y rumbo y enciende solo las capas que estaban encendidas y nadie tocó', () => {
  const st = P.precEstado(60, -20, { slope: true, hillshade: true }), apagadas = { slope: false, hillshade: false };
  assert.deepEqual(P.precRestaurar(st, apagadas), { pitch: 60, bearing: -20, encender: ['slope', 'hillshade'] });
  assert.deepEqual(P.precRestaurar({ ...st, manual: { hillshade: true } }, apagadas).encender, ['slope'], 'sombreado cambiado a mano: se respeta');
  assert.deepEqual(P.precRestaurar(P.precEstado(0, 0, apagadas), apagadas).encender, [], 'estaban apagadas: siguen apagadas');
  assert.deepEqual(P.precRestaurar(st, { slope: true, hillshade: true }).encender, [], 'ya encendidas: no se vuelven a encender');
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
test('sombreado del relieve: pleno hasta zoom 15, se desvanece y es cero desde 16,5', () => {
  const a = html.indexOf('const HS_MAX'), b = html.indexOf('/*RELIEVE-END*/'); assert.ok(a > 0 && b > a);
  const hs = new Function(`${html.slice(a, b)}\nreturn hsExag;`)();
  assert.equal(hs(14), 0.6); assert.equal(hs(15), 0.6); assert.equal(hs(16), 0.2); assert.equal(hs(16.5), 0); assert.equal(hs(17.5), 0);
});
