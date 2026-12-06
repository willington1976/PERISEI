import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../confirmar.html', import.meta.url), 'utf8');
const src = html.split('/*ENLACE-START*/')[1].split('/*ENLACE-END*/')[0];
const leerEnlace = new Function(src + '; return leerEnlace;')();
const D = 'studio-x.firebaseapp.com';
const enl = (q, host = D, proto = 'https') => `${proto}://${host}/__/auth/action?${q}`;

test('lee mode y oobCode del enlace de nuestro authDomain', () => {
  assert.deepEqual(leerEnlace(enl('mode=verifyEmail&oobCode=abc&apiKey=k'), D), { mode: 'verifyEmail', code: 'abc' });
  assert.deepEqual(leerEnlace(enl('mode=resetPassword&oobCode=xyz'), D), { mode: 'resetPassword', code: 'xyz' });
});
test('rechaza otro host, http, subdominios, sin código, otro modo y basura', () => {
  for (const k of [enl('mode=verifyEmail&oobCode=a', 'evil.com'), enl('mode=verifyEmail&oobCode=a', D, 'http'), enl('mode=verifyEmail&oobCode=a', 'x.' + D),
    enl('mode=verifyEmail&oobCode=a', D + '.evil.com'), enl('mode=verifyEmail'), enl('mode=recoverEmail&oobCode=a'), 'nada', '', null])
    assert.equal(leerEnlace(k, D), null, String(k));
  assert.equal(leerEnlace(enl('mode=verifyEmail&oobCode=a'), ''), null);
});
test('la página aplica la acción con el SDK y ya no redirige al enlace de Firebase', () => {
  assert.match(html, /applyActionCode/); assert.match(html, /confirmPasswordReset/); assert.match(html, /verifyPasswordResetCode/);
  assert.doesNotMatch(html, /location\.href\s*=\s*url/);
});
test('verificar no aplica el código al cargar: solo dentro del clic del botón', () => {
  const i = html.indexOf('applyActionCode(auth'), j = html.indexOf('v.onclick');
  assert.ok(j > 0 && i > j);
});
