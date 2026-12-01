// Extrae de index.html, sin modificarlo, el texto de las funciones que no tocan el DOM y las evalúa aparte.
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const entre = (a, b) => { const i = html.indexOf(a); const j = html.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error(`No se encontró en index.html: «${a}» … «${b}»`); return html.slice(i, j); };

const puro = entre('/*PURE-START*/', '/*PURE-END*/');                                    // parser de coordenadas, formatos, rumbos
const celdas = entre('function gridCellName(', 'const gridDeg');                         // nombre de celda de la cuadrícula
const utm = entre('function toUTM(', '/* Rótulos de distancia');                         // toUTM y fmtUTM
export const A = new Function('RAD', `${puro}\n${celdas}\n${utm}\nreturn { tokenizeCoord, parseCoord, coordUnits, dmsParts, dmParts, hemOf, fmtDec, fmtDMS, fmtDM, fmtAIP, normDeg, deg3, brgTxt, gridCellName, toUTM, fmtUTM };`)(Math.PI / 180);

export const datos = JSON.parse(readFileSync(new URL('../../data/aerodromes.json', import.meta.url), 'utf8'));

/* Geometría (distance, bearing, dest, esc…) y lógica de datos del AIP (aipRunways, aipVar, loadAIP, resolveAirport): tampoco tocan el DOM. */
const geo = entre('/* ---------- Geometría ---------- */', '/* ---------- Elevación y pendiente');
const aip = entre('let aipP = null;', 'async function getOSM(');
// Ayudante de tiempo límite (FETCH_MS, fetchLeer): se extrae si existe (antes del arreglo no existe) y se acorta el plazo para las pruebas.
export const ayudaTiempo = (ms = 20000) => html.includes('async function fetchLeer(') ? entre('const FETCH_MS', 'const tileCache').replace('20000', String(ms)) : '';
// anio: año del reloj simulado (Date sin argumentos devuelve ese año); sin él, el reloj real.
export function cargarDatos({ fetch: f = globalThis.fetch, anio = null, plazoMs = 20000 } = {}) {
  const Fecha = anio == null ? Date : class extends Date { constructor(...a) { if (a.length) super(...a); else super(Date.UTC(anio, 5, 15)); } };
  return new Function('fetch', 'AIRPORTS', 'overpass', 'OverpassEmpty', 'Date',
    `${geo}\n${ayudaTiempo(plazoMs)}\n${aip}\nreturn { RAD, ER, dest, bearing, distance, esc, loadAIP, aipRunways, rwOrigins, aipMagVar, aipVar, aipNota, resolveAirport, anioCiclo: typeof anioCiclo === 'function' ? anioCiclo : undefined };`)(
    f, { SKYP: { name: 'El Alcaraván (Yopal)', lat: 5.319144, lon: -72.384228, runways: [] } },
    async () => { throw new Error('Overpass no disponible en la prueba'); }, class OverpassEmpty extends Error {}, Fecha);
}
