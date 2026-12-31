// Өрхийн өөрөө нэмсэн данс, төрөл: мөнгө алга болохгүй, хассан ч хуучин гүйлгээ хэвээр,
// нэр нь код болж ажиллахгүй. Дэлгэцийн алхмыг демо горимд (сүлжээгүй) дарж үзнэ.

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACCOUNTS, SAVING_KEYS, EXPENSE_CATEGORIES, INCOME_SOURCES, DEFAULT_ALLOC, applyCustomItems, applyIncomeTypes, activeOf,
  buildLedger, incomeSplits, cleanAlloc, splitByPct, directAlloc, directAccount, expenseAccount, accountOf, categoryOf, sourceOf, ruleFor, withRule,
} from '../js/finance.js';
import { newItemKey, itemError, archiveAccountError, ITEM_ICONS, MAX_ACCOUNTS } from '../js/items.js';
import { categoryColor, CATEGORY_PALETTE } from '../js/category-colors.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CAR = 'c_carcar01';
const KID = 'c_kidkid01';
const items = [
  { kind: 'account', key: KID, name: 'Хүүхдийн сан', emoji: '🧒', created_at: '2026-02-01' },
  { kind: 'account', key: CAR, name: 'Машин', emoji: '🚗', created_at: '2026-01-01' },
  { kind: 'category', key: 'c_coffee01', name: 'Кофе', emoji: '☕', created_at: '2026-01-01' },
];
const inc = (id, date, amount, extra = {}) => ({ id, date, amount, source: 'salary', created_at: `${date}T00:00:00Z`, ...extra });

afterEach(() => { applyCustomItems([]); applyIncomeTypes([]); });

test('нэмсэн данс, төрөл жагсаалтад орно, "Бусад" сүүлд, анхны хувь хэвээр', () => {
  applyCustomItems(items);
  applyIncomeTypes([{ key: 'c_rent0001', name: 'Түрээс', emoji: '🏠', alloc: { [CAR]: 100 } }]);
  assert.deepEqual(ACCOUNTS.map((a) => a.key), ['household', 'goal', 'risk', CAR, KID]);
  assert.deepEqual(SAVING_KEYS, ['goal', 'risk', CAR, KID]);
  assert.deepEqual(DEFAULT_ALLOC, { household: 60, goal: 20, risk: 20, [CAR]: 0, [KID]: 0 });
  assert.equal(EXPENSE_CATEGORIES.at(-1).key, 'other');
  assert.equal(INCOME_SOURCES.at(-1).key, 'other');
  assert.equal(categoryOf('c_coffee01').name, 'Кофе');
  assert.equal(sourceOf('c_rent0001').alloc[CAR], 100);
  assert.equal(accountOf(CAR).from, 'Машин данснаас');
  assert.equal(accountOf(KID).from, 'Хүүхдийн сангаас');
  assert.equal(accountOf(KID).to, 'Хүүхдийн санд');
  applyCustomItems([]);
  assert.equal(ACCOUNTS.length, 3);
  assert.equal(EXPENSE_CATEGORIES.length, 7);
});

test('нэмсэн данстай ч мөнгө нэг төгрөг алга болохгүй, даалгавар дэвтэртэй тэнцэнэ', () => {
  applyCustomItems(items);
  for (const alloc of [
    { household: 50, goal: 20, risk: 10, [CAR]: 15, [KID]: 5 }, { household: 0, [CAR]: 33, [KID]: 67 },
    { household: 100 }, { household: 90, [CAR]: 10 }, { household: 60, goal: 20, risk: 20 },
  ]) {
    const rules = withRule([], '2026-01', cleanAlloc(alloc));
    for (const target of [4_000_000, 1_234_567]) {
      const incomes = [inc('a', '2026-11-01', 999_999), inc('b', '2026-11-02', 3_333_331), inc('d', '2026-11-03', 50_001, { alloc: directAlloc(CAR) })];
      const [m] = buildLedger(incomes, [], { target, rules });
      const splits = Object.values(incomeSplits(incomes, target, rules));
      assert.equal(ACCOUNTS.reduce((s, a) => s + m.alloc[a.key], 0), 999_999 + 3_333_331 + 50_001);
      for (const a of ACCOUNTS) assert.equal(splits.reduce((s, x) => s + x[a.key], 0), m.alloc[a.key], a.key);
      if (!alloc[KID]) assert.equal(m.alloc[KID], 0);
    }
  }
  assert.equal(Object.values(splitByPct(100_001, { [CAR]: 50, [KID]: 50 })).reduce((x, y) => x + y, 0), 100_001);
});

