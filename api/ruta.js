// Ruta e isócronas desde la Estación SEI con OpenRouteService (Vercel Function).
// Exige el ID token de Firebase de una cuenta VERIFICADA @aerocivil.gov.co (igual que api/overpass.js y api/correo.js), valida todo
// y arma el cuerpo hacia ORS en el servidor: del cliente solo se leen tipo y coordenadas. La clave vive solo en process.env.ORS_API_KEY
// y nunca se devuelve ni se registra. Variables (solo en Vercel): ORS_API_KEY, FIREBASE_SERVICE_ACCOUNT.
// Perfil driving-hgv SIN restricciones de peso ni dimensiones (no se inventan datos del carro). Mejora futura: parámetros del vehículo en `options.profile_params.restrictions`.
// Privacidad: las coordenadas de origen y destino viajan a HeiGIT (Alemania); no se envía ningún dato de usuario.
const BASE = 'https://api.heigit.org/openrouteservice/v2';
const URL_RUTA = BASE + '/directions/driving-hgv/geojson';
const URL_ISO = BASE + '/isochrones/driving-hgv';
const UA = 'PERISEI/1.0 (+https://github.com/willington1976/PERISEI; herramienta de estudio del SEI, UAEAC Colombia)';
const DOMINIO = 'aerocivil.gov.co';
const MAX_RUTA_M = 150000, ESPERA_MS = 20000, RANGOS_S = [300, 600, 900];
const MAX_EVITAR = 20, MAX_EVITAR_ENTRADA = 500, RADIO_EVITAR_M = 30, LADOS = 16, MIN_EXTREMO_M = 60;   // evitar: polígonos de 16 lados y 30 m de radio; a < 60 m del origen o del destino no se evita
const CAJA = { lon: [-83, -65], lat: [-6, 16] };            // Colombia (incl. San Andrés) con margen

const num = v => typeof v === 'number' && Number.isFinite(v);
const punto = p => Array.isArray(p) && p.length === 2 && p.every(num) && p[0] >= CAJA.lon[0] && p[0] <= CAJA.lon[1] && p[1] >= CAJA.lat[0] && p[1] <= CAJA.lat[1];
function metros([lo1, la1], [lo2, la2]) {                   // haversine
  const R = 6371008.8, r = Math.PI / 180, a = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
/* Revisa el cuerpo del cliente. Devuelve {ok, tipo, origen, destino} o {error}. Nada más del cliente se reenvía. */
function validar(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'Solicitud no válida.' };
  if (b.tipo !== 'ruta' && b.tipo !== 'isocronas') return { error: 'Tipo de consulta desconocido.' };
  if (!punto(b.origen)) return { error: 'El origen no es una coordenada válida dentro de Colombia.' };
  if (b.tipo === 'ruta') {
    if (!punto(b.destino)) return { error: 'El destino no es una coordenada válida dentro de Colombia.' };
    if (metros(b.origen, b.destino) > MAX_RUTA_M) return { error: 'El destino está a más de 150 km del origen.' };
    const out = { ok: true, tipo: 'ruta', origen: [b.origen[0], b.origen[1]], destino: [b.destino[0], b.destino[1]] };
    if (b.evitar !== undefined && b.evitar !== null) {
      if (!Array.isArray(b.evitar) || b.evitar.length > MAX_EVITAR_ENTRADA || !b.evitar.every(punto)) return { error: 'Los impedimentos a evitar no son coordenadas válidas dentro de Colombia.' };
      out.evitar = b.evitar.map(p => [p[0], p[1]]);          // solo se leen los números; nada más del cliente viaja a ORS
    }
    return out;
  }
  return { ok: true, tipo: 'isocronas', origen: [b.origen[0], b.origen[1]] };
}
/* Distancia (m) de un punto al segmento a-b (proyección plana local: sirve a escala de calles). */
function distSegmento(p, a, b) {
  const k = Math.cos(p[1] * Math.PI / 180) * 111320, m = 111320;
  const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * m, bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * m, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}
