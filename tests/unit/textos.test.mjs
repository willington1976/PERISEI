// Textos de la interfaz corregidos por la auditoría de diseño (D-13, D-15) y su estado.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('D-15: los tres campos de correo usan un ejemplo genérico y no un nombre real', () => {
  for (const id of ['lg-mail', 'rg-mail', 'rc-mail']) assert.match(html, new RegExp(`id="${id}"[^>]*placeholder="nombre\.apellido@aerocivil\.gov\.co"`));
  assert.ok(!/willington.pena/i.test(html));
});