test('нэмсэн данс хуримтлагдаж, зөвхөн өөрийн зарлагаар хасагдана; хассан ч дүн, нэр хэвээр', () => {
  const run = () => buildLedger(
    [inc('a', '2026-10-01', 300_000, { alloc: directAlloc(CAR) }), inc('b', '2026-11-01', 1_000_000)],
    [{ date: '2026-11-05', amount: 120_000, category: 'other', account: CAR }], { target: 4_000_000 },
  );
  applyCustomItems(items);
  const before = run();
  assert.equal(before[0].balances[CAR], 300_000);
  assert.equal(before[1].balances[CAR], 180_000);
  assert.equal(before[1].householdLeft, 600_000);
  assert.equal(before[1].withdrawn[CAR], 120_000);
  applyCustomItems(items.map((x) => ({ ...x, archived: true })));
  assert.deepEqual(run(), before);
  assert.equal(directAccount({ alloc: directAlloc(CAR) }), CAR);
  assert.equal(expenseAccount({ account: CAR }), CAR);
  assert.equal(categoryOf('c_coffee01').name, 'Кофе');
  assert.equal(activeOf(ACCOUNTS).length, 3);
});

test('хуучин дүрмийн мөр (3 данс) нэмсэн данстай хамт хүчинтэй хэвээр', () => {
  const rules = [{ from: '2026-11', household: 50, goal: 30, risk: 20 }];
  applyCustomItems(items);
  assert.deepEqual(ruleFor('2026-12', rules), { household: 50, goal: 30, risk: 20, [CAR]: 0, [KID]: 0 });
  assert.equal(ruleFor('2026-10', rules).household, 60);
});

test('буруу мөр, хортой icon-ыг авахгүй', () => {
  applyCustomItems([
    { kind: 'account', key: 'goal', name: 'Хуурамч', emoji: '🎯' }, { kind: 'account', key: 'c_"><img x', name: 'x', emoji: '🚗' },
    { kind: 'category', key: 'c_aaaaaaaa', name: '  ', emoji: '☕' }, { kind: 'category', key: 'c_bbbbbbbb', name: 'Ок', emoji: '<img src=x>' },
  ]);
  assert.equal(ACCOUNTS.length, 3);
  assert.equal(EXPENSE_CATEGORIES.length, 8);
  assert.equal(categoryOf('c_bbbbbbbb').emoji, '🧺');
});

test('нэр, тооны хязгаар ба дансыг хасах нөхцөл', () => {
  applyCustomItems(items);
  assert.match(newItemKey(), /^c_[a-z0-9]{8}$/);
  assert.match(itemError('account', { key: newItemKey(), name: '  ' }), /Нэрээ/);
  assert.match(itemError('account', { key: newItemKey(), name: 'машин' }), /аль хэдийн/);
  assert.equal(itemError('account', { key: CAR, name: 'Машин' }), null);
  assert.equal(itemError('category', { key: newItemKey(), name: 'Машин' }), null);
  assert.match(archiveAccountError(CAR, { balance: 5, rules: [], month: '2026-12' }), /мөнгө байна/);
  assert.match(archiveAccountError(CAR, { balance: 0, rules: [{ from: '2027-01', household: 90, [CAR]: 10 }], month: '2026-12' }), /хуваарилалтад/);
  assert.equal(archiveAccountError(CAR, { balance: 0, rules: [], month: '2026-12' }), null);
  applyCustomItems(Array.from({ length: MAX_ACCOUNTS }, (_, i) => ({ kind: 'account', key: `c_aaaaaaa${i}`, name: `Д${i}`, emoji: '🚗' })));
  assert.match(itemError('account', { key: newItemKey(), name: 'Дахиад' }), /хүртэл/);
  for (const list of Object.values(ITEM_ICONS)) assert.equal(new Set(list).size, list.length, 'давхардсан icon');
  for (const theme of Object.keys(CATEGORY_PALETTE)) assert.ok(Object.values(CATEGORY_PALETTE[theme]).includes(categoryColor('c_coffee01', theme)));
});