/* Qué impedimentos se evitan: se quitan los que están a menos de 60 m del origen o del destino (el polígono dejaría ese extremo sin ruta) y,
   si quedan más de 20, los 20 más cercanos a la línea origen-destino. Devuelve {usados: [índices en `evitar`], sin_evitar: [[lon,lat]]}. */
function elegirEvitar(evitar, origen, destino) {
  const usables = [], sin_evitar = [];
  evitar.forEach((p, i) => { if (metros(p, origen) < MIN_EXTREMO_M || metros(p, destino) < MIN_EXTREMO_M) sin_evitar.push(p); else usables.push(i); });
  usables.sort((i, j) => distSegmento(evitar[i], origen, destino) - distSegmento(evitar[j], origen, destino) || i - j);
  return { usados: usables.slice(0, MAX_EVITAR).sort((i, j) => i - j), sin_evitar };
}
/* Polígono de 16 lados y 30 m de radio alrededor de un punto (anillo cerrado, [lon, lat] a 6 decimales). */
function poligonoEvitar([lon, lat], radio = RADIO_EVITAR_M, lados = LADOS) {
  const dLat = radio / 111320, dLon = radio / (111320 * Math.cos(lat * Math.PI / 180));
  const anillo = Array.from({ length: lados }, (_, i) => { const a = 2 * Math.PI * i / lados; return [Math.round((lon + dLon * Math.cos(a)) * 1e6) / 1e6, Math.round((lat + dLat * Math.sin(a)) * 1e6) / 1e6]; });
  anillo.push(anillo[0]);
  return [anillo];
}
const multiPoligono = puntos => ({ type: 'MultiPolygon', coordinates: puntos.map(p => poligonoEvitar(p)) });
/* Traduce un fallo de ORS (estado HTTP y código interno) a {http, mensaje} sin exponer su cuerpo ni su URL. */
function traducirError(status, codigo) {
  if (status === 429) return { http: 429, mensaje: 'Se agotó el límite diario de consultas de rutas; intente mañana.' };
  if (codigo === 2009 || codigo === 2010 || status === 404) return { http: 404, mensaje: 'No se encontró una ruta entre esos puntos (revise que estén cerca de una vía).' };
  if (status === 'tiempo') return { http: 504, mensaje: 'El servicio de rutas tardó demasiado en responder; intente de nuevo.' };
  if (status === 'red' || (typeof status === 'number' && status >= 500)) return { http: 502, mensaje: 'El servicio de rutas no está disponible ahora; intente más tarde.' };
  return { http: 502, mensaje: 'No se pudo calcular la ruta.' };
}
const r5 = n => Math.round(n * 1e5) / 1e5;
const redondea = c => Array.isArray(c[0]) ? c.map(redondea) : [r5(c[0]), r5(c[1])];
/* Respuesta mínima. null si ORS no trajo lo esperado. */
function reducirRuta(j) {
  const f = j && j.features && j.features[0], s = f && f.properties && f.properties.summary;
  if (!f || !f.geometry || f.geometry.type !== 'LineString' || !Array.isArray(f.geometry.coordinates) || f.geometry.coordinates.length < 2 || !s || !num(s.distance) || !num(s.duration)) return null;
  return { coordenadas: f.geometry.coordinates.map(c => [r5(c[0]), r5(c[1])]), distancia_m: Math.round(s.distance), duracion_s: Math.round(s.duration) };
}
function reducirIso(j) {
  const fs = j && Array.isArray(j.features) ? j.features : [];
  const out = fs.filter(f => f && f.properties && num(f.properties.value) && f.geometry && /^(Multi)?Polygon$/.test(f.geometry.type) && Array.isArray(f.geometry.coordinates))
    .map(f => ({ minutos: Math.round(f.properties.value / 60), geometria: { type: f.geometry.type, coordinates: redondea(f.geometry.coordinates) } }))
    .sort((a, b) => a.minutos - b.minutos);
  return out.length ? { poligonos: out } : null;
}

