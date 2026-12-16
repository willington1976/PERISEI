// «Pin de ubicación y Estación SEI»: lo que se puede comprobar sin navegador (el dibujo se juzga en las capturas de tests/sei/navegador.mjs).
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const reglas = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const entre = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error(a); return html.slice(i, j); };
const S = new Function(`${entre('const PINS = {', '/* Pines de PUNTOS')}
const EST_TYPES = {};
${entre('for (const [k, d] of Object.entries(PINS)) EST_TYPES[k]', 'const estErr')}
return { PINS, LOC_PIN, EST_TYPES, SEI_ID, estServ, estState, DAY_MS };`)();

test('Estación SEI: tipo propio de la familia de servicios, aro naranja de marca y pictograma distinto del de bomberos', () => {
  const d = S.PINS.estacionsei;
  assert.equal(d.ring, '#a6ee2a'); assert.notEqual(d.ring, S.PINS.bomberos.ring); assert.equal(d.g, 'truck'); assert.notEqual(d.g, S.PINS.bomberos.g); assert.ok(!d.sq && !d.drop);
  assert.equal(S.EST_TYPES.estacionsei.l, 'Estación SEI'); assert.equal(S.estServ('estacionsei'), true);
  assert.match(html, /def\.g === 'truck'/);
});
test('Estación SEI: nunca pasa a gris ni vence, aunque tenga años o una fecha vieja', () => {
  assert.equal(S.estState({ tipo: 'estacionsei', verificado: new Date(Date.now() - 2000 * S.DAY_MS), vence: new Date(1) }), 'ok');
});
test('Estación SEI: id fijo, aviso de reemplazo y frase en estInfo solo con editor y sin Estación SEI', () => {
  assert.equal(S.SEI_ID, 'estacion-sei');
  assert.match(html, /ref = et\.value === 'estacionsei' \? F\.doc\(col, SEI_ID\)/);
  assert.match(html, /Ya hay una Estación SEI: publicar la reemplaza\./);
  assert.match(html, /est\.editor \? ' Pulsa «Nuevo punto» para marcar algo en el mapa\.' \+ \(est\.pts\.has\(SEI_ID\) \? '' : ' Falta ubicar la Estación SEI\.'\)/);
  assert.match(html, /<select id="et" aria-label="Tipo de punto"\$\{p && p\.tipo === 'estacionsei' \? ' disabled' : ''\}>/);   // editarla no cambia su tipo
  assert.match(html, /\(k !== 'estacionsei' \|\| !p \|\| p\.tipo === 'estacionsei'\)/);                                          // y ningún otro punto se convierte en ella
});
test('reglas: el tipo estacionsei y el id estacion-sei van juntos', () => {
  assert.match(reglas, /'estacionsei'\]/);
  assert.match(reglas, /\(d\.tipo == 'estacionsei'\) == \(id == 'estacion-sei'\)/);
  assert.match(reglas, /function puntoValido\(id\)/); assert.match(reglas, /esEditor\(oaci\) && puntoValido\(id\)/);
});
test('pin de ubicación: gota (drop), sin sombra, avión; el marcador usa anclaje inferior y no queda la mira vieja', () => {
  assert.deepEqual({ ...S.LOC_PIN }, { drop: 1, flat: 1, ring: '#e5322d', fill: '#ffffff', g: 'plane' });
  assert.match(html, /new maplibregl\.Marker\(\{ element: mel, anchor: 'bottom' \}\)\.setLngLat\(\[loc\.lon, loc\.lat\]\)/);
  assert.doesNotMatch(html, /className: 'loc'/); assert.doesNotMatch(html, /\.loc::before/);
  assert.match(html, /\.locpin\{[^}]*z-index:4/);
  for (const k of Object.keys(S.PINS)) assert.ok(!S.PINS[k].drop && !S.PINS[k].flat, k + ' no cambia de forma');
});
test('pin de ubicación: no usa degradados ni imágenes externas', () => {
  const bloque = entre('function pinCanvas(', 'const pinImage');
  assert.doesNotMatch(bloque, /createLinearGradient|createRadialGradient|new Image|drawImage/);
});
test('quitar el pin: tocarlo, campo vacío + Ubicar y el botón Quitar siguen igual', () => {
  assert.match(html, /if \(!txt\) \{ clearLoc\(\); return; \}/); assert.match(html, /box\.querySelector\('#lq'\)\.onclick = clearLoc/);
  assert.match(html, /id="lq2">Quitar mira<\/button>/);
});
