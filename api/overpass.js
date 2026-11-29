// Proxy mínimo a Overpass para PERISEI (Vercel Function).
// Los navegadores no pueden fijar User-Agent y overpass-api.de responde 406 a clientes que no se identifican.
// Aquí se añade un User-Agent descriptivo, se prueba cada espejo y se devuelve el JSON tal cual.
const UPSTREAMS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];
const UA = 'PERISEI/1.0 (+https://github.com/willington1976/PERISEI)';
const BUDGET_MS = 55000, PER_TRY_MS = 28000;

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Use POST' }); return; }
  const b = req.body;
  const query = typeof b === 'string' ? (new URLSearchParams(b).get('data') || b) : (b && b.data);
  if (!query || typeof query !== 'string' || query.length > 20000) { res.status(400).json({ error: 'Falta data' }); return; }

  const t0 = Date.now(), fails = [];
  for (const u of UPSTREAMS) {
    const left = BUDGET_MS - (Date.now() - t0);
    if (left < 3000) break;
    const host = new URL(u).hostname;
    try {
      const r = await fetch(u, {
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
