// D-08, D-09 y D-10 de la auditoría de diseño (docs/auditoria-diseno-2026-12-01.md): nombres accesibles, MapLibre en español y regiones en vivo.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));

/* ---------- D-08: etiquetas ---------- */
test('D-08: el formulario de punto tiene nombre accesible en todos sus campos', () => {
  assert.match(html, /<select id="et" aria-label="Tipo de punto">/);
  assert.match(html, /<input id="en" type="text" maxlength="80" aria-label="Nombre del punto"/);
  assert.match(html, /<textarea id="eo" maxlength="300" rows="2" aria-label="Restricción o aviso"/);
  assert.match(html, /<label class="estm">Vence \(opcional\) <input id="ev" type="date"/);      // ya tenía etiqueta asociada
});
test('D-08: el buscador de usuarios y las filas de administración tienen nombre', () => {
  assert.match(html, /<input id="admq" type="text" aria-label="Buscar usuario por nombre, correo o estación"/);
  assert.match(html, /<input class="admo" maxlength="4" aria-label="Código OACI de la estación donde será editor"/);
  assert.match(html, /data-add="1" aria-label="Hacer editor a \$\{esc\(u\.nombre \|\| u\.email\)\}">Hacer editor<\/button>/);   // el nombre empieza con el texto visible
});
test('D-08: todo campo del panel estático tiene aria-label o está dentro de un <label>', () => {
  const panel = html.slice(html.indexOf('<aside id="panel">'), html.indexOf('</aside>'));
  let n = 0;
  for (const m of panel.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const attrs = m[2]; if (/type="hidden"/.test(attrs)) continue;
    const antes = panel.slice(0, m.index), abre = antes.lastIndexOf('<label'), cierra = antes.lastIndexOf('</label>');
    const dentroDeLabel = abre > cierra;
    const id = (/id="([^"]+)"/.exec(attrs) || [])[1];
    assert.ok(/aria-label=/.test(attrs) || dentroDeLabel, `campo sin nombre: ${m[1]}${id ? '#' + id : ''}`); n++;
  }
  assert.ok(n >= 15);
});

