// PERISEI · envío de correos de acceso (verificación y recuperación) con Resend.
// Firebase genera el enlace (Admin SDK); el correo sale desde el dominio propio por Resend.
// Variables de entorno (solo en Vercel, nunca en el repo):
//   RESEND_API_KEY, RESEND_FROM (ej. PERISEI <acceso@fisiofire.com>), FIREBASE_SERVICE_ACCOUNT (JSON o JSON en base64)
const admin = require('firebase-admin');

const DOMINIO = 'aerocivil.gov.co';
const SITIO = process.env.PERISEI_URL || 'https://persei-ten.vercel.app';
const visto = new Map();                       // límite simple por correo/IP (por instancia; es una barrera básica)
// El correo no lleva el enlace de Firebase directo: lleva una página de PERISEI con un botón. Así los filtros de seguridad
// que abren los enlaces antes de entregar el mensaje no gastan el enlace de un solo uso.
const envolver = (enlace, t) => `${SITIO}/confirmar.html?t=${t}&k=${encodeURIComponent(enlace)}`;

function iniciar() {
  if (admin.apps.length) return;
  let raw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
  if (!raw.trim().startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
  const sa = JSON.parse(raw);
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
  admin.initializeApp({ credential: admin.credential.cert(sa) });
}

function limite(clave, ms) {
  const t = Date.now(), p = visto.get(clave) || 0;
  if (t - p < ms) return false;
  visto.set(clave, t);
  if (visto.size > 500) for (const [k, v] of visto) if (t - v > 3600000) visto.delete(k);
  return true;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function plantilla({ titulo, texto, boton, enlace, nota }) {
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#eef2f7;font-family:Arial,Helvetica,sans-serif;color:#10233f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:10px;overflow:hidden">
<tr><td style="background:#1b4f9c;padding:18px 24px;color:#ffffff;font-size:20px;font-weight:bold;letter-spacing:1px">PERISEI</td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.5">
<p style="margin:0 0 12px;font-size:18px;font-weight:bold">${esc(titulo)}</p>
<p style="margin:0 0 20px">${esc(texto)}</p>
<p style="margin:0 0 20px"><a href="${esc(enlace)}" style="background:#ff6a00;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;font-weight:bold;display:inline-block">${esc(boton)}</a></p>
<p style="margin:0 0 6px;font-size:13px;color:#51627a">Si el botón no abre, copie este enlace en el navegador:</p>
<p style="margin:0 0 16px;font-size:12px;word-break:break-all;color:#51627a">${esc(enlace)}</p>
<p style="margin:0;font-size:13px;color:#51627a">${esc(nota)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = `${titulo}\n\n${texto}\n\n${enlace}\n\n${nota}`;
  return { html, text };
}

async function enviar(to, asunto, cuerpo) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.RESEND_FROM, to: [to], subject: asunto, html: cuerpo.html, text: cuerpo.text })
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM || !process.env.FIREBASE_SERVICE_ACCOUNT)
    return res.status(500).json({ error: 'Faltan variables de entorno en Vercel' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'ip';
  try {
    iniciar();
    const cont = { url: SITIO };
    if (b.tipo === 'verificar') {
      const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
      if (!m) return res.status(401).json({ error: 'Sin sesión' });
      const tok = await admin.auth().verifyIdToken(m[1]);
      const mail = String(tok.email || '').toLowerCase();
      if (!mail.endsWith('@' + DOMINIO)) return res.status(403).json({ error: 'Dominio no permitido' });
      if (tok.email_verified) return res.status(200).json({ ok: true, ya: true });
      if (!limite('v:' + mail, 45000)) return res.status(429).json({ error: 'Espere antes de reenviar' });
      const enlace = envolver(await admin.auth().generateEmailVerificationLink(mail, cont), 'v');
      await enviar(mail, 'Verifique su correo en PERISEI', plantilla({
        titulo: 'Verifique su correo', texto: 'Para activar su acceso a PERISEI confirme que este correo es suyo.',
        boton: 'Verificar correo', enlace, nota: 'Si usted no creó esta cuenta, ignore este mensaje.' }));
      return res.status(200).json({ ok: true });
    }
    if (b.tipo === 'recuperar') {
      const mail = String(b.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+$/.test(mail) || !mail.endsWith('@' + DOMINIO)) return res.status(400).json({ error: 'Correo no permitido' });
      if (!limite('r:' + mail, 60000) || !limite('i:' + ip, 5000)) return res.status(200).json({ ok: true });   // respuesta genérica
      let enlace;
      try { enlace = envolver(await admin.auth().generatePasswordResetLink(mail, cont), 'r'); }
      catch (e) { if (e.code === 'auth/user-not-found') return res.status(200).json({ ok: true }); throw e; }
      await enviar(mail, 'Restablezca su contraseña de PERISEI', plantilla({
        titulo: 'Restablecer contraseña', texto: 'Recibimos una solicitud para cambiar la contraseña de su cuenta en PERISEI.',
        boton: 'Cambiar contraseña', enlace, nota: 'Si usted no lo solicitó, ignore este mensaje: su contraseña no cambia.' }));
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: 'tipo inválido' });
  } catch (e) {
    console.error('correo:', e && e.message);
    return res.status(502).json({ error: 'No se pudo enviar' });
  }
};