test('дэлгэц: зарлагын төрөл, данс нэмээд шууд ашиглана; нэр нь код болж ажиллахгүй', async () => {
  const chrome = ['CHROME_PATH', 'CHROMIUM_PATH'].map((k) => process.env[k])
    .concat('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/opt/pw-browsers/chromium').find((p) => p && existsSync(p));
  assert.ok(chrome, 'Chrome is required');
  const { default: puppeteer } = await import('puppeteer-core');
  const server = await startServer();
  const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const errors = [];
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => { try { localStorage.setItem('sanhuu-tour', '1'); } catch { /* about:blank */ } }); // заавар товчнуудыг халхлахгүй
    await page.setViewport({ width: 390, height: 844 });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      if (!r.url().startsWith('http') || r.url().startsWith(server.url)) r.continue().catch(() => {});
      else r.abort().catch(() => {});
    });
    await page.goto(server.url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#login button', { visible: true });
    await page.click('#login button');
    await page.waitForFunction(() => !document.querySelector('#app').hidden);
    const tap = (sel) => page.$eval(sel, (el) => el.click());
    const text = (sel) => page.$eval(sel, (el) => el.textContent.replace(/\s+/g, ' '));
    const evil = '<img src=x onerror=window.__x=1>';

    // Дүнгээ бичсэн хэвээр төрөл нэмэхэд бичсэн нь алдагдахгүй, шинэ нь сонгогдоно
    await page.type('#amount', '7000');
    await tap('#cats [data-new-item="category"]');
    await tap('#item-save');
    assert.match(await text('#item-error'), /Нэрээ/);
    await page.type('#item-name', evil);
    await tap('#item-icons [data-item-icon="🎬"]');
    await tap('#item-save');
    await page.waitForFunction(() => !document.querySelector('#item-sheet').open);
    assert.equal(await page.$eval('#amount', (el) => el.value), '7,000');
    assert.ok((await text('#cats [aria-pressed="true"]')).includes('🎬'));
    await tap('#save');
    await page.waitForFunction(() => document.querySelector('#txs').textContent.includes('7,000'));
    assert.ok((await text('#txs')).includes(evil));

    // Данс нэмэхэд хувь асууна
    await tap('.tabbar [data-go="more"]');
    await tap('#rules [data-new-item="account"]');
    await page.type('#item-name', 'Машин');
    await tap('#item-icons [data-item-icon="🚗"]');
    await tap('#item-save');
    await page.waitForFunction(() => document.querySelector('#type-sheet').open);
    assert.match(await text('#rule-lead'), /Машин.*нэмэгдлээ/);
    const key = await page.$$eval('#type-pcts [data-pct]', (els) => els.at(-1).dataset.pct);
    assert.match(key, /^c_/);
    await tap('[data-pct-step="household:-5"]'); await tap('[data-pct-step="household:-5"]');
    await tap(`[data-pct-step="${key}:5"]`); await tap(`[data-pct-step="${key}:5"]`);
    await tap('#type-save');
    await page.waitForFunction(() => !document.querySelector('#type-sheet').open);
    assert.match(await text('#sum-rules'), /50 \/ 20 \/ 20 \/ 10/);
    // Хувийн цонхноос данс нэмэхэд бичиж байсан хувь алдагдахгүй
    await tap('#rules [data-edit-rule]');
    await tap('[data-pct-step="household:-5"]');
    await tap('#rule-add');
    await page.type('#item-name', 'Аялал');
    await tap('#item-save');
    await page.waitForFunction(() => !document.querySelector('#item-sheet').open);
    assert.equal(await page.$eval('#type-sheet', (el) => el.open), true);
    assert.equal(await page.$eval('[data-pct="household"]', (el) => el.value), '45');
    assert.match(await text('#rule-lead'), /Аялал.*нэмэгдлээ/);
    await tap('#type-sheet [data-close]');
    assert.match(await text('#rules'), /Аялал ?0%/);
    // Хуваарилалтад орсон дансыг хасуулахгүй
    await tap(`[data-edit-item="account:${key}"]`);
    await tap('#item-remove');
    await page.waitForFunction(() => document.querySelector('#item-error').textContent);
    assert.match(await text('#item-error'), /хуваарилалтад/);
    await tap('#item-sheet [data-close]');

    // Орлого шинэ дансандаа хуваагдана
    await tap('.tabbar [data-go="home"]');
    await tap('#quick [data-kind="income"]');
    await page.type('#amount', '1000000');
    assert.match(await text('#split'), /Машин 10% ?100,000₮/);
    assert.equal(await page.$eval('#save', (el) => el.getBoundingClientRect().bottom <= innerHeight), true, 'Хадгалах товч дэлгэцээс гарсан');
    await tap('#save');
    await page.waitForSelector('.cel-ok');
    await tap('.cel-ok');
    await page.waitForFunction(() => document.querySelector('#task-sheet').open);
    assert.match(await text('#task-sheet'), /Машин ?100,000₮/);

    // Орлогын шинэ төрөл
    await tap('#task-sheet [data-close]');
    await tap('.tabbar [data-go="more"]');
    await tap('#income-types [data-new-item="source"]');
    await page.type('#type-name', 'Түрээс');
    await tap('#type-save');
    await page.waitForFunction(() => document.querySelector('#income-types').textContent.includes('Түрээс'));
    // Хасаад сэргээнэ
    const cat = await page.$eval('#my-cats [data-edit-item]', (el) => el.dataset.editItem);
    await tap('#my-cats [data-edit-item]');
    await tap('#item-remove');
    await page.waitForSelector(`[data-restore-item="${cat}"]`);
    assert.ok((await text('#txs')).includes('🎬'), 'хассан төрлийн хуучин гүйлгээ icon-оо алдсан');
    await tap(`[data-restore-item="${cat}"]`);
    await page.waitForSelector(`[data-edit-item="${cat}"]`);
    assert.equal(await page.evaluate(() => window.__x), undefined, 'нэр нь код болж ажилласан');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});

async function startServer() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/\/$/, '/index.html');
    const file = join(ROOT, path);
    if (path === '/js/config.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end("export const SUPABASE_URL='';export const SUPABASE_ANON_KEY='';export const VAPID_PUBLIC_KEY='';");
    } else if (file.startsWith(ROOT) && existsSync(file) && statSync(file).isFile()) {
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
      res.end(readFileSync(file));
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  server.url = `http://127.0.0.1:${server.address().port}/`;
  return server;
}
