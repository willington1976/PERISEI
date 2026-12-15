// Corre pruebas de a una (nunca en paralelo: el equipo es un Ryzen 3 con 14 GB) y muestra el tiempo de cada una.
//   node tests/correr.mjs modulo <sitios|sei|ruta|impedimento|ancla|precision>   solo esa prueba de navegador
//   node tests/correr.mjs completo                               todo, secuencial, con la comprobación de memoria
import { spawnSync } from 'node:child_process';
import { freemem, tmpdir } from 'node:os';
import { join } from 'node:path';

const NAV = ['sitios', 'sei', 'ruta', 'impedimento', 'ancla', 'precision'];
const MIN_LIBRE_GB = 2.5;
const [modo, arg] = process.argv.slice(2);

const pasos = {
  unitarias: ['node', ['--test', 'tests/unit/*.test.mjs', 'tests/poi/*.test.mjs']],
  reglas: ['npm', ['--prefix', 'tests/rules', 'test']],
  ...Object.fromEntries(NAV.map(m => ['nav_' + m, ['node', [`tests/${m}/navegador.mjs`, join(process.env.CAPTURAS || join(tmpdir(), 'perisei-capturas'), m)]]])),
};

function correr(nombre) {
  const [cmd, args] = pasos[nombre], t = Date.now();
  console.log(`\n=== ${nombre} ===`);
  // node con glob: en Windows el shell no expande, node --test sí expande los patrones
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: cmd === 'npm' });
  return { nombre, seg: (Date.now() - t) / 1000, ok: r.status === 0 };
}

let lista;
if (modo === 'modulo') {
  if (!NAV.includes(arg)) { console.error(`Uso: npm run test:modulo -- <${NAV.join('|')}>`); process.exit(2); }
  lista = ['nav_' + arg];
} else if (modo === 'completo') {
  const libre = freemem() / 2 ** 30;
  console.log(`Memoria libre: ${libre.toFixed(2)} GB`);
  if (libre < MIN_LIBRE_GB) console.warn(`AVISO: menos de ${MIN_LIBRE_GB} GB libres; cierra programas antes de seguir (la batería abre Chrome y el emulador).`);
  lista = Object.keys(pasos);
} else { console.error('Uso: node tests/correr.mjs modulo <nombre> | completo'); process.exit(2); }

const res = lista.map(correr);
console.log('\nResumen:');
for (const r of res) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.nombre.padEnd(18)} ${r.seg.toFixed(1)} s`);
console.log(`Total ${res.reduce((a, r) => a + r.seg, 0).toFixed(1)} s`);
process.exit(res.every(r => r.ok) ? 0 : 1);
