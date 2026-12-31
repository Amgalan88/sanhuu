// Анхны заавар: байрлал, алхмууд, нэг удаа гарах тэмдэг.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STEPS, bubbleTop, markTourSeen, tourSeen } from '../js/tour.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the explanation sits below the spot, else above it, else inside the screen', () => {
  assert.equal(bubbleTop({ top: 100, bottom: 200 }, 150, 800), 214);
  assert.equal(bubbleTop({ top: 600, bottom: 780 }, 150, 800), 436);
  const tall = bubbleTop({ top: 20, bottom: 560 }, 200, 568);
  assert.ok(tall >= 0 && tall + 200 <= 568);
});

test('every step points at something that exists in the page', () => {
  for (const { on } of STEPS) {
    for (const s of on) {
      for (const token of s.match(/#[\w-]+|\.[\w-]+|\[[^\]]+\]/g)) {
        const found = token[0] === '#' ? html.includes(`id="${token.slice(1)}"`)
          : token[0] === '.' ? new RegExp(`class="[^"]*\\b${token.slice(1)}\\b`).test(html)
          : html.includes(token.slice(1, -1));
        assert.ok(found, `${s}: ${token}`);
      }
    }
  }
});

test('the tour shows by itself once, and never when that cannot be remembered', () => {
  const data = {};
  const storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  assert.equal(tourSeen(storage), false);
  markTourSeen(storage);
  assert.equal(tourSeen(storage), true);
  const blocked = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  markTourSeen(blocked);
  assert.equal(tourSeen(blocked), true);
});
