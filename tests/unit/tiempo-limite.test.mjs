// H-04 y H-06 (lo que quedaba abierto): tiempo límite en la carga de teselas de elevación, de data/aerodromes.json y del buscador de estación.
// Al vencer se trata como fallo pasajero: no se guarda y el siguiente intento vuelve a pedir. El plazo real es 20 s; aquí se acorta (plazoMs).
// Cada prueba compite con un reloj de 3 s: sin el arreglo la petición colgada nunca termina y la prueba falla por tiempo.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { cargarDatos, datos } from './aislar.mjs';
import { cargarTeselas } from './aislar-carga.mjs';

const PLAZO = 60;
// El tope de node:test no basta: una promesa colgada deja vacío el ciclo de eventos y cancela TODAS las pruebas. Cada una compite con un reloj propio.
const prueba = (nombre, f) => test(nombre, async () => { let t; try { await Promise.race([f(), new Promise((_, rej) => { t = setTimeout(() => rej(new Error('colgado: sin terminar en 3 s')), 3000); })]); } finally { clearTimeout(t); } });
const abortable = (o, extra) => new Promise((_, rej) => { if (o && o.signal) o.signal.addEventListener('abort', () => rej(Object.assign(new Error('abortado'), { name: 'AbortError' }))); });
const colgado = () => (u, o) => abortable(o);                       // no responde nunca; solo se corta si la app aborta
const cuerpoColgado = () => async (u, o) => ({ ok: true, blob: () => abortable(o), json: () => abortable(o) });   // responde la cabecera y se cuelga leyendo el cuerpo
const buena = (cuenta = { n: 0 }) => async () => { cuenta.n++; return { ok: true, blob: async () => ({ blob: true }), json: async () => datos }; };

/* ---------- teselas de elevación ---------- */
prueba('tesela: fetch que no responde → null en el plazo y NO se guarda', async () => {
  const T = cargarTeselas({ fetch: colgado(), plazoMs: PLAZO });
  assert.equal(await T.loadTile(12, 1, 1), null);
  assert.equal(T.tileCache.has('12/1/1'), false);
});
prueba('tesela: se cuelga leyendo el cuerpo → null en el plazo y no se guarda', async () => {
  const T = cargarTeselas({ fetch: cuerpoColgado(), plazoMs: PLAZO });
  assert.equal(await T.loadTile(12, 1, 2), null);
  assert.equal(T.tileCache.has('12/1/2'), false);
});
prueba('tesela: fallo por tiempo seguido de éxito → el segundo intento vuelve a pedir y guarda', async () => {
  let llamada = 0, cuenta = { n: 0 };
  const T = cargarTeselas({ plazoMs: PLAZO, fetch: (u, o) => (++llamada === 1 ? abortable(o) : buena(cuenta)()) });
  assert.equal(await T.loadTile(12, 3, 3), null);
  assert.deepEqual(await T.loadTile(12, 3, 3), { bitmap: true });
  assert.equal(llamada, 2);
  await T.loadTile(12, 3, 3); assert.equal(llamada, 2, 'el éxito sí queda en caché');
});
prueba('tesela con red normal: una sola petición, pasa un AbortSignal y comparte la promesa', async () => {
  let n = 0, sig = null;
  const T = cargarTeselas({ plazoMs: PLAZO, fetch: async (u, o) => { n++; sig = o && o.signal; return { ok: true, blob: async () => ({}) }; } });
  const [a, b] = await Promise.all([T.loadTile(12, 5, 5), T.loadTile(12, 5, 5)]);
  assert.deepEqual(a, { bitmap: true }); assert.equal(a, b); assert.equal(n, 1); assert.ok(sig && typeof sig.aborted === 'boolean');
});
prueba('tesela: respuesta no OK sigue siendo null y no se guarda', async () => {
  const T = cargarTeselas({ plazoMs: PLAZO, fetch: async () => ({ ok: false, status: 503 }) });
  assert.equal(await T.loadTile(12, 6, 6), null); assert.equal(T.tileCache.has('12/6/6'), false);
});

/* ---------- data/aerodromes.json (loadAIP) ---------- */
prueba('loadAIP: fetch que no responde → null en el plazo y el siguiente intento reintenta', async () => {
  let n = 0;
  const G = cargarDatos({ plazoMs: PLAZO, fetch: (u, o) => (++n === 1 ? abortable(o) : buena()()) });
  assert.equal(await G.loadAIP(), null);
  const j = await G.loadAIP(); assert.ok(j && j.aerodromes && j.aerodromes.SKYP); assert.equal(n, 2);
});
prueba('loadAIP: se cuelga leyendo el JSON → null y reintenta', async () => {
  let n = 0;
  const G = cargarDatos({ plazoMs: PLAZO, fetch: (u, o) => (++n === 1 ? cuerpoColgado()(u, o) : buena()()) });
  assert.equal(await G.loadAIP(), null);
  assert.ok((await G.loadAIP()).aerodromes); assert.equal(n, 2);
});
prueba('loadAIP con red normal: una petición, el éxito se guarda', async () => {
  const c = { n: 0 }, G = cargarDatos({ plazoMs: PLAZO, fetch: buena(c) });
  const a = await G.loadAIP(), b = await G.loadAIP(); assert.equal(a, b); assert.equal(c.n, 1);
});
prueba('loadAIP: respuesta no OK → null y reintenta', async () => {
  let n = 0;
  const G = cargarDatos({ plazoMs: PLAZO, fetch: async () => (++n === 1 ? { ok: false, status: 500 } : { ok: true, json: async () => datos }) });
  assert.equal(await G.loadAIP(), null); assert.ok((await G.loadAIP()).aerodromes);
});

/* ---------- picker.js ---------- */
const pk = readFileSync(new URL('../../picker.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i0 = pk.indexOf('let listP = null;'), i1 = pk.indexOf('const search = ');
if (i0 < 0 || i1 < 0) throw new Error('No se encontró el bloque load de picker.js');
function cargarPicker(fetchFn) {
  const bloque = pk.slice(i0, i1).replace('20000', String(PLAZO));
  return new Function('fetch', 'norm', 'DEPT', `${bloque}\nreturn { load, estado: () => listP };`)(fetchFn, s => String(s || '').toLowerCase(), {});
}
prueba('picker: fetch que no responde → lista vacía en el plazo y no queda guardada', async () => {
  let n = 0; const P = cargarPicker((u, o) => (++n === 1 ? abortable(o) : buena()()));
  assert.deepEqual(await P.load(), []); assert.equal(P.estado(), null);
  assert.ok((await P.load()).length >= 40); assert.equal(n, 2);
});
prueba('picker: fallo seguido de éxito (respuesta no OK, luego bien) → el segundo intento trae la lista', async () => {
  let n = 0; const P = cargarPicker(async () => (++n === 1 ? { ok: false } : { ok: true, json: async () => datos }));
  assert.deepEqual(await P.load(), []);
  assert.ok((await P.load()).length >= 40);
});
prueba('picker: error de red (fetch lanza) → lista vacía y reintenta', async () => {
  let n = 0; const P = cargarPicker(async () => { if (++n === 1) throw new TypeError('Failed to fetch'); return { ok: true, json: async () => datos }; });
  assert.deepEqual(await P.load(), []); assert.ok((await P.load()).length >= 40);
});
prueba('picker con red normal: una petición y el éxito se guarda', async () => {
  const c = { n: 0 }; const P = cargarPicker(buena(c));
  const a = await P.load(), b = await P.load(); assert.equal(a, b); assert.equal(c.n, 1); assert.ok(a.length >= 40);
});
