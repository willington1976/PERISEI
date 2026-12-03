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
