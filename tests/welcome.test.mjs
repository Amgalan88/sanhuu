import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { isKnownDevice, rememberDevice, renderWelcome, welcomeAllowed, welcomePrice } from '../js/welcome.js';

const during = Date.parse('2027-01-10T12:00:00+08:00');
const after = Date.parse('2027-02-02T12:00:00+08:00');

test('the introduction is only for a new visitor', () => {
  const fresh = { mode: 'supabase', known: false, invited: false, returning: false };
  assert.equal(welcomeAllowed(fresh), true);
  assert.equal(welcomeAllowed({ ...fresh, known: true }), false);
  assert.equal(welcomeAllowed({ ...fresh, invited: true }), false, 'an invited person goes straight to joining');
  assert.equal(welcomeAllowed({ ...fresh, returning: true }), false, 'back from payment');
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  assert.equal(isKnownDevice(storage), false);
  rememberDevice(storage);
  assert.equal(isKnownDevice(storage), true);
});

test('price and discount follow the server and the end date', () => {
  assert.match(welcomePrice({ enabled: true, price: 9999 }, during), /−50%.*9,999₮/);
  assert.doesNotMatch(welcomePrice({ enabled: true, price: 9999 }, after), /хямдрал/i);
  assert.equal(welcomePrice({ enabled: false, price: 9999 }, during), '');
});

test('the page states costs up front and its pictures exist', () => {
  const html = renderWelcome();
  assert.match(html, /150₮/);
  assert.match(html, /Төлбөр буцаагдахгүй/);
  assert.match(html, /нэр, дүн жишээ/);
  for (const [, src] of html.matchAll(/src="([^"]+)"/g)) assert.ok(existsSync(new URL(`../${src}`, import.meta.url)), src);
});