/* ---------- D-09: MapLibre en español ---------- */
const CLAVES = ['AttributionControl.MapFeedback', 'AttributionControl.ToggleAttribution', 'CooperativeGesturesHandler.MacHelpText', 'CooperativeGesturesHandler.MobileHelpText', 'CooperativeGesturesHandler.WindowsHelpText', 'FullscreenControl.Enter', 'FullscreenControl.Exit', 'GeolocateControl.FindMyLocation', 'GeolocateControl.LocationNotAvailable', 'GlobeControl.Disable', 'GlobeControl.Enable', 'LogoControl.Title', 'Map.Title', 'Marker.Title', 'NavigationControl.ResetBearing', 'NavigationControl.ZoomIn', 'NavigationControl.ZoomOut', 'Popup.Close', 'ScaleControl.Feet', 'ScaleControl.Kilometers', 'ScaleControl.Meters', 'ScaleControl.Miles', 'ScaleControl.NauticalMiles', 'TerrainControl.Disable', 'TerrainControl.Enable'];   // claves de la versión 5.24.1 (leídas de maplibre-gl.js)
const iMap = html.indexOf('const MAP_ES = {');
const MAP_ES = new Function(`${html.slice(iMap, html.indexOf('};', iMap) + 2)}\nreturn MAP_ES;`)();
test('D-09: MAP_ES solo usa claves válidas de MapLibre 5.24.1 y cubre zoom, brújula, atribución, popup, lienzo y marcador', () => {
  for (const k of Object.keys(MAP_ES)) assert.ok(CLAVES.includes(k), 'clave desconocida: ' + k);
  for (const k of ['NavigationControl.ZoomIn', 'NavigationControl.ZoomOut', 'NavigationControl.ResetBearing', 'AttributionControl.ToggleAttribution', 'Popup.Close', 'Map.Title', 'Marker.Title'])
    assert.ok(MAP_ES[k] && MAP_ES[k].length > 3, k);
});
test('D-09: los textos están en español (ninguno es el original en inglés)', () => {
  const ingles = ['Zoom in', 'Zoom out', 'Toggle attribution', 'Close popup', 'Map feedback', 'Map marker', 'Drag to rotate map, click to reset north', 'MapLibre logo'];
  for (const v of Object.values(MAP_ES)) assert.ok(!ingles.includes(v), v);
  assert.equal(MAP_ES['NavigationControl.ZoomIn'], 'Acercar'); assert.equal(MAP_ES['NavigationControl.ZoomOut'], 'Alejar'); assert.equal(MAP_ES['Popup.Close'], 'Cerrar');
});
test('D-09: el mapa recibe locale: MAP_ES y la versión y el SRI de MapLibre no cambian', () => {
  assert.match(html, /container: 'map', center, zoom: 11, pitch: 55, maxPitch: 80, bearing: 0,\n    locale: MAP_ES,/);
  assert.match(html, /maplibre-gl@5\.24\.1\/dist\/maplibre-gl\.js" integrity="sha384-nXMl9YiLoSG5KBPTFgvxVuIqQQcqIvo0bFrvoEaGJC6r7IibIzF1S36Zbf\/sKBtL" crossorigin="anonymous"/);
  assert.match(html, /maplibre-gl@5\.24\.1\/dist\/maplibre-gl\.css" integrity="sha384-uTttxo\/aOKbdE5RlD\/SPzSDoDmNvGlUYPjONi2MN\/b7c9HPSvW07OIuyP7uL6jxK" crossorigin="anonymous"/);
});

/* ---------- D-10: regiones en vivo ---------- */
test('D-10: #sr es una región en vivo educada, atómica y fuera de pantalla; #alert sigue siendo role=alert', () => {
  assert.match(html, /<div id="sr" class="sr-only" role="status" aria-live="polite" aria-atomic="true"><\/div>/);
  assert.match(css, /\.sr-only\{position:absolute;width:1px;height:1px;/);
  assert.match(html, /<div id="alert" role="alert" hidden>/);
});
test('D-10: no hay segundas regiones en vivo que dupliquen: #status, #info y #locres no llevan aria-live', () => {
  for (const id of ['status', 'info', 'locres']) { const m = new RegExp(`<div id="${id}"[^>]*>`).exec(html); assert.ok(m, id); assert.ok(!/aria-live|role="(alert|status)"/.test(m[0]), id); }
});
function crearSr() {
  const a = html.indexOf('let srT = null;'), b = html.indexOf('const showAlert');
  assert.ok(a > 0 && b > a);
  const els = { sr: { textContent: '' }, status: { textContent: '', className: '' } }, timers = [];
  const f = new Function('$', 'setTimeout', 'clearTimeout', `let cur = null; ${html.slice(a, b)}\nreturn { srSay, setStatus, setCur: c => { cur = c; } };`)(
    id => els[id], (fn, ms) => { timers.push({ fn, ms, vivo: true }); return timers.length - 1; }, i => { if (timers[i]) timers[i].vivo = false; });
  const avanzar = () => timers.filter(t => t.vivo).forEach(t => { t.vivo = false; t.fn(); });
  return { els, f, avanzar, timers };
}
test('D-10: el progreso se reúne: nada se dice hasta 2,5 s sin cambios y solo se dice el último', () => {
  const { els, f, avanzar, timers } = crearSr();
  f.setStatus('Datos OSM · vías (1/6): consultando overpass.osm.lat (1/3)…'); f.setStatus('Datos OSM · agua (2/6): consultando overpass.osm.lat (1/3)…');
  assert.equal(els.sr.textContent, ''); assert.ok(timers.every(t => t.ms === 2500));
  avanzar(); assert.equal(els.sr.textContent, 'Datos OSM · agua (2/6): consultando overpass.osm.lat (1/3)…');
  assert.equal(els.status.textContent, 'Datos OSM · agua (2/6): consultando overpass.osm.lat (1/3)…');   // el aviso visible no cambia
});
test('D-10: «Listo.» se dice de inmediato con el resumen del aeródromo y cancela el progreso pendiente', () => {
  const { els, f, avanzar } = crearSr();
  f.setStatus('Descargando datos de OpenStreetMap…');
  f.setCur({ code: 'SKYP', counts: { vias: 602, agua: 105, pois: 25 } });
  f.setStatus('Listo.', 'ok');
  assert.equal(els.sr.textContent, 'Listo: SKYP. 602 vías, 105 tramos de agua, 25 servicios de emergencia.');
  avanzar(); assert.equal(els.sr.textContent, 'Listo: SKYP. 602 vías, 105 tramos de agua, 25 servicios de emergencia.');   // el progreso viejo no lo pisa
  assert.equal(els.status.textContent, 'Listo.'); assert.equal(els.status.className, 'ok');
});
test('D-10: los errores (k = err) no pasan por #sr: los anuncia #alert y no se duplican', () => {
  const { els, f, avanzar } = crearSr();
  f.setStatus('Fallo de red', 'err'); avanzar();
  assert.equal(els.sr.textContent, ''); assert.equal(els.status.textContent, 'Fallo de red'); assert.equal(els.status.className, 'err');
  assert.match(html, /const showError = m => \{ setStatus\(m, 'err'\); showAlert\(m\); \};/);
});
test('D-10: srSay con «ya» escribe al instante y vuelve a anunciar aunque el texto sea el mismo', () => {
  const { els, f } = crearSr(); const escrituras = []; let v = '';
  Object.defineProperty(els.sr, 'textContent', { get: () => v, set: x => { escrituras.push(x); v = x; }, configurable: true });
  f.srSay('Punto ubicado.', true); f.srSay('Punto ubicado.', true);
  assert.deepEqual(escrituras, ['', 'Punto ubicado.', '', 'Punto ubicado.']);   // se vacía y se reescribe: el lector lo lee cada vez
});
test('D-10: «Ubicar» dice el resultado (y el error de entrada) en #sr, sin tocar #locres', () => {
  assert.match(html, /srSay\(e\.message, true\);\n\s*return;/);
  assert.match(html, /srSay\('Punto ubicado\. ' \+ \(rs && cur \? `\$\{\[\.\.\.rs\.children\]\.map\(c => c\.textContent\.trim\(\)\)\.join\(' '\)\} desde el ARP \$\{cur\.code\}\.` : fmtDec\(loc\.lat, loc\.lon\)\), true\);/);
});