// Límite simple por usuario e IP (mismo mecanismo que api/correo.js). NO es compartido entre instancias: es una barrera básica (pendiente F3).
function permitir(visto, pares) {
  const t = Date.now();
  if (pares.some(([k, ms]) => t - (visto.get(k) || 0) < ms)) return false;
  for (const [k] of pares) visto.set(k, t);
  if (visto.size > 5000) for (const k of visto.keys()) { if (visto.size <= 4000) break; visto.delete(k); }
  return true;
}
const visto = new Map();
function iniciar(admin) {
  if (admin.apps.length) return;
  let raw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
  if (!raw.trim().startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
  const sa = JSON.parse(raw);
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
  admin.initializeApp({ credential: admin.credential.cert(sa) });
}

function crear({ admin = () => require('firebase-admin'), fetchFn = (...a) => fetch(...a), limites = visto } = {}) {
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

    const v = validar(req.body);
    if (v.error) { res.status(400).json({ error: v.error }); return; }
    const ip = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || 'ip';
    if (!permitir(limites, [['i:' + ip + (v.evitar && v.evitar.length ? ':ev' : ''), 1000], [`u:${mail}:${v.tipo}${v.evitar && v.evitar.length ? ':ev' : ''}`, v.tipo === 'ruta' ? 3000 : 15000]])) { res.status(429).json({ error: 'Demasiadas consultas seguidas; espere unos segundos.' }); return; }
    const clave = process.env.ORS_API_KEY;
    if (!clave) { res.status(500).json({ error: 'El servicio de rutas no está configurado.' }); return; }

    // Impedimentos a evitar (solo en directions: la documentación oficial de ORS no confirma avoid_polygons para isocronas, así que ahí no se aplica)
    const el = v.tipo === 'ruta' && v.evitar && v.evitar.length ? elegirEvitar(v.evitar, v.origen, v.destino) : null;
    const nEvitar = el ? el.usados.length : 0;
    const [url, cuerpo] = v.tipo === 'ruta'
      ? [URL_RUTA, { coordinates: [v.origen, v.destino], ...(nEvitar ? { options: { avoid_polygons: multiPoligono(el.usados.map(i => v.evitar[i])) } } : {}) }]
      : [URL_ISO, { locations: [v.origen], range: RANGOS_S, range_type: 'time' }];
    // sin ruta con los impedimentos evitados: error propio (`codigo`) para que el cliente reintente sin evitar; no se registran coordenadas ni la clave
    const fallo = (st, cod) => {
      const e = traducirError(st, cod); console.error('ruta: fallo de ORS', v.tipo, st, cod || '', nEvitar ? `evitando ${nEvitar}` : '');
      if (nEvitar && e.http === 404) { res.status(404).json({ error: 'No hay ruta que evite los impedimentos de acceso.', codigo: 'sin_ruta_con_cierres' }); return; }
      res.status(e.http).json({ error: e.mensaje });
    };
    let r, j = null;
    try {
      r = await fetchFn(url, { method: 'POST', headers: { Authorization: clave, 'Content-Type': 'application/json', Accept: 'application/json, application/geo+json', 'User-Agent': UA }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(ESPERA_MS) });
      try { j = JSON.parse(await r.text()); } catch { j = null; }
    } catch (e) { return fallo(e && e.name === 'TimeoutError' ? 'tiempo' : 'red'); }
    if (!r.ok) return fallo(r.status, j && j.error && (j.error.code || null));
    const out = v.tipo === 'ruta' ? reducirRuta(j) : reducirIso(j);
    if (!out) return fallo(404);
    res.setHeader('Cache-Control', 'no-store');
    if (v.tipo === 'ruta') Object.assign(out, { evitados: nEvitar, evitados_idx: el ? el.usados : [], sin_evitar: el ? el.sin_evitar : [] });
    res.status(200).json(out);
  };
}

module.exports = crear();
Object.assign(module.exports, { crear, validar, elegirEvitar, poligonoEvitar, multiPoligono, distSegmento, MAX_EVITAR, traducirError, reducirRuta, reducirIso, metros, permitir, URL_RUTA, URL_ISO, RANGOS_S, MAX_RUTA_M });
