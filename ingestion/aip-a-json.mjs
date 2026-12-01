#!/usr/bin/env node
// Extrae del eAIP de Colombia los datos de cada aeródromo (AD 2.2 ARP y elevación, AD 2.12 pistas y umbrales)
// y los guarda en data/aerodromes.json para PERISEI. Todo queda marcado "por_revisar".
//
// Uso (desde la carpeta ingestion, tras `npm install`):
//   node aip-a-json.mjs                       -> todos los aeródromos del menú (descarga una página por aeródromo, con pausa de 1 s)
//   node aip-a-json.mjs --solo SKYP,SKMD      -> solo esos (se mezclan con lo que ya haya en el JSON)
//   node aip-a-json.mjs --dir paginas         -> carpeta donde se guardan/leen las páginas ya descargadas (por defecto ./paginas)
//   node aip-a-json.mjs --menu menu.html      -> menú ya descargado (si no, se descarga de --base)
//   node aip-a-json.mjs --base URL            -> carpeta eAIP del ciclo vigente (termina en /eAIP/)
//   node aip-a-json.mjs --salida ../data/aerodromes.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE_DEFECTO = 'https://eaip-colombia.atnaerocivil.gov.co/eaip/A%2073-26_2026_10_01/eAIP/';
const UA = 'PERISEI-ingestion/1.0 (+https://github.com/willington1976/PERISEI; uso personal, 1 petición por segundo)';

/* ---------- argumentos ---------- */
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const BASE = opt('base', BASE_DEFECTO).replace(/\/?$/, '/');
const DIR = path.resolve(HERE, opt('dir', 'paginas'));
const MENU = path.resolve(HERE, opt('menu', 'menu.html'));
const SALIDA = path.resolve(HERE, opt('salida', '../data/aerodromes.json'));
const SOLO = opt('solo', '') ? opt('solo', '').toUpperCase().split(',').map(s => s.trim()).filter(Boolean) : null;

/* ---------- utilidades ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const COORD = /(\d{2})(\d{2})(\d{2}(?:\.\d+)?)\s*([NS])\s+(\d{3})(\d{2})(\d{2}(?:\.\d+)?)\s*([EW])/;
function parseCoord(txt) {
  const m = COORD.exec(norm(txt));
  if (!m) return null;
  const lat = (+m[1] + +m[2] / 60 + +m[3] / 3600) * (m[4] === 'S' ? -1 : 1);
  const lon = (+m[5] + +m[6] / 60 + +m[7] / 3600) * (m[8] === 'W' ? -1 : 1);
  return { lat: +lat.toFixed(6), lon: +lon.toFixed(6), raw: `${m[1]}${m[2]}${m[3]}${m[4]} ${m[5]}${m[6]}${m[7]}${m[8]}` };
}
const RAD = Math.PI / 180;
function dist(a, b) {
  const dφ = (b.lat - a.lat) * RAD, dλ = (b.lon - a.lon) * RAD;
  const h = Math.sin(dφ / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dλ / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
}
const enColombia = c => c && c.lat > -5 && c.lat < 14 && c.lon > -82 && c.lon < -66;
function rumbo(a, b) {   // rumbo inicial a -> b, grados
  const φ1 = a.lat * RAD, φ2 = b.lat * RAD, dλ = (b.lon - a.lon) * RAD;
  return (Math.atan2(Math.sin(dλ) * Math.cos(φ2), Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dλ)) / RAD + 360) % 360;
}
function destino(p, brg, m) {   // punto a m metros de p en el rumbo brg
  const δ = m / 6371008.8, θ = brg * RAD, φ1 = p.lat * RAD, λ1 = p.lon * RAD;
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: +(φ2 / RAD).toFixed(6), lon: +(((λ2 / RAD) + 540) % 360 - 180).toFixed(6) };
}
const TOL_M = 30;
// Umbral desplazado: las coordenadas de AD 2.12 son umbrales; el pavimento llega más allá (largo - LDA).
// Solo se acepta si el faltante entre umbrales y largo declarado coincide con el desplazamiento que dan los LDA de AD 2.13
// (en SKMD el LDA es menor que el largo pero las coordenadas ya son los extremos: ahí no se toca nada).
// ends = [cabecera menor, cabecera mayor] con lat/lon y lda_m; devuelve null si no aplica.
function desplazamientos(ends, largo, distUmbrales) {
  if (!largo || ends.some(e => e.lat == null)) return null;
  const faltante = largo - distUmbrales;
  const d = ends.map(e => (e.lda_m != null && largo - e.lda_m > TOL_M) ? largo - e.lda_m : 0);
  if (faltante <= TOL_M || d[0] + d[1] <= TOL_M || Math.abs(faltante - (d[0] + d[1])) > TOL_M) return null;
  const f = ends.map((e, i) => i === 0 ? destino(e, rumbo(ends[1], e), d[0]) : destino(e, rumbo(ends[0], e), d[1]));
  return { d, fisica: { a: d[0] ? f[0] : { lat: ends[0].lat, lon: ends[0].lon }, b: d[1] ? f[1] : { lat: ends[1].lat, lon: ends[1].lon } } };
}

async function bajar(url) {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.ok) return await r.text();
      if (i === 1) throw new Error(`HTTP ${r.status}`);
    } catch (e) { if (i === 1) throw e; }
    await sleep(3000);
  }
}

/* ---------- menú: código -> nombre de archivo ---------- */
async function leerMenu() {
  let txt;
  if (fs.existsSync(MENU)) txt = fs.readFileSync(MENU, 'utf8');
  else {
    console.log(`Descargando menú de ${BASE}menu.html …`);
    txt = await bajar(BASE + 'menu.html');
    fs.writeFileSync(MENU, txt);
  }
  const mapa = new Map();
  for (const m of txt.matchAll(/href='(AD 2 (SK[A-Z]{2}) [^']*-es-CO\.html)#/g)) mapa.set(m[2], m[1]);
  return mapa;
}

