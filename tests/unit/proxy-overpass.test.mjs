// H-12: api/overpass.js exige sesión verificada @aerocivil.gov.co, consulta JSON acotada y solo habla con la lista fija de servidores.
// Con mocks de firebase-admin y de fetch: no toca Firebase ni Overpass reales. La verificación real del token (firma) queda del lado de firebase-admin.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'demo', client_email: 'x@demo.iam', private_key: 'k' });
const { crear, UPSTREAMS } = require('../../api/overpass.js');

const TOKENS = {
  ok: { email: 'Bombero@aerocivil.gov.co', email_verified: true },
  sinVerificar: { email: 'a@aerocivil.gov.co', email_verified: false },
  otroDominio: { email: 'a@gmail.com', email_verified: true },
  parecido: { email: 'a@aerocivil.gov.co.evil.com', email_verified: true },
  subdominio: { email: 'a@x.aerocivil.gov.co', email_verified: true },
  sinCorreo: { email_verified: true }
};
const fakeAdmin = () => ({
  apps: [{}], initializeApp() {}, credential: { cert: x => x },
  auth: () => ({ verifyIdToken: async t => { if (!TOKENS[t]) throw new Error('inválido'); return TOKENS[t]; } })
});
const Q = '[out:json][timeout:35];nwr["icao"="SKYP"];out center 1;';
function ejecutar({ token, body = { data: Q }, method = 'POST', fetchFn, noAuthHeader } = {}) {
  const llamadas = [], h = crear({ admin: fakeAdmin, fetchFn: fetchFn || (async (u, o) => { llamadas.push({ u, o }); return { ok: true, text: async () => '{"elements":[{}]}' }; }) });
  const req = { method, headers: token && !noAuthHeader ? { authorization: 'Bearer ' + token } : {}, body };
  const res = { code: null, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; }, send(b) { this.body = b; } };
  return h(req, res).then(() => ({ res, llamadas }));
}

test('sin token: 401 y no se consulta ningún servidor', async () => { const { res, llamadas } = await ejecutar({}); assert.equal(res.code, 401); assert.equal(llamadas.length, 0); });
test('token inválido: 401 y no se consulta ningún servidor', async () => { const { res, llamadas } = await ejecutar({ token: 'basura' }); assert.equal(res.code, 401); assert.equal(llamadas.length, 0); });
test('cabecera sin «Bearer»: 401', async () => {
  const h = crear({ admin: fakeAdmin, fetchFn: async () => { throw new Error('no debe llamarse'); } }), res = { status(c) { this.code = c; return this; }, json() {} };
  await h({ method: 'POST', headers: { authorization: 'ok' }, body: { data: Q } }, res); assert.equal(res.code, 401);
});
for (const t of ['otroDominio', 'parecido', 'subdominio', 'sinVerificar', 'sinCorreo']) test(`cuenta no autorizada (${t}): 403 y no se consulta`, async () => {
  const { res, llamadas } = await ejecutar({ token: t }); assert.equal(res.code, 403); assert.equal(llamadas.length, 0);
});
test('consulta demasiado grande: 413', async () => {
  const { res, llamadas } = await ejecutar({ token: 'ok', body: { data: Q + ' '.repeat(8001) } }); assert.equal(res.code, 413); assert.equal(llamadas.length, 0);
});
for (const [nombre, q] of [['XML', '[out:xml];node(1);out;'], ['sin cabecera', 'node(1);out;'], ['timeout excesivo', '[out:json][timeout:900];node(1);out;'], ['vacía', '']]) test(`consulta no válida (${nombre}): 400`, async () => {
  const { res, llamadas } = await ejecutar({ token: 'ok', body: { data: q } }); assert.equal(res.code, 400); assert.equal(llamadas.length, 0);
});
test('método distinto de POST: 405', async () => { const { res } = await ejecutar({ token: 'ok', method: 'GET' }); assert.equal(res.code, 405); });
test('servidor fuera de lista: el cliente no elige destino (url/server/host del cuerpo se ignoran)', async () => {
  const { res, llamadas } = await ejecutar({ token: 'ok', body: { data: Q, url: 'https://evil.example/x', server: 'evil.example', host: 'evil.example' } });
  assert.equal(res.code, 200); assert.ok(llamadas.length >= 1);
  for (const l of llamadas) assert.ok(UPSTREAMS.includes(l.u), l.u);
  assert.ok(!JSON.stringify(llamadas).includes('evil'));
});
test('la lista fija son solo los tres espejos Overpass y todo es https', () => {
  assert.deepEqual(UPSTREAMS.map(u => new URL(u).hostname), ['overpass.osm.lat', 'overpass-api.de', 'overpass.private.coffee']);
  assert.ok(UPSTREAMS.every(u => u.startsWith('https://') && u.endsWith('/api/interpreter')));
});
test('caso válido (cuerpo objeto): 200, JSON tal cual, User-Agent y consulta reenviada', async () => {
  const { res, llamadas } = await ejecutar({ token: 'ok' });
  assert.equal(res.code, 200); assert.equal(res.body, '{"elements":[{}]}'); assert.match(res.headers['Content-Type'], /json/);
  assert.equal(llamadas.length, 1); assert.equal(llamadas[0].u, UPSTREAMS[0]);
  assert.match(llamadas[0].o.headers['User-Agent'], /^PERISEI\//); assert.equal(llamadas[0].o.body, 'data=' + encodeURIComponent(Q));
});
test('caso válido (cuerpo form-urlencoded como lo manda la app)', async () => {
  const { res } = await ejecutar({ token: 'ok', body: 'data=' + encodeURIComponent(Q) }); assert.equal(res.code, 200);
});
test('un espejo caído pasa al siguiente; todos caídos: 502 con detalle', async () => {
  let n = 0;
  let r = await ejecutar({ token: 'ok', fetchFn: async () => (++n === 1 ? { ok: false, status: 406, text: async () => '' } : { ok: true, text: async () => '{"elements":[1]}' }) });
  assert.equal(r.res.code, 200); assert.equal(n, 2);
  r = await ejecutar({ token: 'ok', fetchFn: async () => ({ ok: false, status: 503, text: async () => '' }) });
  assert.equal(r.res.code, 502); assert.equal(r.res.body.detail.length, 3);
});
test('sin FIREBASE_SERVICE_ACCOUNT: 500 (no queda abierto)', async () => {
  const v = process.env.FIREBASE_SERVICE_ACCOUNT; delete process.env.FIREBASE_SERVICE_ACCOUNT;
  try { const { res, llamadas } = await ejecutar({ token: 'ok' }); assert.equal(res.code, 500); assert.equal(llamadas.length, 0); } finally { process.env.FIREBASE_SERVICE_ACCOUNT = v; }
});
