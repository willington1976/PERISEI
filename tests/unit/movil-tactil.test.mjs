// D-01, D-03 y D-07 de la auditoría de diseño (docs/auditoria-diseno-2026-12-01.md): táctil de 44 px, panel apaisado plegable y hoja opaca.
// El CSS y el JS se leen de index.html sin ejecutarlo: se comprueba el contrato (reglas presentes, solo en las consultas móviles)
// y la lógica pura de la hoja (isMobile / isLand / isCompact / sheetPad) con matchMedia simulado.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));

// bloques @media de primer nivel: { cond, cuerpo, texto }
function medias(src) {
  const out = []; let i = 0;
  while ((i = src.indexOf('@media', i)) >= 0) {
    const a = src.indexOf('{', i); let d = 1, j = a + 1;
    while (d && j < src.length) { if (src[j] === '{') d++; else if (src[j] === '}') d--; j++; }
    out.push({ cond: src.slice(i + 6, a).trim(), cuerpo: src.slice(a + 1, j - 1), texto: src.slice(i, j) }); i = j;
  }
  return out;
}
const M = medias(css);
const TACTIL = M.find(m => /pointer:coarse/.test(m.cond));
const OPACO = M.find(m => /#panel\{background:var\(--panel-s\)\}/.test(m.cuerpo));
const APAISADO = M.find(m => m.cond === '(min-width:701px) and (max-height:500px)' && /#panel\{width:280px;/.test(m.cuerpo));   // (D-18 añade otra consulta con la misma condición, solo para la atribución)
const ATRIB = M.find(m => m.cond === '(max-width:700px)' && /maplibregl-ctrl-bottom-left/.test(m.cuerpo));

test('D-01: bloque táctil con el mismo corte (≤ 700 px) y el celular apaisado solo con puntero táctil', () => {
  assert.ok(TACTIL, 'falta el bloque táctil');
  assert.match(TACTIL.cond, /\(max-width:700px\)/); assert.match(TACTIL.cond, /\(min-width:701px\) and \(max-height:500px\) and \(pointer:coarse\)/);
});
test('D-01: botones, cabeceras plegables, listas, campos, deslizadores y filas de capas llegan a 44 px', () => {
  const c = TACTIL.cuerpo;
  assert.match(c, /#panel button,#panel summary,#panel select,#panel input\[type=text\],#panel input\[type=number\]\{min-height:44px\}/);
  assert.match(c, /#panel label\.ck\{min-height:44px;margin:0\}/);
  assert.match(c, /#panel label\.ck input\[type=checkbox\]\{width:22px;height:22px;flex:none\}/);
  assert.match(c, /#panel input\[type=range\]\{min-height:44px;margin:0\}/);
  assert.match(c, /#panel \.ico\{width:44px;height:44px\}/);
  assert.match(c, /#panel \.kmlapp a\{display:inline-flex;align-items:center;min-height:44px/);
  assert.match(c, /#panel \.grab\{height:44px\}/);
  assert.match(c, /#panel \.admc button\{min-width:44px\}/);
});
test('D-01: las filas de capas siguen siendo <label> con la casilla dentro (toda la fila es clicable)', () => {
  const filas = html.match(/<label class="ck">/g) || [];
  assert.ok(filas.length >= 10);
  assert.equal((html.match(/<label class="ck"><input type="checkbox"/g) || []).length, filas.length);
});
test('D-07: la hoja y el panel apaisado son opacos (var(--panel-s)) solo en las consultas móviles', () => {
  assert.ok(OPACO); assert.match(OPACO.cond, /\(max-width:700px\)/); assert.match(OPACO.cond, /\(min-width:701px\) and \(max-height:500px\)/);
});
test('D-07: la atribución y la escala suben sobre la hoja con --sh, solo en ≤ 700 px', () => {
  assert.ok(ATRIB); assert.equal(ATRIB.cond, '(max-width:700px)'); assert.match(ATRIB.cuerpo, /bottom:var\(--sh,0px\)/);
  assert.match(html, /setProperty\('--sh', isMobile\(\) && !\$\('panel'\)\.classList\.contains\('max'\)/);
});
test('D-03: el panel apaisado es más angosto (280 px < 336 px), se pliega con la asa y no tiene alto fijo', () => {
  assert.ok(APAISADO); const c = APAISADO.cuerpo;
  assert.match(c, /#panel\{width:280px;/); assert.ok(280 < 336);
  assert.match(c, /#panel\.min>\*:not\(\.grab\):not\(\.srch\):not\(#status\)\{display:none\}/);
  assert.match(c, /#panel \.grab\{display:block\}/); assert.match(c, /max-height:calc\(100% - 24px\)/);
});
test('D-03: la asa en apaisado solo alterna plegado / desplegado (min ↔ mid)', () => {
  assert.match(html, /\$\('grab'\)\.onclick = \(\) => sheet\(isLand\(\) \? \(sheetState\(\) === 'min' \? 'mid' : 'min'\) : \{ min: 'mid', mid: 'max', max: 'min' \}\[sheetState\(\)\]\)/);
});

test('escritorio sin cambios: el CSS fuera de las consultas nuevas es idéntico al de main (hash)', () => {
  // Hash del <style> con los cambios de escritorio acordados: D-05 (.dl: columna de rótulos 72 → 100 px) , D-04 (variables --dim-t / --ph y sus reglas de texto) D-10 (clase .sr-only, sin efecto visual) y la animación de espera del acceso (.g-load/.g-rings, solo visible en #gate[data-wait]), D-18 (escala y atribución a la derecha del panel en escritorio) el ojito de la contraseña (.g-eye, solo en el acceso) , el pin de ubicación (.locpin; reemplaza la mira .loc) , la ruta y el alcance (.isolbl, #isoaviso, #rutabox) y «Por coordenada» (#ptrow y el diálogo #coordlg, solo se ven a editores). Si se cambia a propósito el CSS de escritorio, actualice el hash.
  const i = css.indexOf('/* Táctil (D-01)'), j = css.indexOf('.grab{display:none;position:sticky');   // las cuatro consultas nuevas son un bloque contiguo
  assert.ok(i > 0 && j > i);
  const resto = css.slice(0, i) + css.slice(j);
  assert.equal(createHash('sha1').update(resto).digest('hex'), '932e05bed76008ef87462ef7f01c76943ed1fbae');
});

/* ---------- lógica de la hoja (isMobile / isLand / isCompact / sheetPad) con matchMedia simulado ---------- */
const i0 = html.indexOf('const isMobile = '), i1 = html.indexOf('// La atribución y la escala suben');
assert.ok(i0 > 0 && i1 > i0);
function hoja(w, h, { panelH = 300, panelRight = 292, clases = [] } = {}) {
  const mm = q => ({ matches: /max-width:700px/.test(q) && !/min-width/.test(q) ? w <= 700 : /min-width:701px/.test(q) && /max-height:500px/.test(q) ? (w >= 701 && h <= 500) : false });
  const panel = { classList: { _c: new Set(clases), contains(c) { return this._c.has(c); }, toggle(c, on) { on ? this._c.add(c) : this._c.delete(c); } }, getBoundingClientRect: () => ({ height: panelH, right: panelRight }) };
  return new Function('matchMedia', '$', 'map', 'setTimeout', `${html.slice(i0, i1)}\nreturn { isMobile, isLand, isCompact, sheetPad, sheet, sheetState };`)(mm, () => panel, null, () => {});
}
test('celular vertical 390 × 844: isMobile y isCompact; padding inferior = alto de la hoja + 10', () => {
  const H = hoja(390, 844); assert.equal(H.isMobile(), true); assert.equal(H.isLand(), false); assert.equal(H.isCompact(), true);
  assert.deepEqual(H.sheetPad(), { bottom: 310, top: 10, left: 10, right: 10 });
});
test('celular apaisado 844 × 390: isLand e isCompact (no isMobile); padding izquierdo = borde derecho del panel + 10', () => {
  const H = hoja(844, 390); assert.equal(H.isMobile(), false); assert.equal(H.isLand(), true); assert.equal(H.isCompact(), true);
  assert.deepEqual(H.sheetPad(), { top: 10, bottom: 10, left: 302, right: 10 });
});
test('escritorio 1280 × 800 (y 1280 × 501): sin cambios, padding izquierdo 350', () => {
  for (const [w, h] of [[1280, 800], [1280, 501], [701, 900]]) {
    const H = hoja(w, h); assert.equal(H.isMobile(), false); assert.equal(H.isLand(), false); assert.equal(H.isCompact(), false);
    assert.deepEqual(H.sheetPad(), { top: 10, bottom: 10, left: 350, right: 10 });
  }
});
test('ventana apaisada de escritorio baja (1280 × 450) usa el panel angosto plegable', () => {
  assert.equal(hoja(1280, 450).isLand(), true);
});
test('sheet(): min / mid / max alternan las clases como antes', () => {
  const H = hoja(390, 844); H.sheet('min'); assert.equal(H.sheetState(), 'min'); H.sheet('max'); assert.equal(H.sheetState(), 'max'); H.sheet('mid'); assert.equal(H.sheetState(), 'mid');
});
test('el plegado automático, el centrado de «Ubicar» y «Nuevo punto» usan isCompact (celular vertical y apaisado)', () => {
  assert.equal((html.match(/if \(isCompact\(\)\) sheet\('min'\)/g) || []).length, 4);   // Cargar, Nuevo punto, «Crear punto aquí» y «Por coordenada»
  assert.match(html, /crearOff\(\); if \(isCompact\(\)\) sheet\('min'\)/);
  assert.match(html, /if \(isCompact\(\)\) \{ if \(sheetState\(\) !== 'mid'\) sheet\('mid'\)/);
  assert.match(html, /padding: isCompact\(\) \? sheetPad\(\) : 90/);
  assert.equal((html.match(/if \(isMobile\(\)\) sheet\('min'\)/g) || []).length, 0);
});
test('rótulos de anillo: en apaisado no caen bajo el panel y en vertical no caen sobre la atribución', () => {
  assert.match(html, /const x0 = isLand\(\) \? Math\.round\(\$\('panel'\)\.getBoundingClientRect\(\)\.right/);
  assert.match(html, /y1 = Math\.min\(H, sh\) - 28 - atr;/);
});

/* ---------- D-05: rótulos de elevación cortos, una sola línea ---------- */
test('D-05: el panel dice «Terreno (DEM)» y «Aeródromo (AIP)» y la columna de rótulos (100 px) cabe el más largo (≈ 89 px a 12 px)', () => {
  assert.match(html, /<dt>Terreno \(DEM\)<\/dt>/); assert.match(html, /<dt>Aeródromo \(AIP\)<\/dt>/);
  assert.match(css, /\.dl\{display:grid;grid-template-columns:100px 1fr;/);
  assert.ok(100 > 89);
});
test('D-05: «Ubicar» y el popup del mapa usan el mismo rótulo corto y no queda ningún «Elevación del»', () => {
  assert.equal((html.match(/Terreno \(DEM\): /g) || []).length, 6);   // «Ubicar» (3) y popup de clic (3): cargando, con dato y sin datos
  assert.equal((html.match(/Elevación del/g) || []).length, 0);
});