/* ---------- rumbos ---------- */
const TOL_RUMBO = 2;                                   // grados entre el geográfico del AIP y el calculado a partir de los umbrales
const difAng = (a, b) => ((a - b + 540) % 360) - 180; // a − b en (−180, 180]
const dec1 = v => +v.toFixed(1);
// brg_geo pasa a ser el rumbo verdadero calculado entre umbrales; brg_mag es el que publica el AIP.
// Si la celda trae las columnas invertidas (el "geográfico" no cuadra y el "magnético" sí), se toma como magnético el primero.
function rumbos(ends, ref, avisos) {
  ends.forEach((e, i) => {
    const calc = rumbo(e, ends[1 - i]), geo = e.brg_geo, mag = e.brg_mag;
    if (geo != null && Math.abs(difAng(geo, calc)) > TOL_RUMBO) {
      const invertido = mag != null && Math.abs(difAng(mag, calc)) <= TOL_RUMBO;
      if (invertido) e.brg_mag = geo;
      avisos.push(`Pista ${ref}, cabecera ${e.id}: rumbo geográfico del AIP ${geo}° vs calculado ${dec1(calc)}°${invertido ? ` (columnas GEO/MAG invertidas en el AIP; se toma ${geo}° como magnético)` : ' (revisar)'}`);
    }
    e.brg_geo = dec1(calc) % 360;
  });
}
// Variación = magnético − verdadero, promedio de las cabeceras. Positiva al Oeste (la convención de index.html: M = V + var).
function variacion(runways) {
  const d = runways.flatMap(r => r.ends).filter(e => e.brg_geo != null && e.brg_mag != null).map(e => difAng(e.brg_mag, e.brg_geo));
  return d.length ? dec1(d.reduce((a, b) => a + b, 0) / d.length) : null;
}

