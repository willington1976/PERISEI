// api/correo.js con mocks de firebase-admin y de fetch (Resend): no toca Firebase ni Resend reales.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
Object.assign(process.env, { RESEND_API_KEY: 'k', RESEND_FROM: 'PERISEI <a@x.co>', FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: 'demo', client_email: 'x@demo.iam', private_key: 'k' }) });
const { crear } = require('../../api/correo.js');

const TOKENS = { nuevo: { email: 'Nuevo@aerocivil.gov.co', email_verified: false }, ya: { email: 'ya@aerocivil.gov.co', email_verified: true }, otro: { email: 'x@gmail.com', email_verified: false } };
function montar({ piso, existentes = ['existe@aerocivil.gov.co'], resendOk = true, retrasoEnlace = 0, retrasoResend = 0, erroresAdmin = {} } = {}) {
  const enviados = [], enlaces = [];
  const esperar = ms => new Promise(r => setTimeout(r, ms));
  const admin = () => ({
    apps: [{}], initializeApp() {}, credential: { cert: x => x },
    auth: () => ({
      verifyIdToken: async t => { if (!TOKENS[t]) throw new Error('inválido'); return TOKENS[t]; },
      generateEmailVerificationLink: async m => { await esperar(retrasoEnlace); enlaces.push(['v', m]); return 'https://p.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=abc'; },
      generatePasswordResetLink: async m => {
        await esperar(retrasoEnlace);
        if (erroresAdmin.reset) { const e = new Error('x'); e.code = erroresAdmin.reset; throw e; }
        if (!existentes.includes(m)) { const e = new Error('no existe'); e.code = 'auth/user-not-found'; throw e; }
        enlaces.push(['r', m]); return 'https://p.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=xyz';
      }
    })
  });
  const fetchFn = async (u, o) => { await esperar(retrasoResend); enviados.push({ u, o, cuerpo: JSON.parse(o.body) }); return { ok: resendOk, status: resendOk ? 200 : 500, text: async () => 'err' }; };
  return { enviados, enlaces, h: crear({ admin, fetchFn, ahora: () => new Date('2026-12-03T15:00:00Z'), ...(piso === undefined ? {} : { piso }) }) };
}
async function llamar(h, { body, token, ip = '1.1.1.1' }) {
  const req = { method: 'POST', headers: { 'x-forwarded-for': ip, ...(token ? { authorization: 'Bearer ' + token } : {}) }, body };
  const res = { code: null, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; } };
  const t0 = Date.now(); await h(req, res); res.ms = Date.now() - t0; return res;
}

test('F2: el correo de verificación dice cuándo se creó la cuenta y advierte que no se pulse el botón si no fue la persona', async () => {
  const { h, enviados } = montar();
  const r = await llamar(h, { body: { tipo: 'verificar' }, token: 'nuevo' });
  assert.equal(r.code, 200); assert.equal(enviados.length, 1);
  const { html, text } = enviados[0].cuerpo;
  for (const t of [text, html]) {
    assert.match(t, /3 de diciembre de 2026/); assert.match(t, /10:00/); assert.match(t, /hora de Colombia/);   // 15:00 UTC = 10:00 en Bogotá
    assert.match(t, /NO creó esta cuenta, no pulse el botón/);
  }
  assert.match(text, /confirmar\.html\?t=v&k=/);                       // sigue yendo por la página de PERISEI, no por el enlace de Firebase directo
});
test('F2: verificación solo para sesión válida del dominio; ya verificada no reenvía', async () => {
  const { h, enviados } = montar();
  assert.equal((await llamar(h, { body: { tipo: 'verificar' } })).code, 401);
  assert.equal((await llamar(h, { body: { tipo: 'verificar' }, token: 'basura' })).code, 502);
  assert.equal((await llamar(h, { body: { tipo: 'verificar' }, token: 'otro' })).code, 403);
  const r = await llamar(h, { body: { tipo: 'verificar' }, token: 'ya' }); assert.equal(r.code, 200); assert.equal(r.body.ya, true);
  assert.equal(enviados.length, 0);
});

