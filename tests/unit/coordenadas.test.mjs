// Parser de coordenadas de "Ubicar" y sus formatos de salida. Las funciones se extraen de index.html (no se modifica).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A, datos } from './aislar.mjs';

const { parseCoord, fmtDec, fmtDMS, fmtDM, fmtAIP, brgTxt, deg3 } = A;
const casi = (r, lat, lon, tol = 2e-6) => { assert.ok(Math.abs(r.lat - lat) <= tol, `lat ${r.lat} vs ${lat}`); assert.ok(Math.abs(r.lon - lon) <= tol, `lon ${r.lon} vs ${lon}`); };

// Coordenadas reales del AIP de SKYP (A 73/26, AD 2.2 y AD 2.12). Los decimales se calculan aquí con aritmética propia.
const dms = (d, m, s) => d + m / 60 + s / 3600;
const ARP = { lat: dms(5, 19, 8.92), lon: -dms(72, 23, 3.22) };       // 051908.92N 0722303.22W
const THR05 = { lat: dms(5, 18, 42.92), lon: -dms(72, 23, 28.32) };    // 051842.92N 0722328.32W
const THR23 = { lat: dms(5, 19, 34.58), lon: -dms(72, 22, 36.77) };    // 051934.58N 0722236.77W

test('SKYP: los valores del AIP en decimal son los esperados (control de las constantes de la prueba)', () => {
  casi(ARP, 5.319144, -72.384228, 1e-6); casi(THR05, 5.311922, -72.3912, 1e-6); casi(THR23, 5.326272, -72.376881, 1e-6);
});

/* ---------- formatos de entrada ---------- */
for (const [nombre, txt, esperado, fmt] of [
  ['compacto AIP, ARP', '051908.92N 0722303.22W', ARP, 'compacto AIP (grados, min y seg)'],
  ['compacto AIP, THR 05', '051842.92N 0722328.32W', THR05, 'compacto AIP (grados, min y seg)'],
  ['compacto AIP, THR 23', '051934.58N 0722236.77W', THR23, 'compacto AIP (grados, min y seg)'],
  ['compacto AIP con coma entre las partes', '051908.92N, 0722303.22W', ARP, 'compacto AIP (grados, min y seg)'],
  ['compacto AIP, grados y minutos (0518.7153N = latitud de THR 05)', '0518.7153N 07223.0537W', { lat: THR05.lat, lon: -(72 + 23.0537 / 60) }, 'compacto AIP (grados y minutos)'],
  ['decimal con signos', '5.319144, -72.384228', ARP, 'grados decimales'],
  ['decimal sin coma, solo espacio', '5.319144 -72.384228', ARP, 'grados decimales'],
  ['decimal con hemisferios detrás', '5.319144 N 72.384228 W', ARP, 'grados decimales'],
  ['decimal con hemisferios delante', 'N 5.319144 W 72.384228', ARP, 'grados decimales'],
  ['decimal con O de oeste', '5.319144N, 72.384228O', ARP, 'grados decimales'],
  ['decimal con palabras', '5.319144 norte 72.384228 oeste', ARP, 'grados decimales'],
  ['coma decimal', '5,319144 -72,384228', ARP, 'grados decimales'],
  ['coma decimal con punto y coma', '5,319144; -72,384228', ARP, 'grados decimales'],
  ['grados, minutos y segundos con símbolos', `5°19'08.92"N 72°23'03.22"W`, ARP, 'grados, minutos y segundos'],
  ['grados, minutos y segundos con espacios', '05 19 08.92 N 072 23 03.22 W', ARP, 'grados, minutos y segundos'],
  ['grados, minutos y segundos con letra delante', 'N 5 19 8.92 W 72 23 3.22', ARP, 'grados, minutos y segundos'],
  ['grados, minutos y segundos con guiones', '5-19-08.92N 72-23-03.22W', ARP, 'grados, minutos y segundos'],
  ['grados y minutos decimales', `5°19.1487'N 72°23.0537'W`, ARP, 'grados y minutos decimales'],
  ['grados y minutos decimales con letra pegada', 'N5 19.1487 W72 23.0537', ARP, 'grados y minutos decimales'],
  ['minúsculas', '5.319144n 72.384228w', ARP, 'grados decimales'],
  ['lon primero con letras', '72.384228 W 5.319144 N', ARP, 'grados decimales'],
]) test(`entrada: ${nombre}`, () => { const r = parseCoord(txt); casi(r, esperado.lat, esperado.lon); assert.equal(r.fmt.lat, fmt); assert.equal(r.fmt.lon, fmt); assert.deepEqual(r.notes, []); });

