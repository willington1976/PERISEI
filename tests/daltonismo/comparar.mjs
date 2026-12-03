// Compara paletas candidatas para la pendiente: tabla en consola y una imagen HTML (barra de la leyenda en visión normal y 3 simulaciones).
// Uso: node tests/daltonismo/comparar.mjs [salida.html]
import { writeFileSync } from 'node:fs';
import { simular, medir, TIPOS } from './simulacion.mjs';
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const CANDIDATAS = {
  'Actual (verde→rojo→morado)': [[46, 160, 67], [163, 196, 60], [240, 214, 60], [240, 150, 50], [214, 60, 50], [128, 40, 140]],
  'A · Viridis invertida': ['#fde725', '#7ad151', '#22a884', '#2a788e', '#414487', '#440154'].map(hex),
  'B · Brewer YlGnBu': ['#ffffcc', '#c7e9b4', '#7fcdbb', '#41b6c4', '#2c7fb8', '#253494'].map(hex),
  'C · Cividis invertida': ['#ffe945', '#cbba69', '#958f78', '#666970', '#31446b', '#00204d'].map(hex),
  'D · Cividis, plano pálido': ['#f4efc0', '#d2c06c', '#958f78', '#666970', '#31446b', '#00204d'].map(hex)
};
const f = (v, n = 1) => v.toFixed(n);
if (process.argv[1] && process.argv[1].endsWith('comparar.mjs')) {
  const filas = [];
  for (const [nombre, p] of Object.entries(CANDIDATAS)) {
    const m = medir(p);
    console.log(`\n${nombre}`);
    for (const t of TIPOS) console.log(`  ${t.padEnd(13)} L*: ${m[t].L.map(v => f(v, 0).padStart(3)).join(' ')} | ΔE00 mín ${f(m[t].minDE)} (${m[t].dE.map(v => f(v, 0)).join(' ')}) | ΔL* mín ${f(m[t].minDL)} | monótona ${m[t].monotona ? 'sí' : 'NO'}`);
    filas.push([nombre, p, m]);
  }
  console.log('\n| Paleta | ΔE00 mín. normal | prot. | deut. | trit. | ΔL* mín. normal | prot. | deut. | trit. | L* monótona (4/4) |\n|---|---|---|---|---|---|---|---|---|---|');
  for (const [n, , m] of filas) console.log(`| ${n} | ${TIPOS.map(t => f(m[t].minDE)).join(' | ')} | ${TIPOS.map(t => f(m[t].minDL)).join(' | ')} | ${TIPOS.every(t => m[t].monotona) ? 'sí' : 'no'} |`);
  const out = process.argv[2];
  if (out) {
    let h = '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff;font:13px system-ui;padding:16px;width:900px"><h3 style="margin:0 0 10px">Escala de pendiente: candidatas en visión normal y simulación (Machado 2009)</h3>';
    for (const [nombre, p] of Object.entries(CANDIDATAS)) {
      h += `<div style="margin:12px 0 4px"><b>${nombre}</b></div>`;
      for (const t of TIPOS) h += `<div style="display:flex;align-items:center;margin:2px 0"><span style="width:110px;color:#555">${t}</span><div style="display:flex;width:520px;height:26px">${p.map(c => `<i style="flex:1;background:rgb(${simular(c, t)})"></i>`).join('')}</div></div>`;
    }
    writeFileSync(out, h + '</body>');
  }
}
