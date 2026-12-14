// «Sitios de servicio por coordenada»: funciones puras del módulo ESTACIÓN (index.html), extraídas sin modificarlo.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const entre = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error(`No está: «${a}» … «${b}»`); return html.slice(i, j); };
const S = new Function(`${entre('/*PURE-START*/', '/*PURE-END*/')}
${entre('/* ---------- Geometría ---------- */', '/* ---------- Elevación y pendiente')}
${entre('const PINS = {', '/* Pines de PUNTOS')}
const EST_TYPES = {};
${entre('for (const [k, d] of Object.entries(PINS)) EST_TYPES[k]', 'const estErr')}
return { PINS, EST_TYPES, estState, estServ, pinsSinDuplicados, revisaCoordSitio, DAY_MS, EST_STALE_D };`)();

const SERV = ['hospital', 'clinica', 'bomberos', 'policia', 'cruzroja', 'defensacivil', 'ejercito'];
const DEG = 1 / 111320;                                    // grados de latitud por metro (aprox.)
const poi = (kind, lat, lon) => ({ type: 'Feature', properties: { kind }, geometry: { type: 'Point', coordinates: [lon, lat] } });

test('los 7 servicios (+ la Estación SEI) usan las mismas claves que PINS y quedan marcados como servicio', () => {
  assert.deepEqual(Object.keys(S.PINS), [...SERV, 'estacionsei']);
  for (const k of [...SERV, 'estacionsei']) { assert.equal(S.estServ(k), true); assert.equal(S.EST_TYPES[k].l, S.PINS[k].name); }
  for (const k of ['cierre', 'puente', 'obstaculo', 'acceso', 'agua', 'otro']) assert.equal(S.estServ(k), false);
  assert.equal(S.estServ('inventado'), false);
});
test('index.html: PT_PINS, formulario y reglas conocen los siete tipos', () => {
  assert.match(html, /Object\.assign\(PT_PINS, PINS\)/);
  assert.match(html, /optgroup label="\$\{g\}"/); assert.match(html, /Servicios de emergencia/); assert.match(html, /Puntos de la estación/);
  const reglas = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  for (const k of SERV) assert.ok(reglas.includes(`'${k}'`), k);
});
test('estState: un servicio nunca caduca, aunque tenga más de 2 años', () => {
  const dosAnios = new Date(Date.now() - 800 * S.DAY_MS);
  for (const k of SERV) assert.equal(S.estState({ tipo: k, verificado: dosAnios, vence: null }), 'ok', k);
  assert.equal(S.estState({ tipo: 'hospital', verificado: new Date(0), vence: new Date(1) }), 'ok');   // ni con una fecha vieja de vencimiento
});
test('estState: las restricciones siguen igual (30 días y vencimiento)', () => {
  const hace = d => new Date(Date.now() - d * S.DAY_MS);
  for (const k of ['cierre', 'puente', 'obstaculo', 'acceso', 'agua', 'otro']) {
    assert.equal(S.estState({ tipo: k, verificado: hace(1), vence: null }), 'ok');
    assert.equal(S.estState({ tipo: k, verificado: hace(29), vence: null }), 'ok');
    assert.equal(S.estState({ tipo: k, verificado: hace(31), vence: null }), 'viejo');
    assert.equal(S.estState({ tipo: k, verificado: hace(1), vence: hace(1) }), 'vencido');
    assert.equal(S.estState({ tipo: k, verificado: hace(1), vence: new Date(Date.now() + S.DAY_MS) }), 'ok');
  }
});
test('pinsSinDuplicados: quita el pin OSM del mismo tipo a menos de 80 m', () => {
  const sv = [{ tipo: 'hospital', lat: 5.3, lon: -72.4 }];
  const pois = [poi('hospital', 5.3 + 40 * DEG, -72.4), poi('hospital', 5.3 + 120 * DEG, -72.4), poi('clinica', 5.3, -72.4), poi('bomberos', 5.3, -72.4)];
  const out = S.pinsSinDuplicados(pois, sv);
  assert.deepEqual(out.map(f => f.properties.kind + '@' + f.geometry.coordinates[1].toFixed(5)), ['hospital@' + (5.3 + 120 * DEG).toFixed(5), 'clinica@5.30000', 'bomberos@5.30000']);
});
test('pinsSinDuplicados: límite en 80 m, sin servicios no filtra, y no toca la lista original', () => {
  const sv = [{ tipo: 'policia', lat: 5.3, lon: -72.4 }];
  assert.equal(S.pinsSinDuplicados([poi('policia', 5.3 + 79 * DEG, -72.4)], sv).length, 0);
  assert.equal(S.pinsSinDuplicados([poi('policia', 5.3 + 81 * DEG, -72.4)], sv).length, 1);
  const pois = [poi('policia', 5.3, -72.4)];
  assert.equal(S.pinsSinDuplicados(pois, []), pois);
  S.pinsSinDuplicados(pois, sv); assert.equal(pois.length, 1);                       // cur.pois conserva todos
});
test('revisaCoordSitio usa parseCoord con el aeródromo como referencia (hemisferio por defecto)', () => {
  const ref = { lat: 5.319144, lon: -72.384228 };
  const r = S.revisaCoordSitio('5.3191, 72.3842W', ref, 10, []);                      // sin signo ni hemisferio en lat: asume N
  assert.ok(Math.abs(r.lat - 5.3191) < 1e-9 && Math.abs(r.lon + 72.3842) < 1e-9); assert.equal(r.error, undefined);
  const sinH = S.revisaCoordSitio('5.3191 72.3842', ref, 10, []);
  assert.ok(sinH.lat > 0 && sinH.lon < 0, 'W por el aeródromo'); assert.ok(sinH.avisos.some(a => /Sin hemisferio/.test(a)));
});
test('revisaCoordSitio: errores en línea (sin lanzar) y avisos que no bloquean', () => {
  const ref = { lat: 5.319144, lon: -72.384228 };
  for (const mal of ['', 'hola', '5.3 -72.3 9', '95, 200', '5.3, 200']) { const r = S.revisaCoordSitio(mal, ref, 10, []); assert.ok(r.error, `«${mal}»`); assert.equal(r.lat, undefined); }
  const fuera = S.revisaCoordSitio('5.5, -72.38', ref, 10, []);                      // ≈ 20 km al norte
  assert.equal(fuera.error, undefined); assert.ok(fuera.avisos.some(a => /fuera del radio cargado \(10 km\)/.test(a)));
  const dentro = S.revisaCoordSitio('5.3195, -72.3842', ref, 10, []); assert.deepEqual(dentro.avisos, []);
  const cerca = S.revisaCoordSitio('5.3195, -72.3842', ref, 10, [{ lat: 5.3195 + 30 * DEG, lon: -72.3842, nombre: 'Puente viejo' }, { lat: 5.3195 + 90 * DEG, lon: -72.3842, nombre: 'Lejos' }]);
  assert.equal(cerca.avisos.length, 1); assert.match(cerca.avisos[0], /a 30 m de otro punto.*Puente viejo/);
});