/* ---------- declinación magnética declarada (AD 2.2) ---------- */
// "10° W (2025)/0°10'W" -> { grados: 10, anio: 2025, cambio_min: 10 }. Oeste positivo, igual que var_mag.
// El cambio anual puede faltar (cambio_min: null). Devuelve null si el texto no tiene esa forma.
const DECL = /^(\d+(?:\.\d+)?)\s*°\s*([EW])\s*(?:\((\d{4})\))?\s*(?:\/\s*(\d+)\s*°\s*(\d+(?:\.\d+)?)\s*['’′]\s*([EW]))?$/;
function parseDeclinacion(txt) {
  const m = DECL.exec(norm(txt));
  if (!m) return null;
  const signo = h => h === 'W' ? 1 : -1;
  return { grados: signo(m[2]) * +m[1], anio: m[3] ? +m[3] : null, cambio_min: m[5] != null ? signo(m[6]) * (+m[4] * 60 + +m[5]) : null };
}

// Valores de AD 2.2 bien leídos pero contradichos por el propio AIP: se conservan, marcados, y la app usa la derivada de las pistas.
// Cada excepción va atada al valor exacto: si el AIP lo cambia, deja de aplicar.
const DECL_DESCARTADA = {
  SKPP: { grados: 9, anio: 2015, motivo: 'AD 2.19 declara 6° W para el DVOR PPN y los rumbos de pista dan unos 6° W' }
};

/* ---------- extracción de una página ---------- */
// El eAIP deja en la página el texto retirado por la enmienda (tachado): no se debe leer.
const cargar = html => { const $ = cheerio.load(html); $('.deletedAIRAC').remove(); return $; };
function seccion(html, code, num, siguiente) {   // HTML entre el título "CODE AD 2.n" y el de la sección siguiente
  const i = html.indexOf(`${code} AD 2.${num} `);
  if (i < 0) return null;
  const j = html.indexOf(`${code} AD 2.${siguiente} `, i + 10);
  return html.slice(i, j > 0 ? j : i + 200000);
}
const filas = ($, raiz) => (raiz || $.root()).find('tr').toArray().map(tr => $(tr).children('td,th').toArray().map(td => norm($(td).text())));

function extraer(html, code, nombreMenu) {
  const avisos = [], notas = [];
  const out = { code, name: nombreMenu || null, estado: 'por_revisar', arp: null, elev_ft: null, elev_m: null, var_mag: null, declinacion: null, runways: [], avisos, notas };
  if (!out.name) {
    const m = new RegExp(`AD 2 ${code} - ([^"<\\n]*?)_CHARTS_TABLE`).exec(html);
    out.name = m ? norm(m[1]) : code;
  }

  // AD 2.2: ARP, elevación y declinación magnética
  const s22 = seccion(html, code, 2, 3);
  if (!s22) avisos.push('No se encontró la sección AD 2.2');
  else {
    for (const f of filas(cargar(s22))) {
      const t = f.join(' ');
      if (!out.arp && /ARP/i.test(f[1] || '') && /Coordenadas/i.test(f[1] || '')) out.arp = parseCoord(f.slice(2).join(' '));
      const e = /Elev:\s*(\d+(?:\.\d+)?)\s*FT\s*\((\d+(?:\.\d+)?)\s*M\)/i.exec(t);
      if (e && out.elev_ft == null) { out.elev_ft = +e[1]; out.elev_m = +e[2]; }
      if (!out.declinacion && /Declinaci[oó]n Magn[eé]tica/i.test(t)) {
        out.declinacion = parseDeclinacion(f.at(-1));
        if (!out.declinacion) avisos.push(`AD 2.2: declinación magnética ilegible ("${f.at(-1)}")`);
        const d = out.declinacion, x = DECL_DESCARTADA[code];
        if (d && x && d.grados === x.grados && d.anio === x.anio) {
          d.descartada = x.motivo;
          notas.push(`AD 2.2: declinación "${f.at(-1)}" no se usa: ${x.motivo}`);
        }
      }
    }
    if (!out.arp) avisos.push('AD 2.2: no se pudo leer el ARP');
    if (!out.declinacion && !avisos.some(a => a.includes('declinación'))) avisos.push('AD 2.2: sin declinación magnética (se usará la derivada de las pistas)');
  }

  // AD 2.12: umbrales
  const s212 = seccion(html, code, 12, 13);
  const extremos = [];
  if (!s212) avisos.push('No se encontró la sección AD 2.12');
  else {
    const $ = cargar(s212);
    // solo la tabla de umbrales (la sección trae otra con pendientes/franja/RESA que también empieza con "05", "23")
    const tabla = $('table').filter((_, t) => /THR COORD/.test($(t).text()) && !$(t).find('table').length).first();
    if (!tabla.length) avisos.push('AD 2.12: no se encontró la tabla con "THR COORD"');
    for (const f of filas($, tabla)) {
      if (!/^\d{2}[LRC]?$/.test(f[0] || '')) continue;
      const geoMag = /(?:(\d{3}(?:\.\d+)?)|[—–-])?\s*\/\s*(\d{3}(?:\.\d+)?)/.exec(f[1] || '');   // "045 / 053" o solo magnético "—/ 136"
      const dim = /(\d+)\s*x\s*(\d+)/i.exec(f[2] || '');
      const thr = parseCoord(f[4] || '');
      const elev = /THR\s+(\d+(?:\.\d+)?)\s*(FT|M)\b/i.exec(f[5] || '');   // algunos aeródromos la publican en metros: se guarda en pies
      if (!thr) avisos.push(`AD 2.12: pista ${f[0]} sin coordenadas de umbral legibles ("${f[4] || ''}")`);
      extremos.push({
        id: f[0], ...(thr ? { lat: thr.lat, lon: thr.lon, raw: thr.raw } : {}),
        elev_ft: !elev ? null : elev[2].toUpperCase() === 'M' ? dec1(+elev[1] / 0.3048) : +elev[1],
        brg_geo: geoMag && geoMag[1] ? +geoMag[1] : null, brg_mag: geoMag ? +geoMag[2] : null,
        largo_m: dim ? +dim[1] : null, ancho_m: dim ? +dim[2] : null,
        superficie: f[3] || ''
      });
    }
    if (!extremos.length) avisos.push('AD 2.12: no se encontraron filas de pista');
  }

  // AD 2.13: TORA y LDA por cabecera
  const s213 = seccion(html, code, 13, 14);
  if (!s213) avisos.push('No se encontró la sección AD 2.13');
  else {
    const $ = cargar(s213);
    const t13 = $('table').filter((_, t) => /TORA/.test($(t).text()) && !$(t).find('table').length).first();
    const num = s => /^\d+$/.test(s || '') ? +s : null;   // "NU" (no utilizable) -> null
    for (const f of filas($, t13)) {
      if (!/^\d{2}[LRC]?$/.test(f[0] || '')) continue;
      const e = extremos.find(x => x.id === f[0]);
      if (e) { e.tora_m = num(f[1]); e.lda_m = num(f[4]); }
    }
  }

  // emparejar cabeceras recíprocas (05 <-> 23, 09L <-> 27R, ...)
  const recip = id => { const n = +id.slice(0, 2), l = id.slice(2); const r = ((n + 18 - 1) % 36) + 1; return String(r).padStart(2, '0') + ({ L: 'R', R: 'L', C: 'C', '': '' }[l]); };
  const usados = new Set();
  for (const e of extremos) {
    if (usados.has(e.id)) continue;
    const par = extremos.find(x => x !== e && !usados.has(x.id) && x.id === recip(e.id));
    usados.add(e.id);
    if (!par) { avisos.push(`AD 2.12: la cabecera ${e.id} no tiene recíproca en la tabla`); out.runways.push({ ref: e.id, ends: [e], largo_m: e.largo_m, ancho_m: e.ancho_m }); continue; }
    usados.add(par.id);
    const ends = [e, par].sort((a, b) => parseInt(a.id) - parseInt(b.id));
    const rw = { ref: `${ends[0].id}/${ends[1].id}`, largo_m: e.largo_m, ancho_m: e.ancho_m, superficie: e.superficie, ends };
    if (ends[0].lat != null && ends[1].lat != null) {
      rumbos(ends, rw.ref, avisos);
      rw.dist_umbrales_m = Math.round(dist(ends[0], ends[1]));
      const desp = desplazamientos(ends, e.largo_m, rw.dist_umbrales_m);
      if (desp) {
        rw.fisica = desp.fisica;
        rw.desplazado = ends.map((x, i) => desp.d[i] ? { cabecera: x.id, m: desp.d[i] } : null).filter(Boolean);
        notas.push(`Pista ${rw.ref}: umbral desplazado ${rw.desplazado.map(x => `${x.cabecera} ${x.m} m`).join(', ')} (largo ${e.largo_m} m = ${rw.dist_umbrales_m} m entre umbrales + desplazamiento); se dibuja la pista física`);
      } else if (e.largo_m && Math.abs(rw.dist_umbrales_m - e.largo_m) / e.largo_m > 0.1)
        avisos.push(`Pista ${rw.ref}: distancia entre umbrales ${rw.dist_umbrales_m} m vs largo declarado ${e.largo_m} m y los LDA de AD 2.13 no lo explican (dato dudoso del AIP; se dibuja entre umbrales)`);
    }
    out.runways.push(rw);
  }

  out.var_mag = variacion(out.runways);

  // verificaciones de coherencia
  for (const c of [out.arp, ...out.runways.flatMap(r => r.ends)]) if (c && c.lat != null && !enColombia(c)) avisos.push(`Coordenada fuera de Colombia: ${c.raw}`);
  if (out.arp && out.runways[0]?.ends[0]?.lat != null && out.runways[0].ends[1]?.lat != null) {
    const a = out.runways[0].ends[0], b = out.runways[0].ends[1], mid = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
    const d = Math.round(dist(out.arp, mid));
    if (d > 3000) avisos.push(`El ARP está a ${d} m del centro de la pista (revisar)`);
  }
  return out;
}

/* ---------- principal ---------- */
function ciclo() {
  const m = /A\s?(\d+)-(\d+)_(\d{4})_(\d{2})_(\d{2})/.exec(decodeURIComponent(BASE));
  return m ? `A ${m[1]}/${m[2]} (${m[3]}-${m[4]}-${m[5]})` : 'desconocido';
}

fs.mkdirSync(DIR, { recursive: true });
fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
const menu = await leerMenu();
let codigos = SOLO || [...menu.keys()].sort();
if (SOLO) for (const c of SOLO) if (!menu.has(c) && !fs.existsSync(path.join(DIR, c + '.html'))) { console.error(`✗ ${c}: no está en el menú ni hay página local`); }
console.log(`Ciclo ${ciclo()} · ${codigos.length} aeródromo(s)`);

const previo = fs.existsSync(SALIDA) && SOLO ? JSON.parse(fs.readFileSync(SALIDA, 'utf8')) : null;
const resultado = { ciclo: ciclo(), fuente: BASE, generado: new Date().toISOString().slice(0, 10), nota: 'Extraído automáticamente del eAIP. Todo está por_revisar: compare con el AIP antes de usarlo operativamente.', aerodromes: { ...(previo?.aerodromes || {}) } };

let ok = 0, conAvisos = 0, fallos = 0;
for (const c of codigos) {
  const archivo = path.join(DIR, c + '.html');
  try {
    let html;
    if (fs.existsSync(archivo)) html = fs.readFileSync(archivo, 'utf8');
    else {
      if (!menu.has(c)) { fallos++; continue; }
      html = await bajar(BASE + encodeURI(menu.get(c)));
      fs.writeFileSync(archivo, html);
      await sleep(1000);
    }
    const nombre = menu.has(c) ? menu.get(c).replace(/^AD 2 [A-Z]{4} - /, '').replace(/-es-CO\.html$/, '') : null;
    const d = extraer(html, c, nombre);
    d.fuente = menu.has(c) ? BASE + encodeURI(menu.get(c)) : BASE;
    resultado.aerodromes[c] = d;
    ok++; if (d.avisos.length) conAvisos++;
    const rw = d.runways.map(r => r.ref).join(', ') || 'sin pistas';
    console.log(`${d.avisos.length ? '⚠' : '✓'} ${c} ${d.name} · ARP ${d.arp ? 'ok' : 'FALTA'} · pistas: ${rw}${d.avisos.length ? '\n     - ' + d.avisos.join('\n     - ') : ''}${d.notas.length ? '\n     ℹ ' + d.notas.join('\n     ℹ ') : ''}`);
  } catch (e) { fallos++; console.error(`✗ ${c}: ${e.message}`); }
}
fs.writeFileSync(SALIDA, JSON.stringify(resultado, null, 1) + '\n');
console.log(`\nListo: ${ok} procesados (${conAvisos} con avisos), ${fallos} fallos → ${SALIDA}`);