/* ---- F1: recuperar contraseña no revela si el correo tiene cuenta ---- */
const PISO = 150;
const rec = (h, email, ip) => llamar(h, { body: { tipo: 'recuperar', email }, ip });
test('F1: cuenta existente y no existente reciben el mismo código y el mismo cuerpo; solo la existente recibe correo', async () => {
  const { h, enviados } = montar({ piso: PISO });
  const a = await rec(h, 'existe@aerocivil.gov.co', '2.0.0.1'), b = await rec(h, 'noexiste@aerocivil.gov.co', '2.0.0.2');
  assert.equal(a.code, 200); assert.equal(b.code, 200); assert.deepEqual(a.body, b.body); assert.deepEqual(a.body, { ok: true });
  assert.equal(enviados.length, 1); assert.deepEqual(enviados[0].cuerpo.to, ['existe@aerocivil.gov.co']);
});
test('F1: el código "auth/email-not-found" y cualquier fallo de Admin o de Resend también dan la respuesta genérica (antes: 502 solo en un caso)', async () => {
  for (const o of [{ erroresAdmin: { reset: 'auth/email-not-found' } }, { erroresAdmin: { reset: 'auth/internal-error' } }, { resendOk: false }]) {
    const { h } = montar({ ...o, piso: 0 });
    const r = await rec(h, 'existe@aerocivil.gov.co', '3.0.0.1'); assert.equal(r.code, 200); assert.deepEqual(r.body, { ok: true });
  }
});
test('F1: el límite por correo o IP también responde igual (200 {ok:true}) y no envía', async () => {
  const { h, enviados } = montar({ piso: 0 });
  await rec(h, 'existe@aerocivil.gov.co', '4.0.0.1');
  const r = await rec(h, 'existe@aerocivil.gov.co', '4.0.0.2'); assert.equal(r.code, 200); assert.deepEqual(r.body, { ok: true }); assert.equal(enviados.length, 1);
});
test('F1: tiempo de respuesta: con el piso, existente y no existente tardan lo mismo (la diferencia natural queda tapada)', async () => {
  const { h } = montar({ piso: PISO, retrasoEnlace: 20, retrasoResend: 30 });          // existente: ~50 ms de trabajo; no existente: ~20 ms
  const a = await rec(h, 'existe@aerocivil.gov.co', '5.0.0.1'), b = await rec(h, 'noexiste@aerocivil.gov.co', '5.0.0.2'), c = await rec(h, 'existe@aerocivil.gov.co', '5.0.0.3');   // c: limitado, sin trabajo
  for (const r of [a, b, c]) assert.ok(r.ms >= PISO - 5, `tardó ${r.ms} ms`);
  assert.ok(Math.abs(a.ms - b.ms) < 60 && Math.abs(a.ms - c.ms) < 60, `${a.ms} / ${b.ms} / ${c.ms}`);
});
test('F1: lo que no depende de la cuenta no cambia: dominio ajeno = 400; el correo no se escribe en el registro de errores', async () => {
  const { h } = montar({ piso: 0 });
  assert.equal((await rec(h, 'x@gmail.com', '6.0.0.1')).code, 400);
  const log = []; const orig = console.error; console.error = (...a) => log.push(a.join(' '));
  try { const m = montar({ piso: 0, erroresAdmin: { reset: 'auth/internal-error' } }); await rec(m.h, 'existe@aerocivil.gov.co', '6.0.0.2'); } finally { console.error = orig; }
  assert.ok(log.length >= 1 && !log.join(' ').includes('existe@'));
});

/* ---- F3: el límite por IP ya no deja anotado el correo de la víctima ---- */
test('F3: una petición frenada por IP no anota el correo: la recuperación real de la víctima no se descarta', async () => {
  const { h, enviados } = montar({ piso: 0, existentes: ['otro@aerocivil.gov.co', 'victima@aerocivil.gov.co'] });
  await rec(h, 'otro@aerocivil.gov.co', '7.0.0.1');                       // pasa y anota esa IP
  await rec(h, 'victima@aerocivil.gov.co', '7.0.0.1');                    // misma IP en < 5 s: frenada
  assert.equal(enviados.length, 1);
  await rec(h, 'victima@aerocivil.gov.co', '7.0.0.2');                    // la víctima, desde su IP: debe enviarse
  assert.equal(enviados.length, 2); assert.deepEqual(enviados[1].cuerpo.to, ['victima@aerocivil.gov.co']);
});
test('F3: los límites siguen vigentes (mismo correo en < 60 s, misma IP en < 5 s) y siempre con respuesta genérica', async () => {
  const { h, enviados } = montar({ piso: 0 });
  await rec(h, 'existe@aerocivil.gov.co', '8.0.0.1');
  for (const [m, ip] of [['existe@aerocivil.gov.co', '8.0.0.2'], ['existe@aerocivil.gov.co', '8.0.0.1']]) { const r = await rec(h, m, ip); assert.equal(r.code, 200); assert.deepEqual(r.body, { ok: true }); }
  assert.equal(enviados.length, 1);
});