/* ---------- hemisferios, signo y valores por omisión ---------- */
test('hemisferios S y E', () => { casi(parseCoord('33.8688S 151.2093E'), -33.8688, 151.2093); casi(parseCoord('33°52\'07.7"S 151°12\'33.5"E'), -dms(33, 52, 7.7), dms(151, 12, 33.5)); });
test('O = oeste y W = oeste dan lo mismo', () => { const a = parseCoord('5.3 N 72.3 O'), b = parseCoord('5.3 N 72.3 W'); assert.equal(a.lon, b.lon); assert.ok(a.lon < 0); });
test('letra y signo contradictorios son un error', () => { assert.throws(() => parseCoord('-5.3 N 72 W'), /contradictorio/); });
test('la letra de la latitud en la longitud es un error', () => { assert.throws(() => parseCoord('5.3N 6.3N'), /Las dos partes son latitud/); });
test('par con signos: lo que no lleva signo es positivo', () => { casi(parseCoord('+5.3, +72.3'), 5.3, 72.3); casi(parseCoord('-33.8688, 151.2093'), -33.8688, 151.2093); });

test('sin hemisferio ni signo y sin aeródromo: asume Colombia (N, W) y lo avisa', () => {
  const r = parseCoord('5.319144 72.384228'); casi(r, 5.319144, -72.384228);
  assert.equal(r.notes.length, 1); assert.match(r.notes[0], /latitud N y longitud W \(Colombia\)/);
});
test('sin hemisferio ni signo: asume el del aeródromo cargado', () => {
  let r = parseCoord('4.2 69.9', { lat: -4.19, lon: -69.94 }); casi(r, -4.2, -69.9); assert.match(r.notes[0], /latitud S y longitud W \(igual que el aeródromo cargado\)/);
  r = parseCoord('33.8 151.2', { lat: -33.9, lon: 151.2 }); casi(r, -33.8, 151.2); assert.match(r.notes[0], /latitud S y longitud E/);
  r = parseCoord('5.319144 72.384228', { lat: 5.3, lon: -72.3 }); casi(r, 5.319144, -72.384228); assert.match(r.notes[0], /igual que el aeródromo cargado/);
});
test('con una sola letra, la otra coordenada usa el hemisferio del aeródromo', () => {
  const r = parseCoord('5.3 72.3 W'); casi(r, 5.3, -72.3); assert.match(r.notes[0], /latitud N/);
});
test('compacto AIP sin hemisferio asume el de Colombia', () => { casi(parseCoord('051908.92 0722303.22'), ARP.lat, ARP.lon); });

/* ---------- latitud y longitud invertidas ---------- */
test('si el primer valor supera 90° se lee como longitud y se avisa', () => {
  const r = parseCoord('151.2093, -33.8688'); casi(r, -33.8688, 151.2093); assert.match(r.notes[0], /primer valor no cabe como latitud/);
});
test('con el primer valor ≤ 90° NO se corrige (se lee como latitud)', () => { const r = parseCoord('72.384228 5.319144'); assert.equal(r.lat, 72.384228); });
test('lon antes que lat con letras: se ordena por las letras', () => { casi(parseCoord('72.384228 W, 5.319144 N'), 5.319144, -72.384228); });

/* ---------- bordes del rango ---------- */
test('límites exactos de latitud y longitud', () => {
  casi(parseCoord('90N 180E'), 90, 180); casi(parseCoord('-90, -180'), -90, -180); casi(parseCoord('0, 0'), 0, 0); casi(parseCoord('90S 180W'), -90, -180);
  casi(parseCoord('90, 180'), 90, -180);            // sin letra ni signo la longitud se asume Oeste (Colombia)
});
test('fuera de rango es un error', () => {
  assert.throws(() => parseCoord('91, 200'), /fuera de rango/); assert.throws(() => parseCoord('5.3, 181W'), /fuera de rango/); assert.throws(() => parseCoord('12345, 678'), /fuera de rango/);
  assert.throws(() => parseCoord('90.0001N 10E'), /fuera de rango/); assert.throws(() => parseCoord('10N 180.0001E'), /fuera de rango/);
});
test('minutos o segundos ≥ 60 son un error', () => {
  assert.throws(() => parseCoord('5 60 0 N 72 0 0 W'), /mayores o iguales a 60/); assert.throws(() => parseCoord('5 19 60 N 72 23 3 W'), /mayores o iguales a 60/); assert.throws(() => parseCoord('0560.0N 07223.0W'), /mayores o iguales a 60/);
});

/* ---------- entradas inválidas ---------- */
for (const [txt, patron] of [
  ['', /No hay números/], ['   ', /No hay números/], [undefined, /No hay números/], [null, /No hay números/], ['abc', /No entiendo/], ['hola 5', /No entiendo/], ['5.3', /No pude separar/],
  ['5.3 72.3 1', /No pude separar/], ['5.3;72;1', /más de una coma/], ['5.3 N 72.3 N', /Las dos partes/], ['N S', /No hay números/], ['5.3 N 6.3 E 1.0 W', /más de dos letras/],
  ['5 19 08.92.5 N 72 23 3 W', /./], ['5.5 19 08 N 72 23 3 W', /decimales/], ['5°19.5\'08" N 72 23 3 W', /decimales/], ['5 -19 08 N 72 23 3 W', /Signo en medio/], ['0518.7153N', /No pude separar/], ['1,2,3', /./],
]) test(`entrada inválida: ${JSON.stringify(txt)}`, () => assert.throws(() => parseCoord(txt), patron));
test('compacto con cantidad de dígitos que no corresponde a un formato', () => { assert.throws(() => parseCoord('51908.92N 723N'), /./); assert.throws(() => parseCoord('5190N 7223N'), /./); });
test('ninguna entrada inválida devuelve NaN en vez de un error', () => {
  for (const s of ['5..3, 72', '5.3., 72.3', '.5 .5', '5. 72.', 'N5 W', '--5 -72', '5-72', '+-5, 72', '1e3, 5', 'Infinity, 5', 'NaN NaN']) {
    let r; try { r = parseCoord(s); } catch { continue; }
    assert.ok(Number.isFinite(r.lat) && Number.isFinite(r.lon), `${s} -> ${r.lat}, ${r.lon}`);
  }
});

