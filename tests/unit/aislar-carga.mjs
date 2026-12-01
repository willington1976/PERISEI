// Extrae de index.html, sin modificarlo, la carga de teselas (loadTile), elevAt y loadAirport, con sus dependencias sustituidas (sin DOM ni mapa).
import { readFileSync } from 'node:fs';
import { ayudaTiempo } from './aislar.mjs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const entre = (a, b) => { const i = html.indexOf(a); const j = html.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error(`No se encontró en index.html: «${a}» … «${b}»`); return html.slice(i, j); };

const teselas = entre('const tileCache = new Map();', 'const mkCanvas');
const elevacion = entre('const corrDem = new Map();', 'const CORR_ANG');
const carga = entre('let loading = false;', 'async function ensureStreets');

export function cargarTeselas({ fetch: f, createImageBitmap: cib = async () => ({ bitmap: true }), plazoMs = 20000 }) {
  return new Function('fetch', 'createImageBitmap', 'DEM_URL', `${ayudaTiempo(plazoMs)}\n${teselas}\nreturn { loadTile, tileCache };`)(f, cib, (z, x, y) => `https://dem/${z}/${x}/${y}.png`);
}
export function cargarElevAt({ demGrid }) {
  return new Function('demGrid', 'DEM_MAXZ', 'DEM_B', 'RAD', `${elevacion}\nreturn { elevAt, corrDem };`)(demGrid, 12, 5, Math.PI / 180);
}
// d: { sampleDEM, resolveAirport, getOSM }. Lo demás (DOM, mapa, paneles) es inerte.
export function cargarLoadAirport(d) {
  const llamadas = { renderInfo: [], errores: [] };
  const f = new Function('d', 'llamadas', `
    let cur = null, loc = null;
    const $ = () => ({ disabled: false, value: '10', hidden: false }), isMobile = () => false, isCompact = () => false, sheet = () => {}, hideAlert = () => {}, showAlert = () => {}, showError = m => llamadas.errores.push(m), setStatus = () => {};
    const map = { jumpTo() {}, getSource: () => ({ setData() {} }) }, FC = x => x, rebuildGeometry = () => {}, estLoad = () => {}, renderLoc = () => {}, applyOSM = () => {}, ensureStreets = async () => {};
    const renderInfo = () => llamadas.renderInfo.push(cur ? { code: cur.code, elev: cur.elev } : null), esc = s => String(s), fmtAge = () => 'hace 0 min';
    const document = { querySelector: () => ({ checked: false }) };
    const { sampleDEM, resolveAirport, getOSM } = d;
    ${carga}
    return { loadAirport, getCur: () => cur, getLoading: () => loading };`);
  return { ...f(d, llamadas), llamadas };
}
