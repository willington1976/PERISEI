// api/ruta.js con firebase-admin y fetch SIMULADOS: no toca Firebase ni OpenRouteService. La clave es falsa y se busca en toda respuesta y registro.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'demo', client_email: 'x@demo.iam', private_key: 'k' });
const CLAVE = 'CLAVE-FALSA-NO-REAL-0123456789'; process.env.ORS_API_KEY = CLAVE;
const { crear, validar, traducirError, reducirRuta, reducirIso, metros } = require('../../api/ruta.js');

const TOKENS = { ok: { email: 'Bombero@aerocivil.gov.co', email_verified: true }, sinVerificar: { email: 'a@aerocivil.gov.co', email_verified: false },
  otroDominio: { email: 'a@gmail.com', email_verified: true }, parecido: { email: 'a@aerocivil.gov.co.evil.com', email_verified: true }, sinCorreo: { email_verified: true } };
const fakeAdmin = () => ({ apps: [{}], initializeApp() {}, credential: { cert: x => x }, auth: () => ({ verifyIdToken: async t => { if (!TOKENS[t]) throw new Error('inválido'); return TOKENS[t]; } }) });
const SKYP = [-72.384228, 5.319144], DEST = [-72.37, 5.33];
const RUTA_ORS = { features: [{ geometry: { type: 'LineString', coordinates: [[-72.384228, 5.319144, 300], [-72.38, 5.32], [-72.37, 5.33]] }, properties: { summary: { distance: 1830.4, duration: 212.6 } } }], metadata: { query: { secret: 'no' } } };
const ISO_ORS = { features: [900, 300, 600].map((v, k) => ({ type: 'Feature', properties: { value: v, center: [0, 0] }, geometry: { type: 'Polygon', coordinates: [[[-72.4 - k * 0.01, 5.3], [-72.4, 5.32 + k * 0.01], [-72.38, 5.3], [-72.4 - k * 0.01, 5.3]]] } })) };
let n = 0;
function ejecutar({ token = 'ok', body = { tipo: 'ruta', origen: SKYP, destino: DEST }, method = 'POST', respuesta, fetchFn, ip, sinAuth } = {}) {
  const llamadas = [], logs = [];
  const orig = { e: console.error, l: console.log, w: console.warn }; console.error = console.log = console.warn = (...a) => logs.push(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '));
  const h = crear({ admin: fakeAdmin, limites: new Map(), fetchFn: fetchFn || (async (u, o) => { llamadas.push({ u, o }); return respuesta ? respuesta() : { ok: true, status: 200, text: async () => JSON.stringify(RUTA_ORS) }; }) });
  const req = { method, headers: { ...(token && !sinAuth ? { authorization: 'Bearer ' + token } : {}), 'x-forwarded-for': ip || `10.0.0.${++n}` }, body };
  const res = { code: null, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; } };
  return h(req, res).then(() => ({ res, llamadas, logs })).finally(() => { console.error = orig.e; console.log = orig.l; console.warn = orig.w; });
}
const sinClave = ({ res, logs, llamadas }) => { assert.ok(!JSON.stringify(res.body || '').includes(CLAVE) && !JSON.stringify(res.headers).includes(CLAVE), 'la clave no sale en la respuesta'); assert.ok(!logs.join('\n').includes(CLAVE), 'la clave no sale en los registros'); };

test('sin token: 401 y no se llama a ORS', async () => { const r = await ejecutar({ sinAuth: true }); assert.equal(r.res.code, 401); assert.equal(r.llamadas.length, 0); sinClave(r); });
test('token inválido: 401', async () => { const r = await ejecutar({ token: 'basura' }); assert.equal(r.res.code, 401); assert.equal(r.llamadas.length, 0); });
for (const t of ['sinVerificar', 'otroDominio', 'parecido', 'sinCorreo']) test(`cuenta no autorizada (${t}): 403`, async () => { const r = await ejecutar({ token: t }); assert.equal(r.res.code, 403); assert.equal(r.llamadas.length, 0); });
test('solo POST', async () => { const r = await ejecutar({ method: 'GET' }); assert.equal(r.res.code, 405); });
for (const [d, body] of [
  ['origen fuera de Colombia', { tipo: 'ruta', origen: [2.35, 48.85], destino: DEST }], ['destino fuera de Colombia', { tipo: 'ruta', origen: SKYP, destino: [-74, 40.7] }],
  ['lat/lon invertidas', { tipo: 'ruta', origen: [5.319, -72.38], destino: DEST }], ['NaN', { tipo: 'ruta', origen: [NaN, 5], destino: DEST }], ['texto', { tipo: 'ruta', origen: ['-72', '5'], destino: DEST }],
  ['sin destino', { tipo: 'ruta', origen: SKYP }], ['tipo desconocido', { tipo: 'matriz', origen: SKYP }], ['sin tipo', { origen: SKYP }], ['cuerpo vacío', null], ['arreglo', []],
  ['isócronas sin origen', { tipo: 'isocronas' }], ['origen con 3 valores', { tipo: 'isocronas', origen: [-72.38, 5.3, 100] }]]) test(`entrada no válida (${d}): 400 y no se llama a ORS`, async () => {
  const r = await ejecutar({ body }); assert.equal(r.res.code, 400); assert.ok(r.res.body.error); assert.equal(r.llamadas.length, 0); });
