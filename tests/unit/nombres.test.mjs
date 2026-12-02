// D-02 de la auditoría de diseño: nombres de poblados sin colisión. La lógica de colocación (prioridad + solape) es una función pura (chooseNames)
// que se extrae de index.html entre /*NAMES-START*/ y /*NAMES-END*/ y se prueba aquí sin navegador.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const a = html.indexOf('/*NAMES-START*/'), b = html.indexOf('/*NAMES-END*/');
assert.ok(a > 0 && b > a);
const { chooseNames, nameRect, rectsHit, placeRank, NAME_DX, NAME_PAD } = new Function(`${html.slice(a, b)}\nreturn { chooseNames, nameRect, rectsHit, placeRank, NAME_DX, NAME_PAD };`)();

const VIEW = { x0: 0, y0: 0, x1: 1000, y1: 800 };
// nombre de 60 × 12 px con el punto en (x, y); el rótulo ocupa de x + 8 a x + 68
const it = (id, x, y, rank = 40, pop = 0, name = 'N' + id, w = 60, h = 12) => ({ id, x, y, w, h, rank, pop, name });
const ids = s => [...s].sort((p, q) => p - q);

test('geometría: el rótulo va 8 px a la derecha del punto y centrado en vertical', () => {
  assert.equal(NAME_DX, 8);
  assert.deepEqual(nameRect(it(1, 100, 200)), { x0: 108, y0: 194, x1: 168, y1: 206 });
  assert.deepEqual(nameRect(it(1, 100, 200), 2), { x0: 106, y0: 192, x1: 170, y1: 208 });
});
test('lista vacía: no se muestra nada', () => { assert.deepEqual(ids(chooseNames([], [], VIEW)), []); });
test('un solo nombre sin estorbos se muestra', () => { assert.deepEqual(ids(chooseNames([it(1, 300, 300)], [], VIEW)), [1]); });
test('dos nombres que no se tocan se muestran los dos', () => { assert.deepEqual(ids(chooseNames([it(1, 100, 100), it(2, 400, 400)], [], VIEW)), [1, 2]); });
test('solape: gana el más importante aunque llegue segundo en la lista', () => {
  const r = chooseNames([it(1, 300, 300, 35), it(2, 310, 302, 80)], [], VIEW);   // hamlet contra town
  assert.deepEqual(ids(r), [2]);
});
test('importancia por etiqueta OSM: ciudad > pueblo > vereda/barrio > desconocido', () => {
  assert.ok(placeRank('city') > placeRank('town') && placeRank('town') > placeRank('village') && placeRank('village') > placeRank('suburb'));
  assert.ok(placeRank('suburb') > placeRank('neighbourhood') && placeRank('neighbourhood') > placeRank('hamlet') && placeRank('hamlet') > placeRank('locality'));
  assert.equal(placeRank('algo_raro'), 25); assert.equal(placeRank(''), 25); assert.equal(placeRank(undefined), 25);
});
test('misma etiqueta: desempata la población (la mayor gana)', () => {
  assert.deepEqual(ids(chooseNames([it(1, 300, 300, 50, 1000), it(2, 300, 300, 50, 250000)], [], VIEW)), [2]);
});
test('misma etiqueta y población: desempata el nombre y luego el id (siempre el mismo)', () => {
  assert.deepEqual(ids(chooseNames([it(1, 300, 300, 50, 0, 'Zamora'), it(2, 300, 300, 50, 0, 'Álamos')], [], VIEW)), [2]);
  assert.deepEqual(ids(chooseNames([it(5, 300, 300, 50, 0, 'Igual'), it(3, 300, 300, 50, 0, 'Igual')], [], VIEW)), [3]);
});
test('el que pierde un solape no oculta a terceros: C se muestra si solo choca con el que ya perdió', () => {
  // A (importante) tapa a B; B habría tapado a C; sin B, C cabe
  const r = chooseNames([it('A', 300, 300, 80), it('B', 340, 300, 40), it('C', 400, 300, 30)], [], VIEW);
  assert.deepEqual([...r].sort(), ['A', 'C']);
});
test('blockers (rótulo del aeródromo, anillos, panel, pines): ningún nombre se muestra encima', () => {
  const bloqueo = { x0: 290, y0: 290, x1: 330, y1: 310 };
  assert.deepEqual(ids(chooseNames([it(1, 280, 300, 100)], [bloqueo], VIEW)), []);           // la ciudad más importante tampoco pisa un blocker
  assert.deepEqual(ids(chooseNames([it(1, 600, 300, 100)], [bloqueo], VIEW)), [1]);
});
test('un blocker oculta al nombre aunque el otro nombre no choque con él: no deja huecos raros', () => {
  const r = chooseNames([it(1, 100, 100, 80), it(2, 100, 100, 40)], [{ x0: 0, y0: 0, x1: 50, y1: 50 }], VIEW);
  assert.deepEqual(ids(r), [1]);
});
test('bordes de pantalla: un nombre cortado por el borde no se muestra', () => {
  assert.deepEqual(ids(chooseNames([it(1, 960, 300)], [], VIEW)), []);                       // 968 + 60 + 2 > 1000
  assert.deepEqual(ids(chooseNames([it(1, 920, 300)], [], VIEW)), [1]);                      // termina en 990
  assert.deepEqual(ids(chooseNames([it(1, 300, 4)], [], VIEW)), []);                         // y0 = 4 - 6 - 2 < 0
  assert.deepEqual(ids(chooseNames([it(1, 300, 796)], [], VIEW)), []);
});
test('aire entre rótulos: 2 px de margen (rectángulos a menos de 4 px se consideran solapados)', () => {
  assert.deepEqual(ids(chooseNames([it(1, 100, 100, 80), it(2, 100, 112 + 3, 40)], [], VIEW)), [1]);        // 3 px de hueco < 2 × 2
  assert.deepEqual(ids(chooseNames([it(1, 100, 100, 80), it(2, 100, 112 + 5, 40)], [], VIEW)), [1, 2]);
  assert.equal(NAME_PAD, 2);
});
test('rectsHit: rectángulos que solo se tocan en el borde no cuentan como solape', () => {
  assert.equal(rectsHit({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 10, y0: 0, x1: 20, y1: 10 }), false);
  assert.equal(rectsHit({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 9.9, y0: 0, x1: 20, y1: 10 }), true);
});
test('tamaño 0 o ausente: el nombre se ignora (no hay medida)', () => {
  assert.deepEqual(ids(chooseNames([it(1, 300, 300, 50, 0, 'x', 0, 12), it(2, 500, 300, 50, 0, 'y', 60, 0)], [], VIEW)), []);
});
test('determinismo: la misma entrada, en cualquier orden, da el mismo resultado', () => {
  const base = [];
  for (let i = 0; i < 120; i++) base.push(it(i, (i * 137) % 900, (i * 61) % 760 + 20, [100, 80, 60, 50, 45, 40, 35, 30][i % 8], (i * 7919) % 5000, 'Lugar ' + ((i * 31) % 97)));
  const ref = ids(chooseNames(base, [{ x0: 100, y0: 100, x1: 260, y1: 180 }], VIEW));
  assert.ok(ref.length > 5 && ref.length < base.length);
  for (let k = 0; k < 8; k++) {
    const mezcla = [...base].sort(() => Math.sin(k * 12.9898 + base.length) - 0.5 + (k % 2 ? 0.3 : -0.3));
    assert.deepEqual(ids(chooseNames(mezcla, [{ x0: 100, y0: 100, x1: 260, y1: 180 }], VIEW)), ref);
  }
  assert.deepEqual(ids(chooseNames(base, [{ x0: 100, y0: 100, x1: 260, y1: 180 }], VIEW)), ref);        // y repetido
});
test('invariante: nunca quedan dos nombres solapados ni uno sobre un blocker (200 nombres densos)', () => {
  const items = []; for (let i = 0; i < 200; i++) items.push(it(i, (i * 53) % 700 + 100, (i * 29) % 400 + 100, [100, 80, 60, 50, 45, 40, 35, 30][i % 8], i * 13, 'L' + i));
  const bl = [{ x0: 300, y0: 200, x1: 420, y1: 260 }, { x0: 500, y0: 350, x1: 540, y1: 400 }];
  const vis = chooseNames(items, bl, VIEW), R = items.filter(x => vis.has(x.id)).map(x => nameRect(x));
  for (let i = 0; i < R.length; i++) { for (let j = i + 1; j < R.length; j++) assert.ok(!rectsHit(R[i], R[j])); for (const q of bl) assert.ok(!rectsHit(R[i], q)); }
  assert.ok(R.length > 10);
});
test('rendimiento de la función pura: 300 nombres y 250 estorbos en menos de 20 ms', () => {
  const items = []; for (let i = 0; i < 300; i++) items.push(it(i, (i * 53) % 900, (i * 29) % 700 + 20, [100, 80, 60, 50, 45, 40, 35, 30][i % 8], i, 'L' + i));
  const bl = []; for (let i = 0; i < 250; i++) bl.push({ x0: (i * 41) % 960, y0: (i * 67) % 740, x1: (i * 41) % 960 + 28, y1: (i * 67) % 740 + 36 });
  chooseNames(items, bl, VIEW); const t = performance.now(); chooseNames(items, bl, VIEW); assert.ok(performance.now() - t < 20, 'tardó ' + (performance.now() - t));
});

