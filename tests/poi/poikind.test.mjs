// Pruebas de poiKind() tal como está en index.html. Ejecutar desde la raíz: node --test tests/poi/poikind.test.mjs
// pines-reales.json: elementos de OpenStreetMap (© colaboradores, ODbL) que tenían pin antes del cambio en
// SKYP, SKPP, SKMD, SKBO y SKCL (overpass.osm.lat, 10 km, 2026-12-01). "antes" = tipo que asignaba la lógica anterior.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ini = html.indexOf('const FC = f =>'), fin = html.indexOf('/* ---------- Estado y mapa', ini);
assert.ok(ini >= 0 && fin > ini, 'no se encontró el bloque de clasificación en index.html');
const { poiKind } = new Function(html.slice(ini, fin) + 'return { poiKind };')();
const reales = JSON.parse(readFileSync(new URL('./pines-reales.json', import.meta.url), 'utf8'));
const real = id => { const x = reales.find(r => r.id === id); assert.ok(x, 'falta en los datos: ' + id); return x; };

const QUITADOS = {
  'node/5879371086': 'Tanque batallón (bebedero)',
  'node/8192387481': 'Estación Encicla Batallón (bicicletas)',
  'relation/3902923': 'Batallón Girardot (barrio)',
  'way/787667195': 'Iglesia Ejercito de Salvación',
  'way/655277757': 'Monumento a los Caidos de la Armada Nacional',
  'way/1052838346': 'Museo Fuerza Aérea',
  'node/1321008852': 'Escuela Internacional de la Defensa Civil Funza',
  'node/6876702735': 'EDS Terpel - Cruz Roja (carga eléctrica)',
  'relation/18551087': 'Bomberos Bogotá (estación de buses)',
  'way/237704808': 'Canchas Batallon Palace'
};
for (const [id, nombre] of Object.entries(QUITADOS)) test(`real, ya no es pin: ${nombre}`, () => assert.equal(poiKind(real(id).tags), null));

const CONSERVADOS = [   // clasificados por el nombre, sin la etiqueta "canónica": siguen igual
  ['node/1648672991', 'cruzroja'], ['way/614277508', 'cruzroja'], ['node/5407389324', 'defensacivil'], ['way/152158621', 'ejercito'],
  ['way/1463162534', 'ejercito'], ['way/218549756', 'ejercito'], ['way/486250195', 'cruzroja'], ['node/5357504694', 'defensacivil'],
  ['way/95173526', 'defensacivil'], ['way/550493557', 'ejercito'], ['way/572103884', 'defensacivil'], ['way/254496040', 'ejercito'],
  ['node/774137184', 'ejercito'], ['way/24249757', 'policia'], ['way/1052538127', 'cruzroja'], ['node/9725622474', 'cruzroja'], ['node/9598712466', 'cruzroja']
];
for (const [id, k] of CONSERVADOS) test(`real, se conserva como ${k}: ${real(id).tags.name}`, () => assert.equal(poiKind(real(id).tags), k));

const CON_ETIQUETA = [  // nombre sospechoso pero etiqueta de emergencia propia: la etiqueta manda
  ['node/5407455238', 'policia'], ['node/2464316758', 'policia'], ['way/368373723', 'policia'], ['way/995060329', 'policia'],
  ['way/608488610', 'policia'], ['node/577152935', 'hospital'], ['node/9904785317', 'clinica']
];
for (const [id, k] of CON_ETIQUETA) test(`real, etiqueta propia manda (${k}): ${real(id).tags.name}`, () => assert.equal(poiKind(real(id).tags), k));

const propia = t => /^(fire_station|police|hospital|clinic)$/.test(t.amenity || '') || /^(hospital|clinic)$/.test(t.healthcare || '') || !!t.military || t.landuse === 'military';
test('ningún pin con etiqueta propia de emergencia se pierde ni cambia de tipo', () => {
  const con = reales.filter(r => propia(r.tags)), mal = con.filter(r => poiKind(r.tags) !== r.antes);
  assert.ok(con.length > 500, `solo ${con.length} elementos con etiqueta propia`);
  assert.deepEqual(mal.map(r => `${r.c} ${r.tags.name} ${r.antes} -> ${poiKind(r.tags)}`), []);
});
test('sobre los datos reales, lo único que cambia es la lista de quitados', () => {
  const cambian = reales.filter(r => poiKind(r.tags) !== r.antes);
  assert.deepEqual([...new Set(cambian.map(r => r.id))].sort(), Object.keys(QUITADOS).sort());
});

/* Casos construidos (no son datos reales): bordes de la regla */
test('respaldo por nombre en elementos sin etiqueta de uso', () => {
  assert.equal(poiKind({ name: 'Batallón de Ingenieros' }), 'ejercito');
  assert.equal(poiKind({ name: 'Cuerpo de Bomberos Voluntarios' }), 'bomberos');
  assert.equal(poiKind({ name: 'Estación de Policía Plaza de Mercado' }), 'policia');
  assert.equal(poiKind({ name: 'Defensa Civil', office: 'ngo' }), 'defensacivil');
});
test('nombre que empieza como otro uso: sin pin si no hay etiqueta de emergencia', () => {
  for (const name of ['Iglesia Ejército de Salvación', 'Parroquia Policía Nacional', 'Templo Brigada de Fe', 'Capilla del Batallón', 'Museo de Bomberos', 'Parque Bomberos', 'Parqueadero Policía',
    'Plaza de la Policía', 'Colegio Fuerza Aérea', 'Escuela Brigada', 'Institución Educativa Ejército Nacional']) assert.equal(poiKind({ name }), null, name);
});
test('la etiqueta de otro uso bloquea el nombre', () => {
  for (const extra of [{ amenity: 'place_of_worship' }, { tourism: 'museum' }, { amenity: 'parking' }, { leisure: 'park' }, { amenity: 'school' }, { amenity: 'college' }, { shop: 'bakery' }])
    assert.equal(poiKind({ name: 'Brigada Bomberos Policía', ...extra }), null, JSON.stringify(extra));
});
test('la etiqueta de emergencia gana a la de otro uso y al nombre', () => {
  assert.equal(poiKind({ amenity: 'police', name: 'Parque de la Policía', tourism: 'attraction' }), 'policia');
  assert.equal(poiKind({ amenity: 'fire_station', name: 'Museo y estación' }), 'bomberos');
  assert.equal(poiKind({ landuse: 'military', name: 'Escuela Militar del Ejército' }), 'ejercito');
});
test('reglas de salud sin cambios', () => {
  assert.equal(poiKind({ amenity: 'hospital' }), null);
  assert.equal(poiKind({ amenity: 'clinic', name: 'Clínica Veterinaria' }), null);
  assert.equal(poiKind({ amenity: 'clinic', name: 'Clínica del Parque' }), 'clinica');
  assert.equal(poiKind({ amenity: 'hospital', name: 'Hospital Local' }), 'hospital');
});
