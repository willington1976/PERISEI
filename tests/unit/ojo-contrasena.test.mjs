// Ojito de la contraseña del acceso: lógica (extraída de index.html entre /*EYE-START*/ y /*EYE-END*/) probada con un DOM mínimo, más el marcado.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const codigo = html.slice(html.indexOf('/*EYE-START*/'), html.indexOf('/*EYE-END*/'));
const ojoContrasena = new Function(`${codigo}\nreturn ojoContrasena;`)();

/* DOM mínimo: una tarjeta con dos campos de contraseña, cada uno con su botón. */
function montar() {
  const oyentes = {};
  const campo = (id) => {
    const inp = { id, type: 'password', value: 'Secreta123', selectionStart: 4, selectionEnd: 4, setSelectionRange(a, z) { this.selectionStart = a; this.selectionEnd = z; this.llamadasSel = (this.llamadasSel || 0) + 1; }, parentNode: null };
    const uso = { a: { href: '#i-eye' }, setAttribute(k, v) { this.a[k] = v; }, getAttribute(k) { return this.a[k]; } };
    const btn = { type: 'button', a: { 'aria-pressed': 'false', 'aria-label': 'Mostrar contraseña' }, setAttribute(k, v) { this.a[k] = v; }, getAttribute(k) { return this.a[k]; }, querySelector: () => uso, uso, parentNode: null };
    btn.closest = s => s === '.g-eye' ? btn : null;
    const lab = { querySelector: s => s === 'input' ? inp : null }; inp.parentNode = lab; btn.parentNode = lab;
    return { inp, btn };
  };
  const campos = [campo('lg-pass'), campo('rg-pass')];
  const gate = {
    querySelectorAll: s => s === '.g-eye' ? campos.map(c => c.btn) : [],
    addEventListener(t, f, cap) { (oyentes[t] ||= []).push({ f, cap }); },
  };
  let observador = null;
  class Obs { constructor(cb) { this.cb = cb; observador = this; } observe(el, o) { this.o = o; } }
  ojoContrasena(gate, Obs);
  const disparar = (t, e) => (oyentes[t] || []).forEach(x => x.f(e));
  const clic = (c) => { const e = { target: c.btn, prevenido: false, preventDefault() { this.prevenido = true; } }; disparar('click', e); return e; };
  return { campos, disparar, clic, observador: () => observador, oyentes };
}

test('la contraseña arranca oculta', () => {
  const m = montar();
  for (const c of m.campos) { assert.equal(c.inp.type, 'password'); assert.equal(c.btn.getAttribute('aria-pressed'), 'false'); assert.equal(c.btn.getAttribute('aria-label'), 'Mostrar contraseña'); }
});

test('al pulsar alterna type, aria-label, aria-pressed y el ícono; al pulsar de nuevo vuelve a oculta', () => {
  const m = montar(), c = m.campos[0];
  m.clic(c);
  assert.equal(c.inp.type, 'text'); assert.equal(c.btn.getAttribute('aria-pressed'), 'true'); assert.equal(c.btn.getAttribute('aria-label'), 'Ocultar contraseña'); assert.equal(c.btn.uso.getAttribute('href'), '#i-eye-off');
  m.clic(c);
  assert.equal(c.inp.type, 'password'); assert.equal(c.btn.getAttribute('aria-pressed'), 'false'); assert.equal(c.btn.getAttribute('aria-label'), 'Mostrar contraseña'); assert.equal(c.btn.uso.getAttribute('href'), '#i-eye');
});

test('alterna solo el campo de su botón y no pierde el texto ni la posición del cursor', () => {
  const m = montar(), [a, b] = m.campos;
  a.inp.selectionStart = 2; a.inp.selectionEnd = 6;
  m.clic(a);
  assert.equal(b.inp.type, 'password');
  assert.equal(a.inp.value, 'Secreta123'); assert.deepEqual([a.inp.selectionStart, a.inp.selectionEnd], [2, 6]); assert.ok(a.inp.llamadasSel >= 1);
});

test('el clic se cancela y el botón es type="button": no envía el formulario', () => {
  const m = montar();
  assert.equal(m.clic(m.campos[0]).prevenido, true);
  assert.equal(m.campos[0].btn.type, 'button');
  assert.match(html, /<button class="g-eye" type="button"/);
  assert.ok(!/<button class="g-eye"(?! type="button")/.test(html));
});

test('el mousedown sobre el ojito se cancela para que el campo no pierda el foco; sobre otra cosa no interfiere', () => {
  const m = montar(); const e = { target: m.campos[0].btn, prevenido: false, preventDefault() { this.prevenido = true; } };
  m.disparar('mousedown', e); assert.equal(e.prevenido, true);
  const otro = { target: { closest: () => null }, prevenido: false, preventDefault() { this.prevenido = true; } };
  m.disparar('mousedown', otro); assert.equal(otro.prevenido, false);
});

test('al cambiar de tarjeta (data-form / data-view) todas vuelven a oculta', () => {
  const m = montar(); m.clic(m.campos[0]); m.clic(m.campos[1]);
  assert.deepEqual(m.campos.map(c => c.inp.type), ['text', 'text']);
  assert.deepEqual(m.observador().o, { attributes: true, attributeFilter: ['data-form', 'data-view'] });
  m.observador().cb();                                                                    // lo que hace el MutationObserver al cambiar de tarjeta
  assert.deepEqual(m.campos.map(c => c.inp.type), ['password', 'password']);
  assert.deepEqual(m.campos.map(c => c.btn.getAttribute('aria-pressed')), ['false', 'false']);
});

test('al enviar cualquier formulario (fase de captura, antes que auth.js) todas vuelven a oculta', () => {
  const m = montar(); m.clic(m.campos[0]);
  assert.ok(m.oyentes.submit.some(x => x.cap === true));
  m.disparar('submit', {}); assert.equal(m.campos[0].inp.type, 'password');
});

test('el marcado: un ojito en cada campo de contraseña, con el mismo autocomplete de antes', () => {
  for (const [id, ac] of [['lg-pass', 'current-password'], ['rg-pass', 'new-password'], ['rg-pass2', 'new-password']]) {
    const re = new RegExp(`<input id="${id}" type="password" autocomplete="${ac}"[^>]*>(<button class="g-eye" type="button" aria-label="Mostrar contraseña" aria-pressed="false"><svg class="ic" aria-hidden="true"><use href="#i-eye"/></svg></button>)</label>`);
    assert.match(html, re, id);
  }
  assert.equal((html.match(/<input [^>]*type="password"/g) || []).length, 3);                          // no hay otros campos de contraseña sin ojito
  assert.equal((html.match(/class="g-eye"/g) || []).length, 3);
});

test('CSS: 36 px en escritorio, 44 px en móvil o táctil, foco visible; los símbolos existen', () => {
  assert.match(html, /\.g-eye\{flex:none;[^}]*width:36px;height:36px/);
  assert.match(html, /@media\(max-width:700px\),\(pointer:coarse\)\{\.g-eye\{width:44px;height:44px/);
  assert.match(html, /#gate :focus-visible\{outline:3px solid var\(--g-or\)/);
  assert.match(html, /<symbol id="i-eye" /); assert.match(html, /<symbol id="i-eye-off" /);
});