/* ---------- los 142 pares (ARP y umbrales) de los 46 aeródromos: parser de la app contra las coordenadas del extractor ---------- */
test('las 142 coordenadas del AIP (46 aeródromos) se leen igual que en data/aerodromes.json', () => {
  let n = 0;
  for (const [c, a] of Object.entries(datos.aerodromes)) for (const p of [a.arp, ...a.runways.flatMap(r => r.ends)]) {
    if (!p || !p.raw) continue; n++;
    const r = parseCoord(p.raw); assert.ok(Math.abs(r.lat - p.lat) < 1.5e-6 && Math.abs(r.lon - p.lon) < 1.5e-6, `${c} ${p.raw}`);
    assert.deepEqual(r.notes, [], `${c} ${p.raw}: no debe pedir hemisferio`);
  }
  assert.equal(n, 142);
});

/* ---------- ida y vuelta con los formatos de salida ---------- */
test('formatos de salida para el ARP de SKYP', () => {
  assert.equal(fmtDec(ARP.lat, ARP.lon), '5.319144, -72.384228');
  assert.equal(fmtDMS(ARP.lat, ARP.lon), `05°19'08.9"N 072°23'03.2"W`);
  assert.equal(fmtDM(ARP.lat, ARP.lon), `05°19.149'N 072°23.054'W`);
  assert.equal(fmtAIP(ARP.lat, ARP.lon), '051908.92N 0722303.22W');
  assert.equal(fmtAIP(THR05.lat, THR05.lon), '051842.92N 0722328.32W');
});
test('fmtAIP devuelve exactamente el texto del AIP de los 46 aeródromos (ida y vuelta)', () => {
  let mal = [];
  for (const [c, a] of Object.entries(datos.aerodromes)) for (const p of [a.arp, ...a.runways.flatMap(r => r.ends)]) {
    if (!p || !p.raw) continue; const [la, lo] = p.raw.split(' '), r = parseCoord(p.raw), s = fmtAIP(r.lat, r.lon).split(' ');
    if (s[0] !== la || s[1] !== lo) mal.push(`${c}: ${p.raw} -> ${s.join(' ')}`);
  }
  assert.deepEqual(mal, []);
});
test('el segundo nunca llega a 60 al redondear (59.96″, 59.9996′)', () => {
  assert.equal(fmtDMS(5 + 59 / 60 + 59.96 / 3600, -(72 + 59 / 60 + 59.96 / 3600)), `06°00'00.0"N 073°00'00.0"W`);
  assert.match(fmtDM(5 + 59.9996 / 60, -(72 + 59.9996 / 60)), /^06°00\.000'N 073°00\.000'W$/);
  assert.equal(fmtAIP(5 + 59 / 60 + 59.999 / 3600, -(72 + 59 / 60 + 59.999 / 3600)), '060000.00N 0730000.00W');
});
test('ida y vuelta: lo que sale de fmtDMS/fmtDM/fmtAIP/fmtDec se vuelve a leer igual', () => {
  let s = 12345;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 500; i++) {
    const lat = (rnd() * 2 - 1) * 90, lon = (rnd() * 2 - 1) * 180;
    for (const [f, tol] of [[fmtDec, 6e-7], [fmtDMS, 2e-5], [fmtDM, 2e-5], [fmtAIP, 3e-6]]) {
      if (f === fmtDec && lat >= 0 && lon >= 0) continue;      // "35.0, 139.0" sin signo ni letra se lee con hemisferio asumido (ver tests de omisión)
      const r = parseCoord(f(lat, lon)); casi(r, lat, lon, tol);
    }
  }
});

/* ---------- rumbos ---------- */
test('deg3 y brgTxt: tres cifras, 360 → 000 y variación Oeste positiva', () => {
  assert.equal(deg3(0), '000°'); assert.equal(deg3(359.6), '000°'); assert.equal(deg3(-0.4), '000°'); assert.equal(deg3(5), '005°'); assert.equal(deg3(724), '004°');
  assert.equal(brgTxt(90, 10.2), '100° M (090° V)'); assert.equal(brgTxt(224.4, 10.2), '235° M (224° V)'); assert.equal(brgTxt(355, 10), '005° M (355° V)'); assert.equal(brgTxt(5, -10), '355° M (005° V)');
  assert.equal(brgTxt(90, null), '090° V');
});