test('ruta de más de 150 km en línea recta: 400', async () => {
  const lejos = [-72.384228, 5.319144 + 150.5 / 111.32]; assert.ok(metros(SKYP, lejos) > 150000);
  const r = await ejecutar({ body: { tipo: 'ruta', origen: SKYP, destino: lejos } }); assert.equal(r.res.code, 400); assert.match(r.res.body.error, /150 km/); assert.equal(r.llamadas.length, 0);
  const cerca = [-72.384228, 5.319144 + 149 / 111.32]; assert.ok(metros(SKYP, cerca) < 150000); assert.equal((await ejecutar({ body: { tipo: 'ruta', origen: SKYP, destino: cerca } })).res.code, 200);
});
test('San Andrés y Leticia caben en la caja de Colombia', () => {
  assert.ok(validar({ tipo: 'isocronas', origen: [-81.7, 12.58] }).ok); assert.ok(validar({ tipo: 'isocronas', origen: [-69.94, -4.19] }).ok);
});
test('éxito (ruta): cuerpo hacia ORS armado por el servidor, respuesta mínima sin elevación ni metadatos', async () => {
  const r = await ejecutar({ body: { tipo: 'ruta', origen: SKYP, destino: DEST, profile: 'driving-car', url: 'https://evil', options: { avoid: 1 } } });
  assert.equal(r.res.code, 200); assert.deepEqual(Object.keys(r.res.body).sort(), ['coordenadas', 'distancia_m', 'duracion_s']);
  assert.deepEqual(r.res.body.coordenadas, [[-72.38423, 5.31914], [-72.38, 5.32], [-72.37, 5.33]]); assert.equal(r.res.body.distancia_m, 1830); assert.equal(r.res.body.duracion_s, 213);
  assert.equal(r.llamadas.length, 1); const { u, o } = r.llamadas[0];
  assert.equal(u, 'https://api.heigit.org/openrouteservice/v2/directions/driving-hgv/geojson'); assert.equal(o.method, 'POST');
  assert.deepEqual(JSON.parse(o.body), { coordinates: [SKYP, DEST] });                       // nada más del cliente viaja
  assert.equal(o.headers.Authorization, CLAVE); assert.equal(o.headers['Content-Type'], 'application/json'); assert.match(o.headers['User-Agent'], /PERISEI/);
  assert.ok(o.signal); assert.equal(r.res.headers['Cache-Control'], 'no-store'); sinClave(r);
});
test('éxito (isócronas): 5, 10 y 15 minutos en orden, sin propiedades extra', async () => {
  const r = await ejecutar({ body: { tipo: 'isocronas', origen: SKYP, destino: DEST }, respuesta: () => ({ ok: true, status: 200, text: async () => JSON.stringify(ISO_ORS) }) });
  assert.equal(r.res.code, 200); assert.deepEqual(r.res.body.poligonos.map(p => p.minutos), [5, 10, 15]); assert.equal(r.res.body.poligonos[0].geometria.type, 'Polygon');
  assert.deepEqual(Object.keys(r.res.body.poligonos[0]).sort(), ['geometria', 'minutos']);
  const { u, o } = r.llamadas[0]; assert.equal(u, 'https://api.heigit.org/openrouteservice/v2/isochrones/driving-hgv');
  assert.deepEqual(JSON.parse(o.body), { locations: [SKYP], range: [300, 600, 900], range_type: 'time' }); sinClave(r);
});
test('ORS 429 (cuota): 429 con el mensaje en español, sin cuerpo ni URL de ORS', async () => {
  const r = await ejecutar({ respuesta: () => ({ ok: false, status: 429, text: async () => JSON.stringify({ error: { code: 4000, message: 'Rate limit exceeded for key ' + CLAVE } }) }) });
  assert.equal(r.res.code, 429); assert.equal(r.res.body.error, 'Se agotó el límite diario de consultas de rutas; intente mañana.'); assert.ok(!/heigit|Rate limit/i.test(JSON.stringify(r.res.body))); sinClave(r);
});
test('ORS sin ruta (código 2010 o 2009, o respuesta vacía): 404 en español', async () => {
  for (const [st, j] of [[404, { error: { code: 2010, message: 'Could not find routable point' } }], [500, { error: { code: 2009, message: 'x' } }]]) {
    const r = await ejecutar({ respuesta: () => ({ ok: false, status: st, text: async () => JSON.stringify(j) }) }); assert.equal(r.res.code, 404); assert.match(r.res.body.error, /No se encontró una ruta/); sinClave(r); }
  const v = await ejecutar({ respuesta: () => ({ ok: true, status: 200, text: async () => JSON.stringify({ features: [] }) }) }); assert.equal(v.res.code, 404);
  const basura = await ejecutar({ respuesta: () => ({ ok: true, status: 200, text: async () => 'no es json' }) }); assert.equal(basura.res.code, 404);
});
test('tiempo agotado, ORS caído y errores desconocidos: mensajes genéricos', async () => {
  const to = await ejecutar({ fetchFn: async () => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; } }); assert.equal(to.res.code, 504); assert.match(to.res.body.error, /tardó demasiado/); sinClave(to);
  const red = await ejecutar({ fetchFn: async () => { throw new Error('ECONNREFUSED api.heigit.org ' + CLAVE); } }); assert.equal(red.res.code, 502); assert.match(red.res.body.error, /no está disponible/); sinClave(red);
  const c503 = await ejecutar({ respuesta: () => ({ ok: false, status: 503, text: async () => 'x' }) }); assert.equal(c503.res.code, 502);
  const c401 = await ejecutar({ respuesta: () => ({ ok: false, status: 401, text: async () => JSON.stringify({ error: 'Access to this API has been disallowed' }) }) });
  assert.equal(c401.res.code, 502); assert.equal(c401.res.body.error, 'No se pudo calcular la ruta.'); sinClave(c401);       // una clave rechazada no se cuenta al cliente
});
test('sin ORS_API_KEY: 500 genérico y sin llamar', async () => {
  const k = process.env.ORS_API_KEY; delete process.env.ORS_API_KEY; try { const r = await ejecutar(); assert.equal(r.res.code, 500); assert.equal(r.llamadas.length, 0); } finally { process.env.ORS_API_KEY = k; }
});
test('límite de uso por usuario e IP: la segunda consulta seguida se frena sin llamar a ORS', async () => {
  const limites = new Map(), llamadas = [], h = crear({ admin: fakeAdmin, limites, fetchFn: async (u, o) => { llamadas.push(u); return { ok: true, status: 200, text: async () => JSON.stringify(RUTA_ORS) }; } });
  const once = ip => { const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; }, setHeader() {} }; return h({ method: 'POST', headers: { authorization: 'Bearer ok', 'x-forwarded-for': ip }, body: { tipo: 'ruta', origen: SKYP, destino: DEST } }, res).then(() => res); };
  assert.equal((await once('1.1.1.1')).code, 200); assert.equal((await once('1.1.1.1')).code, 429);       // misma IP y mismo usuario
  assert.equal((await once('2.2.2.2')).code, 429);                                                         // otra IP, mismo usuario
  assert.equal(llamadas.length, 1);
});
test('funciones puras: traducirError y reducciones', () => {
  assert.equal(traducirError(429).http, 429); assert.equal(traducirError(500, 2010).http, 404); assert.equal(traducirError('tiempo').http, 504);
  assert.equal(traducirError('red').http, 502); assert.equal(traducirError(502).http, 502); assert.equal(traducirError(400).mensaje, 'No se pudo calcular la ruta.');
  assert.equal(reducirRuta({ features: [{ geometry: { type: 'Point', coordinates: [0, 0] }, properties: {} }] }), null); assert.equal(reducirRuta(null), null);
  assert.equal(reducirIso({ features: [{ properties: {}, geometry: {} }] }), null); assert.equal(reducirIso({}), null);
});
test('el archivo no contiene ninguna clave y solo la lee de process.env.ORS_API_KEY', async () => {
  const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('../../api/ruta.js', import.meta.url), 'utf8');
  assert.ok(src.includes('process.env.ORS_API_KEY')); assert.doesNotMatch(src, /5b3ce3597851110001cf|[0-9a-f]{40,}/i);
  assert.doesNotMatch(src, /console\.(log|error|warn)\([^)]*(clave|Authorization|headers)/);
});
