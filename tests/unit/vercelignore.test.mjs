// F4: el sitio se publica con los archivos de la raíz; las notas internas y el código de apoyo no deben quedar públicos,
// y lo que la app necesita para funcionar no debe quedar excluido por error.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, existsSync } from 'node:fs';
const leer = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
const ignorados = leer('.vercelignore'), gitignorados = leer('.gitignore');
const rx = p => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + (p.endsWith('/') ? '' : '$'));
const excluido = ruta => ignorados.some(p => rx(p).test(ruta));

test('F4: no se publican las notas internas ni el código de apoyo', () => {
  for (const r of ['CLAUDE.md', 'README.md', 'firestore.rules', 'ingestion/aip-a-json.mjs', 'tests/unit/x.mjs', 'docs/informe.md', 'CLAUDE-SECURITY-20261203-142119/CLAUDE-SECURITY-RESULTS.md'])
    assert.ok(excluido(r), `${r} debería estar en .vercelignore`);
});
test('F4: lo que la app y las funciones necesitan sigue publicándose', () => {
  for (const r of ['index.html', 'sw.js', 'auth.js', 'picker.js', 'firebase-config.js', 'confirmar.html', 'manifest.webmanifest', 'icons/icon-192.png',
    'data/aerodromes.json', 'api/correo.js', 'api/overpass.js', 'package.json', 'vercel.json']) {
    assert.ok(existsSync(new URL('../../' + r, import.meta.url)), `${r} no existe`);
    assert.ok(!excluido(r), `${r} NO debe estar en .vercelignore`);
  }
});
test('F4: los informes del escaneo no entran a git', () => { assert.ok(gitignorados.includes('CLAUDE-SECURITY-*/')); });
