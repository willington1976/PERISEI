// Pantalla de espera de acceso (#gate[data-wait]): animación en CSS puro, accesible, sin tocar la lógica de auth.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const auth = readFileSync(new URL('../../auth.js', import.meta.url), 'utf8');
const css = html.slice(html.indexOf('/* Espera de sesión'), html.indexOf('#gate *{'));

test('el bloque de carga tiene role=status/aria-live, anillos aria-hidden (3 anillos + punto) y el texto «Cargando…»', () => {
  assert.match(html, /<div class="g-load" role="status" aria-live="polite"><span class="g-rings" aria-hidden="true"><i><\/i><i><\/i><i><\/i><b><\/b><\/span><span class="g-lt">Cargando…<\/span><\/div>/);
});
test('solo se ve mientras #gate tiene data-wait, y ya no hay texto «Cargando…» en un ::after', () => {
  assert.match(css, /\.g-load\{display:none\}/); assert.match(css, /#gate\[data-wait\] \.g-load\{display:flex/);
  assert.ok(!/data-wait\]::after/.test(html));
});
test('animación de ~1,8 s con anillos desfasados y solo transform y opacity', () => {
  assert.match(css, /animation:g-ring 1\.8s ease-out infinite/); assert.match(css, /nth-child\(2\)\{animation-delay:\.6s\}/); assert.match(css, /nth-child\(3\)\{animation-delay:1\.2s\}/);
  const kf = css.match(/@keyframes g-ring\{(.*)\}\n/)[1];
  const props = [...kf.matchAll(/([a-z-]+):/g)].map(m => m[1]).sort();
  assert.deepEqual([...new Set(props)], ['opacity', 'transform']);
  assert.match(css, /animation:g-ring[^}]*\}/);
});
test('prefers-reduced-motion: sin anillos, quedan el punto y el texto', () => {
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.g-rings i\{display:none\}\}/);
});
test('la lógica de acceso no cambió: el tope de 8 s sigue en auth.js', () => { assert.match(auth, /setTimeout\(\(\) => gate\.removeAttribute\('data-wait'\), 8000\)/); });
