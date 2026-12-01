// toUTM / fmtUTM. La función se extrae de index.html sin modificarlo.
// Referencias independientes de la serie de Krüger de 3 términos que usa la app:
//  (a) Redfearn/Snyder (USGS, Proyecciones cartográficas, ec. 8-9 a 8-12): otra formulación, con el arco de meridiano en serie;
//  (b) la integral numérica del arco de meridiano (Simpson), que no usa ninguna serie;
//  (c) hechos de la proyección: meridiano central → E 500000, falso norte 10 000 000 al sur, simetría Norte/Sur, husos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A, datos } from './aislar.mjs';

const { toUTM, fmtUTM } = A;
const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep2 = e2 / (1 - e2), k0 = 0.9996, R = Math.PI / 180;
const arco = ph => a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * ph - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * ph) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * ph) - (35 * e2 ** 3 / 3072) * Math.sin(6 * ph));
function snyder(lat, lon) {
  const z = Math.floor((lon + 180) / 6) + 1, l0 = (z * 6 - 183) * R, ph = lat * R, N = a / Math.sqrt(1 - e2 * Math.sin(ph) ** 2), T = Math.tan(ph) ** 2, C = ep2 * Math.cos(ph) ** 2, Aa = (lon * R - l0) * Math.cos(ph);
  const x = k0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * Aa ** 5 / 120);
  const y = k0 * (arco(ph) + N * Math.tan(ph) * (Aa ** 2 / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * Aa ** 6 / 720));
  return { zone: z, e: 500000 + x, n: (lat >= 0 ? 0 : 1e7) + y };
}
const meridiano = ph => { const N = 20000, h = ph / N; let s = 0; for (let i = 0; i <= N; i++) { const x = i * h, y = (1 - e2) / (1 - e2 * Math.sin(x) ** 2) ** 1.5; s += y * (i === 0 || i === N ? 1 : i % 2 ? 4 : 2); } return a * s * h / 3; };

test('SKYP: ARP (5.319144, -72.384228) → huso 18N, E 789 924.52, N 588 556.00 (Redfearn) y texto del panel', () => {
  const u = toUTM(5.319144, -72.384228), s = snyder(5.319144, -72.384228);
  assert.equal(u.zone, 18); assert.equal(u.hem, 'N'); assert.ok(Math.abs(u.e - 789924.5245) < 0.001, String(u.e)); assert.ok(Math.abs(u.n - 588556.0047) < 0.001, String(u.n));
  assert.ok(Math.hypot(u.e - s.e, u.n - s.n) < 0.001);
  assert.equal(fmtUTM(5.319144, -72.384228), 'UTM 18N E 789925 N 588556');
});
test('meridiano central (-75): E = 500 000 exacto y N = k0 · arco de meridiano (integral numérica), en el norte y el sur', () => {
  for (const lat of [0, 1.5, 5.319144, 10, 12.5, -4, -2.3]) {
    const u = toUTM(lat, -75); assert.equal(u.zone, 18); assert.ok(Math.abs(u.e - 500000) < 1e-6, `E ${u.e}`);
    assert.ok(Math.abs(u.n - (k0 * meridiano(lat * R) + (lat < 0 ? 1e7 : 0))) < 0.001, `N ${u.n} lat ${lat}`);
  }
});
test('Colombia entera (−4…13°N, −82…−66°): concuerda con Redfearn a menos de 1 mm y el mismo huso', () => {
  let mx = 0, n = 0;
  for (let lat = -4; lat <= 13; lat += 0.37) for (let lon = -82; lon <= -66; lon += 0.41) {
    const u = toUTM(lat, lon), s = snyder(lat, lon); n++; assert.equal(u.zone, s.zone, `${lat}, ${lon}`); mx = Math.max(mx, Math.hypot(u.e - s.e, u.n - s.n));
  }
  assert.ok(n > 1500); assert.ok(mx < 0.001, `máxima diferencia ${mx} m`);
});
test('los 46 ARP de los aeródromos: UTM igual que Redfearn (< 1 mm) y en los husos 17, 18 o 19', () => {
  for (const [c, x] of Object.entries(datos.aerodromes)) {
    const u = toUTM(x.arp.lat, x.arp.lon), s = snyder(x.arp.lat, x.arp.lon);
    assert.ok([17, 18, 19].includes(u.zone), `${c} huso ${u.zone}`); assert.ok(Math.hypot(u.e - s.e, u.n - s.n) < 0.001, c);
    assert.ok(u.e > 166000 && u.e < 834000, `${c} E ${u.e}`);
  }
});
test('simetría Norte/Sur: N(−φ) = 10 000 000 − N(φ) y la misma E', () => {
  for (const [lat, lon] of [[5.3, -72.4], [1.2, -77.5], [10.9, -74.8], [0.7, -69.9]]) { const n = toUTM(lat, lon), s = toUTM(-lat, lon); assert.ok(Math.abs(s.e - n.e) < 1e-6); assert.ok(Math.abs(s.n - (1e7 - n.n)) < 1e-6); assert.equal(s.hem, 'S'); assert.equal(n.hem, 'N'); }
});
test('Leticia (hemisferio sur, −4.19, −69.94): falso norte de 10 000 000', () => {
  const u = toUTM(-4.19, -69.94), s = snyder(-4.19, -69.94); assert.equal(u.hem, 'S'); assert.equal(u.zone, 19); assert.ok(u.n > 9.5e6 && u.n < 1e7); assert.ok(Math.hypot(u.e - s.e, u.n - s.n) < 0.001);
});
test('husos: 6° de ancho, el borde pertenece al huso del este; −180 es el 1 y 180 el 60', () => {
  assert.equal(toUTM(5, -72.000001).zone, 18); assert.equal(toUTM(5, -72).zone, 19); assert.equal(toUTM(5, -78).zone, 18); assert.equal(toUTM(5, -77.999999).zone, 18);
  assert.equal(toUTM(5, -66).zone, 20); assert.equal(toUTM(5, -180).zone, 1); assert.equal(toUTM(5, 179.999999).zone, 60); assert.equal(toUTM(5, 180).zone, 60);
});
test('en el borde del huso la E es la esperada (≈ 500 000 ± 3° de longitud)', () => {
  const u = toUTM(0, -72.0000001), v = toUTM(0, -71.9999999);       // 3° al este del meridiano central 75: E ≈ 833 978 m en el ecuador
  assert.equal(u.zone, 18); assert.equal(v.zone, 19); assert.ok(Math.abs(u.e - 833978.56) < 0.05, String(u.e)); assert.ok(Math.abs(v.e - 166021.44) < 0.05, String(v.e));
});
test('el texto del panel redondea al metro y lleva huso y hemisferio', () => {
  assert.match(fmtUTM(5.319144, -72.384228), /^UTM 18N E \d{6} N \d{6,7}$/); assert.match(fmtUTM(-4.19, -69.94), /^UTM 19S E \d{6} N \d{7}$/);
});
test('ninguna latitud/longitud válida produce NaN', () => {
  for (const lat of [-89.9, -45, -4, 0, 5, 45, 83.9]) for (const lon of [-180, -75, -72, -0.0001, 0, 33, 179.9999]) { const u = toUTM(lat, lon); assert.ok(Number.isFinite(u.e) && Number.isFinite(u.n), `${lat}, ${lon}`); }
});
