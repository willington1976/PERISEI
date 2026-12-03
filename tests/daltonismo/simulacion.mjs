// Simulación de daltonismo (Machado, Oliveira y Fernandes, 2009, severidad 1.0, en RGB lineal) y medidas de color.
// Sin dependencias. Lo usan comparar.mjs y tests/unit/daltonismo.test.mjs.
export const MACHADO = {
  protanopia:   [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia:   [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]
};
const aLineal = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const aSrgb = v => { v = Math.min(1, Math.max(0, v)); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); };
export function simular(rgb, tipo) {
  if (!tipo || tipo === 'normal') return rgb.slice();
  const m = MACHADO[tipo], l = rgb.map(aLineal);
  return m.map(f => Math.round(aSrgb(f[0] * l[0] + f[1] * l[1] + f[2] * l[2])));
}
export function lab(rgb) {                    // sRGB → CIELAB (D65)
  const [r, g, b] = rgb.map(aLineal);
  const X = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047, Y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b, Z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883;
  const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
export const luminosidad = rgb => lab(rgb)[0];                       // L* (0 negro – 100 blanco)
export function deltaE2000(a, b) {            // CIEDE2000
  const [L1, a1, b1] = a, [L2, a2, b2] = b, rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2, G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const ap1 = (1 + G) * a1, ap2 = (1 + G) * a2, Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const h = (y, x) => { const v = Math.atan2(y, x) / rad; return v < 0 ? v + 360 : v; };
  const hp1 = Cp1 === 0 ? 0 : h(b1, ap1), hp2 = Cp2 === 0 ? 0 : h(b2, ap2);
  const dL = L2 - L1, dC = Cp2 - Cp1;
  let dh = 0; if (Cp1 * Cp2 !== 0) { dh = hp2 - hp1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin(dh * rad / 2), Lp = (L1 + L2) / 2, Cp = (Cp1 + Cp2) / 2;
  let hp = hp1 + hp2; if (Cp1 * Cp2 !== 0) { hp = Math.abs(hp1 - hp2) > 180 ? (hp1 + hp2 + (hp1 + hp2 < 360 ? 360 : -360)) / 2 : (hp1 + hp2) / 2; }
  const T = 1 - 0.17 * Math.cos((hp - 30) * rad) + 0.24 * Math.cos(2 * hp * rad) + 0.32 * Math.cos((3 * hp + 6) * rad) - 0.20 * Math.cos((4 * hp - 63) * rad);
  const dTh = 30 * Math.exp(-(((hp - 275) / 25) ** 2)), Rc = 2 * Math.sqrt(Cp ** 7 / (Cp ** 7 + 25 ** 7));
  const Sl = 1 + 0.015 * (Lp - 50) ** 2 / Math.sqrt(20 + (Lp - 50) ** 2), Sc = 1 + 0.045 * Cp, Sh = 1 + 0.015 * Cp * T, Rt = -Math.sin(2 * dTh * rad) * Rc;
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}
export const TIPOS = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'];
// Medidas de una paleta (lista de [r,g,b], de menos a más pendiente): ΔE2000 y ΔL* entre bins consecutivos, y monotonía de L*.
export function medir(paleta) {
  const r = {};
  for (const t of TIPOS) {
    const c = paleta.map(p => simular(p, t)), L = c.map(luminosidad), labs = c.map(lab);
    const dE = [], dL = []; for (let i = 1; i < c.length; i++) { dE.push(deltaE2000(labs[i - 1], labs[i])); dL.push(L[i - 1] - L[i]); }
    r[t] = { L, dE, dL, minDE: Math.min(...dE), minDL: Math.min(...dL), monotona: dL.every(v => v > 0) };
  }
  return r;
}
