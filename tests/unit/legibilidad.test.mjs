// D-04 y D-06 de la auditoría de diseño (docs/auditoria-diseno-2026-12-01.md): contraste AA del texto secundario y leyenda de pendiente visible.
// Los colores se leen del CSS de index.html y la razón se calcula con la fórmula WCAG 2.1. El panel va al 95 % (oscuro) y 97 % (claro) sobre el mapa:
// se compone sobre el color más oscuro del fondo (#0e1013), que es el caso desfavorable para el tema claro.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));

const hex = h => { const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(h.trim()); assert.ok(m, 'color hex: ' + h); const s = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]; return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)); };
const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
const razon = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const mezcla = (f, a, b) => [0, 1, 2].map(i => f[i] * a + b[i] * (1 - a));
const vars = sel => { const i = css.indexOf(sel + '{'); assert.ok(i >= 0, sel); const j = css.indexOf('}', i); const o = {}; for (const m of css.slice(i, j).matchAll(/--([\w-]+):([^;]+)/g)) o[m[1]] = m[2].trim(); return o; };
const OSCURO = vars(':root'), CLARO = vars(':root[data-theme=light]');
const MAPA = [14, 16, 19];                                            // --bg: lo más oscuro que puede quedar bajo el panel
const rgba = s => { const m = /rgba\(([\d.]+),([\d.]+),([\d.]+),([\d.]+)\)/.exec(s.replace(/\s/g, '')); return { c: [+m[1], +m[2], +m[3]], a: +m[4] }; };
const panel = v => { const p = rgba(v.panel); return mezcla(p.c, p.a, MAPA); };
const AA = 4.5;

test('D-04 oscuro: «Casi plano»/«Más de 15°» (--dim-t) y el marcador de posición (--ph) llegan a AA', () => {
  assert.ok(razon(hex(OSCURO['dim-t']), panel(OSCURO)) >= AA, 'dim-t');
  assert.ok(razon(hex(OSCURO.ph), hex(OSCURO.field)) >= AA, 'ph');
  assert.equal(OSCURO['dim-t'], '#8a94a1'); assert.equal(OSCURO.ph, '#9aa3af');
});
test('D-04 claro: --dim-t, marcador de posición, subtítulo de Google Earth y enlaces llegan a AA', () => {
  assert.ok(razon(hex(CLARO['dim-t']), panel(CLARO)) >= AA, 'dim-t');
  assert.ok(razon(hex(CLARO.ph), hex(CLARO.field)) >= AA, 'ph');
  assert.ok(razon(hex(CLARO['acc-ink']), hex(CLARO.acc)) >= AA, 'subtítulo sin opacidad (blanco sobre --acc)');
  assert.match(css, /:root\[data-theme=light\] \.kml small\{opacity:1\}/);
  const m = /:root\[data-theme=light\] \.kmlapp a\{color:(#[0-9a-f]{6})\}/i.exec(css); assert.ok(m);
  assert.ok(razon(hex(m[1]), panel(CLARO)) >= AA, 'enlaces Android/iPhone');
});
test('D-04: el aviso gris de los popups (.estm) llega a AA sobre blanco', () => {
  const m = /\.pp \.estm\{color:(#[0-9a-f]{3,6});/i.exec(css); assert.ok(m);
  assert.ok(razon(hex(m[1]), [255, 255, 255]) >= AA);
});
test('D-04: las razones son las del informe (6,0 / 6,5 / 5,2 / 4,7 / 4,8 / 7,0)', () => {
  const r = (a, b) => +razon(hex(a), b).toFixed(1);
  assert.equal(r('#8a94a1', hex('#121418')), 6.0); assert.equal(r('#9aa3af', hex('#1b1f25')), 6.5);
  assert.equal(r('#5f6673', hex('#f4f3f0')), 5.2); assert.equal(r('#ffffff', hex('#c44e00')), 4.7);
  assert.equal(r('#b84700', hex('#f4f3f0')), 4.8); assert.equal(r('#595959', [255, 255, 255]), 7.0);
});
test('D-04: las reglas usan las variables nuevas y el resto de colores no cambió', () => {
  assert.match(css, /\.rampe\{[^}]*color:var\(--dim-t\)\}/);
  assert.match(css, /#panel input::placeholder,#panel textarea::placeholder\{color:var\(--ph\);opacity:1\}/);
  // colores que no deben moverse (--dim sigue en el asa de la hoja; --acc en botones y foco)
  assert.equal(OSCURO.dim, '#707a86'); assert.equal(OSCURO.acc, '#ff6a00'); assert.equal(OSCURO.mut, '#9aa3af'); assert.equal(OSCURO.tx, '#eceff3');
  assert.equal(CLARO.dim, '#6b7280'); assert.equal(CLARO.acc, '#c44e00'); assert.equal(CLARO.mut, '#4b5563'); assert.equal(CLARO.tx, '#15191f');
  assert.match(css, /\.grab::before\{[^}]*background:var\(--dim\)/);
  assert.equal(CLARO.ph, '#757575');                      // en claro el marcador de posición queda como el del navegador
});

/* ---------- D-06: leyenda de pendiente ---------- */
test('D-06: la leyenda y su nota están en «Capas», justo bajo «Pendiente por colores» y fuera de «Ajustes avanzados»', () => {
  const iSlope = html.indexOf('data-l="slope"'), iLeg = html.indexOf('<div class="legend" id="legend">'), iNota = html.indexOf('Pendiente sobre un DEM de 30 m'), iSig = html.indexOf('data-l="hillshade"');
  assert.ok(iSlope > 0 && iLeg > iSlope && iNota > iLeg && iSig > iNota, 'orden');
  const iCapas = html.indexOf('<summary>Capas</summary>'), iRelieve = html.indexOf('<summary>Relieve</summary>');
  assert.ok(iLeg > iCapas && iCapas > iRelieve);
  // el bloque de «Ajustes avanzados» no contiene la leyenda
  const a0 = html.indexOf('<details class="adv">'), a1 = html.indexOf('</details>', a0);
  assert.ok(!html.slice(a0, a1).includes('id="legend"'));
});
test('D-06: «Ajustes avanzados» conserva solo exageración, opacidad y suavizado', () => {
  const a0 = html.indexOf('<details class="adv">'), a1 = html.indexOf('</details>', a0), bloque = html.slice(a0, a1);
  assert.deepEqual([...bloque.matchAll(/<input id="(\w+)"/g)].map(m => m[1]), ['exag', 'slop', 'smo']);
  assert.ok(!/legend|ramp/.test(bloque));
});
test('D-06: «Relieve» ya no lleva la leyenda y el relleno de la leyenda sigue usando #legend', () => {
  const iRel = html.indexOf('<summary>Relieve</summary>'), iCap = html.indexOf('<summary>Capas</summary>');
  assert.ok(!html.slice(iRel, iCap).includes('id="legend"'));
  assert.match(html, /\$\('legend'\)\.innerHTML = `<div class="ramp">/);
  assert.match(css, /\.legend\{margin:16px 0 8px\}/);        // el aspecto de la leyenda no cambió
});
