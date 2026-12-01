// Proxy mínimo a Overpass para PERISEI (Vercel Function).
// Los navegadores no pueden fijar User-Agent y overpass-api.de responde 406 a clientes que no se identifican.
// Aquí se añade un User-Agent descriptivo, se prueba cada espejo y se devuelve el JSON tal cual.
// Cerrado (H-12): exige el ID token de Firebase de una cuenta VERIFICADA @aerocivil.gov.co, solo acepta consultas Overpass
// en JSON de tamaño acotado y solo habla con los servidores de UPSTREAMS (el cliente no elige destino).
// Variable de entorno (solo en Vercel): FIREBASE_SERVICE_ACCOUNT (JSON o JSON en base64), la misma que usa api/correo.js.
const UPSTREAMS = [
  'https://overpass.osm.lat/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
const UA = 'PERISEI/1.0 (+https://github.com/willington1976/PERISEI)';
const BUDGET_MS = 55000, PER_TRY_MS = 28000;
const DOMINIO = 'aerocivil.gov.co';
const MAX_QUERY = 8000;                         // las consultas de la app miden menos de 3 000 caracteres
const FORMA = /^\s*\[out:json\](?:\[timeout:(\d{1,3})\])?;/;   // la app solo pide JSON, con timeout de hasta 120 s
const MAX_TIMEOUT = 180;

function iniciar(admin) {
  if (admin.apps.length) return;
  let raw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
  if (!raw.trim().startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
  const sa = JSON.parse(raw);
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\n/g, '\n');
  admin.initializeApp({ credential: admin.credential.cert(sa) });
}

function crear({ admin = () => require('firebase-admin'), fetchFn = (...a) => fetch(...a) } = {}) {
  return async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'Use POST' }); return; }
    if (!process.env.FIREBASE_SERVICE_ACCOUNT) { res.status(500).json({ error: 'Falta FIREBASE_SERVICE_ACCOUNT en Vercel' }); return; }

    const m = /^Bearer (.+)$/.exec((req.headers && req.headers.authorization) || '');
    if (!m) { res.status(401).json({ error: 'Sin sesión' }); return; }
    let tok;
    try { const a = admin(); iniciar(a); tok = await a.auth().verifyIdToken(m[1]); }
    catch { res.status(401).json({ error: 'Sesión no válida' }); return; }
    const mail = String(tok.email || '').toLowerCase();
    if (!tok.email_verified || !mail.endsWith('@' + DOMINIO)) { res.status(403).json({ error: 'Cuenta no autorizada' }); return; }

    const b = req.body;
    const query = typeof b === 'string' ? (new URLSearchParams(b).get('data') || b) : (b && b.data);
    if (!query || typeof query !== 'string') { res.status(400).json({ error: 'Falta data' }); return; }
    if (query.length > MAX_QUERY) { res.status(413).json({ error: 'Consulta demasiado grande' }); return; }
    const f = FORMA.exec(query);
    if (!f || (f[1] && +f[1] > MAX_TIMEOUT)) { res.status(400).json({ error: 'Solo se aceptan consultas Overpass en JSON' }); return; }

    const t0 = Date.now(), fails = [];
    for (const u of UPSTREAMS) {
      const left = BUDGET_MS - (Date.now() - t0);
      if (left < 3000) break;
      const host = new URL(u).hostname;
      try {
        const r = await fetchFn(u, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA, 'Accept': '*/*' },
          body: 'data=' + encodeURIComponent(query),
          signal: AbortSignal.timeout(Math.min(PER_TRY_MS, left))
        });
        const text = await r.text();
        if (!r.ok) { fails.push(`${host} ${r.status}`); continue; }
        if (/"remark"\s*:\s*"[^"]*(error|timed out|timeout|out of memory)/i.test(text.slice(0, 2000))) { fails.push(`${host} remark`); continue; }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.status(200).send(text);
        return;
      } catch (e) { fails.push(`${host} ${e.name === 'TimeoutError' ? 'timeout' : (e.message || e)}`); }
    }
    res.status(502).json({ error: 'Overpass no disponible', detail: fails });
  };
}

module.exports = crear();
module.exports.crear = crear;
module.exports.UPSTREAMS = UPSTREAMS;
