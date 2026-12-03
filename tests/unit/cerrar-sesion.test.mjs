// F5: al cerrar sesión (o ser expulsada una cuenta no institucional) no quedan en localStorage los puntos de estación ni la estación base.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../auth.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const bloque = src.slice(src.indexOf('/*LIMPIAR-START*/'), src.indexOf('/*LIMPIAR-END*/'));
const limpiarLocal = new Function(`${bloque}\nreturn limpiarLocal;`)();
const almacen = (init = {}) => { const m = new Map(Object.entries(init)); return { get length() { return m.size; }, key: i => [...m.keys()][i], removeItem: k => m.delete(k), getItem: k => m.has(k) ? m.get(k) : null, keys: () => [...m.keys()] }; };

test('F5: borra estacion:* y perisei:base:* y conserva tema, bienvenida y registro pendiente', () => {
  const st = almacen({ 'estacion:SKYP': '{"pts":[1]}', 'estacion:SKMD': '{}', 'perisei:base:u1': 'SKYP', 'perisei:base:u2': 'SKMD', 'perisei:tema': 'light', 'perisei:visto': '1', 'perisei:pend': '{"uid":"u1","estacion":"SKYP"}', 'otra': 'x' });
  limpiarLocal(st);
  assert.deepEqual(st.keys().sort(), ['otra', 'perisei:pend', 'perisei:tema', 'perisei:visto']);
});
test('F5: sin almacenamiento utilizable no lanza', () => { assert.doesNotThrow(() => limpiarLocal({ get length() { throw new Error('bloqueado'); } })); });
test('F5: la limpieza corre al salir y al expulsar una cuenta no institucional, después de cerrar sesión', () => {
  assert.match(src, /const out = async \(\) => \{[^\n]*A\.signOut\(auth\)[^\n]*limpiarLocal\(\);[^\n]*location\.reload\(\)/);
  assert.match(src, /if \(!emailOk\(user\.email\)\) \{ limpiarLocal\(\);/);
});
