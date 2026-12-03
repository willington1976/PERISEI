// Textos de la interfaz corregidos por la auditoría de diseño (D-13, D-15) y su estado.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('D-15: los tres campos de correo usan un ejemplo genérico y no un nombre real', () => {
  for (const id of ['lg-mail', 'rg-mail', 'rc-mail']) assert.match(html, new RegExp(`id="${id}"[^>]*placeholder="nombre\.apellido@aerocivil\.gov\.co"`));
  assert.ok(!/willington.pena/i.test(html));
});

test('D-13: «Ubicar» dice «Desde umbral» / «En el umbral» (la medida parte del umbral del AIP) y no «cabecera»', () => {
  assert.match(html, /En el umbral \$\{esc\(id\)\}/); assert.match(html, /Desde umbral \$\{esc\(id\)\}: /);
  assert.ok(!/En la cabecera \$\{|Desde cabecera \$\{/.test(html));
});
test('D-13: el estado «por revisar» del AIP se explica en lenguaje sencillo; el campo de datos por_revisar no cambia', () => {
  assert.match(html, /\(dato del AIP sin verificar en terreno\)/); assert.ok(!/\(por revisar\)/.test(html));
  assert.match(html, /a\.aip\.estado === 'por_revisar'/);                       // la condición sigue leyendo el mismo campo del JSON
});
test('D-13: sin cambio de cálculo: distancia y radial siguen saliendo de la misma expresión', () => {
  assert.match(html, /\(dd \/ 1852\)\.toFixed\(2\)\} NM · radial \$\{brgTxt\(bearing\(p\[0\], p\[1\], lat, lon\), mv\)\}/); assert.match(html, /dd < 15 \?/);
});

/* ---- D-18: la atribución y la escala del mapa no quedan bajo el panel de escritorio ---- */
const css18 = html.slice(html.indexOf('/* Escritorio y apaisado (D-18)'), html.indexOf('/* Celular apaisado (D-03)'));
test('D-18: en escritorio (≥ 701 px) la escala y la atribución quedan a la derecha del panel (12 + 336 px) y la atribución puede partirse en líneas', () => {
  assert.match(css18, /@media\(min-width:701px\)\{#map \.maplibregl-ctrl-bottom-left\{margin-left:360px\}#map \.maplibregl-ctrl-bottom-right\{max-width:calc\(100% - 360px\)\}\}/);
});
test('D-18: en apaisado de celular (panel de 280 px) el margen se reduce a 304 px', () => {
  assert.match(css18, /@media\(min-width:701px\) and \(max-height:500px\)\{#map \.maplibregl-ctrl-bottom-left\{margin-left:304px\}#map \.maplibregl-ctrl-bottom-right\{max-width:calc\(100% - 304px\)\}\}/);
});
test('D-18: no se acortan ni se quitan los textos de atribución de las fuentes', () => {
  for (const t of ["attribution: 'Elevación: AWS Terrain Tiles (SRTM y otras fuentes)'", "attribution: '© OpenStreetMap contributors'", "attribution: 'Imagen: Esri, Maxar, Earthstar Geographics'"]) assert.ok(html.includes(t), t);
  assert.ok(!/customAttribution|attributionControl:\s*false/.test(html));
});
test('D-18: la regla de celular (≤ 700 px, sobre la hoja) sigue igual', () => {
  assert.match(html, /@media\(max-width:700px\)\{#map \.maplibregl-ctrl-bottom-left,#map \.maplibregl-ctrl-bottom-right\{bottom:var\(--sh,0px\)\}\}/);
});