/* ---------- integración (lectura del código) ---------- */
test('se recalcula en moveend, resize, casilla, tema y al cargar el aeródromo; no por fotograma', () => {
  assert.match(html, /map\.on\('moveend', placeRingLabels\);\n  map\.on\('moveend', placeNames\);/);       // después de colocar los anillos
  assert.match(html, /map\.on\('idle', placeNames\);/);                                       // al llegar el relieve (DEM) los pines se mueven: se recalcula en reposo
  assert.match(html, /map\.on\('resize', placeNames\);/);
  assert.match(html, /if \(k === 'lugares'\) \{[^}]*placeNames\(\); return; \}/);
  assert.match(html, /perisei:tema', t\); \} catch \{ \/\* sin almacenamiento \*\/ \} placeNames\(\);/);
  assert.match(html, /rebuildGeometry\(\); if \(loc\) renderLoc\(\);\n    placeNames\(\);/);
  assert.ok(!/map\.on\('(render|move|zoom)'[^)]*placeNames/.test(html));
});
test('los nombres se ocultan con visibility (display lo sigue manejando la casilla) y el aspecto de .lbl no cambió', () => {
  assert.match(html, /el\.style\.visibility = ver\.has\(i\) \? '' : 'hidden'/);
  assert.match(html, /\.lbl\{color:#fff;font-size:11px;text-shadow:0 0 3px #000,0 0 3px #000;white-space:nowrap;pointer-events:none\}/);
  assert.match(html, /if \(!ck \|\| !ck\.checked\) return;/);              // casilla apagada: no se calcula nada
});
test('los pines y sus capas no se tocan: los nombres solo los leen (cajas estimadas, sin queryRenderedFeatures)', () => {
  const f = html.slice(html.indexOf('function placeNames()'), html.indexOf('/* Rótulos de distancia: en cada anillo,'));
  assert.ok(!/queryRenderedFeatures|setLayoutProperty|setData|addLayer/.test(f));
  assert.match(f, /imagen de 56 × 72 px a pixelRatio 2 = 28 × 36 px/);
});
