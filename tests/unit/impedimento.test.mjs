// Impedimento de acceso: funciones puras (bloque /*IMPED-START*/…/*IMPED-END*/ de index.html, extraído sin modificarlo) y estructura.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i = html.indexOf('/*IMPED-START*/'), j = html.indexOf('/*IMPED-END*/');
const R = new Function(`${html.slice(i, j)}\nreturn { MOTIVOS, motivoValido, motivoTxt, ayudaTipo, sugiereVence, impModo, impTitulo, impAria, IMP_MAX_ANIM };`)();
const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');

test('motivos: las 7 claves y etiquetas pedidas', () => {
  assert.deepEqual(R.MOTIVOS, { puente: 'Puente averiado o caído', obra: 'Vía cerrada por obra', derrumbe: 'Derrumbe o deslizamiento', inundacion: 'Inundación', evento: 'Cierre por evento', barrera: 'Portón o barrera cerrada', otro: 'Otro' });
});
test('motivo válido solo para cierre y solo con una clave de la lista', () => {
  for (const k of Object.keys(R.MOTIVOS)) assert.equal(R.motivoValido('cierre', k), true);
  for (const m of ['', 'Obra', 'obras', 'toString', 'constructor', '__proto__', null, undefined, 1, ['obra']]) assert.equal(R.motivoValido('cierre', m), false, String(m));
  for (const t of ['puente', 'obstaculo', 'acceso', 'agua', 'otro', 'hospital', 'estacionsei', '', undefined]) assert.equal(R.motivoValido(t, 'obra'), false, t);
  assert.equal(R.motivoTxt('cierre', 'inundacion'), 'Inundación'); assert.equal(R.motivoTxt('cierre', undefined), ''); assert.equal(R.motivoTxt('puente', 'obra'), '');
});
test('las claves de motivo del cliente son las mismas que las de las reglas', () => {
  const m = /d\.motivo in \[([^\]]*)\]/.exec(rules); assert.ok(m, 'las reglas validan el motivo');
  assert.deepEqual(m[1].split(',').map(x => x.trim().replace(/'/g, '')), Object.keys(R.MOTIVOS));
});
test('texto de ayuda por tipo', () => {
  assert.equal(R.ayudaTipo('cierre'), 'El carro del SEI no puede pasar. PERISEI lo evitará al trazar rutas.');
  for (const t of ['puente', 'obstaculo']) assert.equal(R.ayudaTipo(t), 'Se puede pasar con cuidado. Si el carro no pasa, use Impedimento de acceso.');
  for (const t of ['acceso', 'agua', 'otro', 'hospital', 'estacionsei']) assert.equal(R.ayudaTipo(t), '');
});
test('la sugerencia de vencimiento a 30 días solo aplica a cierre por obra', () => {
  assert.equal(R.sugiereVence('cierre', 'obra'), true);
  for (const m of ['puente', 'derrumbe', 'inundacion', 'evento', 'barrera', 'otro', '', undefined]) assert.equal(R.sugiereVence('cierre', m), false, String(m));
  assert.equal(R.sugiereVence('puente', 'obra'), false);
});
test('decisión de dibujo: vigente = marcador (30 animados, el resto quieto); viejo, vencido y otros tipos = capa', () => {
  assert.equal(R.IMP_MAX_ANIM, 30);
  assert.equal(R.impModo('cierre', 'ok', 0), 'anim'); assert.equal(R.impModo('cierre', 'ok', 29), 'anim');
  assert.equal(R.impModo('cierre', 'ok', 30), 'quieto'); assert.equal(R.impModo('cierre', 'ok', 500), 'quieto');
  assert.equal(R.impModo('cierre', 'viejo', 0), 'capa'); assert.equal(R.impModo('cierre', 'vencido', 0), 'capa');
  for (const t of ['puente', 'obstaculo', 'acceso', 'agua', 'otro', 'hospital', 'estacionsei']) assert.equal(R.impModo(t, 'ok', 0), 'capa', t);
  const lista = Array.from({ length: 45 }, () => 'cierre'); let n = 0; const modos = lista.map(t => { const m = R.impModo(t, 'ok', n); if (m !== 'capa') n++; return m; });
  assert.equal(modos.filter(m => m === 'anim').length, 30); assert.equal(modos.filter(m => m === 'quieto').length, 15);
});
test('hover y etiqueta accesible', () => {
  assert.equal(R.impTitulo({ nombre: 'Puente del río', motivo: 'puente' }), 'Impedimento de acceso · Puente averiado o caído · Puente del río');
  assert.equal(R.impTitulo({ nombre: 'Obra', motivo: null }), 'Impedimento de acceso · Obra');
  assert.equal(R.impAria({ nombre: 'Obra', motivo: 'obra' }), 'Impedimento de acceso: Vía cerrada por obra, Obra');
  assert.equal(R.impAria({ nombre: 'Obra' }), 'Impedimento de acceso: Obra');
});
test('index.html: etiqueta nueva con clave intacta, pin triangular y motivo solo con cierre al publicar', () => {
  assert.match(html, /cierre: \{ l: 'Impedimento de acceso', c: '#e5322d' \}/);
  assert.match(html, /cierre:\s+\{ tri: 1, ring: '#e5322d', light: '#ffb000' \}/);
  assert.match(html, /\.\.\.\(et\.value === 'cierre' \? \{ motivo: mo\.value \} : \{\}\)/);
  assert.match(html, /if \(et\.value === 'cierre' && !motivoValido\('cierre', mo\.value\)\) \{ msg\.textContent = 'Elige el motivo\.'/);
  assert.doesNotMatch(html, /Vía cerrada \/ obra'/);
  assert.match(html, /<select id="emo"[^>]*hidden><option value="">Elige el motivo<\/option>/);       // sin motivo preseleccionado
});
test('el dibujo del pin triangular es plano: sin degradados, sombras ni halos', () => {
  const k = html.indexOf('if (def.tri) {'), f = html.slice(k, html.indexOf('return c;', k));
  assert.doesNotMatch(f, /createLinearGradient|createRadialGradient|shadowBlur|shadowColor|globalAlpha|filter/);
});
test('animación solo con transform y opacity; se apaga con prefers-reduced-motion y se pausa con la pestaña oculta', () => {
  const k = html.indexOf('@keyframes impring'), css = html.slice(k, k + 700);
  assert.match(css, /@keyframes impring\{0%\{transform:scale\(\.25\);opacity:\.75\}100%\{transform:scale\(1\);opacity:0\}\}/);
  assert.match(css, /@keyframes imppin\{0%,100%\{transform:scale\(1\)\}50%\{transform:scale\(1\.1\)\}\}/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.imp\.anim \.imp-ring,\.imp\.anim \.imp-pin\{animation:none\}\}/);
  assert.match(css, /\.tabhidden \.imp \.imp-ring[^{]*\{animation-play-state:paused\}/);
});
test('reglas: solo se añadió motivo (lista de campos y condición); nada más', () => {
  assert.match(rules, /hasOnly\(\['tipo', 'nombre', 'nota', 'lat', 'lon', 'verificado', 'vence', 'editor', 'motivo'\]\)/);
  assert.match(rules, /\(!\('motivo' in d\) \|\| \(d\.tipo == 'cierre' && d\.motivo in \[/);
});
