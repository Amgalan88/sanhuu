import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('vercel.json sends the closed-beta security headers', () => {
  const config = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
  const headers = Object.fromEntries(config.headers[0].headers.map((header) => [header.key, header.value]));
  const csp = headers['Content-Security-Policy'];
  assert.equal(config.headers[0].source, '/(.*)');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /https:\/\/evtawdwjlwniwjjimkfh\.supabase\.co/);
  assert.match(csp, /wss:\/\/evtawdwjlwniwjjimkfh\.supabase\.co/);
  assert.match(csp, /https:\/\/fonts\.googleapis\.com/);
  assert.match(csp, /https:\/\/fonts\.gstatic\.com/);
  assert.doesNotMatch(csp, /jsdelivr|cdnjs|unpkg/, 'session-handling code must come from our own site only');
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.match(csp, /https:\/\/www\.youtube\.com/);
  assert.match(csp, /https:\/\/www\.youtube-nocookie\.com/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.match(headers['Strict-Transport-Security'], /max-age=\d+/);
  assert.match(headers['Permissions-Policy'], /camera=\(\)/);
  assert.match(headers['Permissions-Policy'], /microphone=\(\)/);
  assert.match(headers['Permissions-Policy'], /geolocation=\(\)/);
});

test('no third-party CDN code is loaded, and vendored files exist', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const store = readFileSync(join(root, 'js/store.js'), 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src="https?:/);
  assert.doesNotMatch(store, /import\(['"]https?:/);
  for (const [, file] of [...html.matchAll(/src="(vendor\/[^"]+)"/g), ...store.matchAll(/import\('\.\.\/(vendor\/[^']+)'/g)]) {
    assert.ok(readFileSync(join(root, file)).length > 1000, file);
  }
});
