// api/correo.js con mocks de firebase-admin y de fetch (Resend): no toca Firebase ni Resend reales.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
Object.assign(process.env, { RESEND_API_KEY: 'k', RESEND_FROM: 'PERISEI <a@x.co>', FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: 'demo', client_email: 'x@demo.iam', private_key: 'k' }) });
const { crear } = require('../../api/correo.js');

const TOKENS = { nuevo: { email: 'Nuevo@aerocivil.gov.co', email_verified: false }, ya: { email: 'ya@aerocivil.gov.co', email_verified: true }, otro: { email: 'x@gmail.com', email_verified: false } };
function montar({ existentes = ['existe@aerocivil.gov.co'], resendOk = true, retrasoEnlace = 0, retrasoResend = 0, erroresAdmin = {} } = {}) {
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
  return { enviados, enlaces, h: crear({ admin, fetchFn, ahora: () => new Date('2026-12-03T15:00:00Z') }) };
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
