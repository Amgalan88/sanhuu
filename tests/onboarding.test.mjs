// Шинэ хүн: утас → Verify.MN баталгаа → өрхийн нэр, дараа нь нүүр дээрх маягт.
// Supabase клиентийг mock-оор солино. Прод руу хандахгүй.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const USER = 'd0000000-0000-4000-8000-0000000000d1';
const HH = 'e0000000-0000-4000-8000-0000000000e1';

test('an invited person opens the link, signs up, and joins without typing the code', () => withPage('#invite=AB23CD45', async (page) => {
  await page.waitForSelector('#show-signup');
  assert.match(await page.$eval('#login-sub', (el) => el.textContent), /урьсан/);
  assert.equal(await page.evaluate(() => location.hash), '', 'the code stays in the address bar');
  // SMS явуулаад буцаж ирэхэд хуудас дахин ачаалагдаж болно
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#show-signup');
  await page.click('#show-signup');
  await page.type('#phone', '99112233');
  await page.click('#consent');
  await page.click('#phone-start button[type="submit"]');
  await page.waitForSelector('#phone-password', { timeout: 8000 });
  await page.type('#new-password', 'nuutsug1');
  await page.type('#new-password2', 'nuutsug1');
  await page.click('#consent');
  await page.click('#phone-password button[type="submit"]');

  await page.waitForSelector('#join-form:not([hidden])');
  assert.equal(await page.$eval('#household-form', (el) => el.hidden), true);
  assert.equal(await page.$eval('#invite-code-input', (el) => el.value), 'AB23CD45');
  await page.type('#join-name', 'Бат');
  await page.click('#join-form button[type="submit"]');
  await page.waitForFunction(() => document.body.dataset.view === 'home' && !document.querySelector('#app').hidden, { timeout: 15000 });
  const rpc = await page.evaluate(() => window.__rpcs.find((item) => item.name === 'join_household'));
  assert.deepEqual(rpc.args, { p_code: 'AB23CD45', p_display_name: 'Бат', p_emoji: '🙂' });
  assert.equal(await page.evaluate(() => localStorage.getItem('invite-pending')), null);
}));

test('new user finishes phone, verify, and household name, then sees the empty Home form', () => withPage('', async (page) => {
    // Анх орсон хүн эхлээд танилцуулга харна, нэг товчоор бүртгэл рүү орно
    await page.waitForSelector('#welcome [data-w="signup"]');
    assert.equal(await page.$eval('#login', (el) => el.hidden), true);
    await page.click('#welcome [data-w="signup"]');
    await page.waitForSelector('#phone-start');
    assert.match(await page.$eval('.steps [aria-current="step"]', (el) => el.textContent), /Утас/);
    await page.type('#phone', '99112233');
    await page.click('#consent');
    await page.click('#phone-start button[type="submit"]');

    await page.waitForSelector('#phone-verify');
    assert.match(await page.$eval('.steps [aria-current="step"]', (el) => el.textContent), /Баталгаа/);
    assert.match(await page.$eval('#phone-verify', (el) => el.textContent), /150₮/);

    await page.waitForSelector('#phone-password', { timeout: 8000 });
    assert.match(await page.$eval('.steps [aria-current="step"]', (el) => el.textContent), /Баталгаа/);
    await page.type('#new-password', 'nuutsug1');
    await page.type('#new-password2', 'nuutsug1');
    await page.click('#consent');
    await page.click('#phone-password button[type="submit"]');

    await page.waitForSelector('#household-form');
    assert.match(await page.$eval('.steps [aria-current="step"]', (el) => el.textContent), /Өрх/);
    assert.equal(await page.$eval('#household-name', (el) => el.value), '');
    assert.equal(await page.$eval('#join-form', (el) => el.textContent.includes('Урилгын код')), true);
    await page.type('#household-name', 'Шинэ өрх');
    await page.type('#person-name', 'Сараа');
    await page.click('#household-form button[type="submit"]');

    await page.waitForFunction(() => document.body.dataset.view === 'home' && !document.querySelector('#app')?.hidden, { timeout: 15000 });
    const home = await page.evaluate(() => {
      const form = document.querySelector('#tx-form');
      const stage = document.querySelector('#yt-stage');
      return {
        inHome: !!form?.closest('#quick-home'),
        kinds: [...document.querySelectorAll('#quick [data-kind]')].map((el) => el.dataset.kind),
        emptyHidden: document.querySelector('#home-empty')?.hidden,
        emptyText: document.querySelector('#home-empty')?.textContent || '',
        overviewHidden: document.querySelector('#overview')?.hidden,
        summaryHidden: document.querySelector('#summary')?.hidden,
        ytHidden: !stage || stage.hidden || getComputedStyle(stage).display === 'none',
        who: document.querySelector('#who')?.textContent || '',
      };
    });
    assert.equal(home.inHome, true, 'inline add form is not on Home');
    assert.deepEqual(home.kinds, ['expense', 'income']);
    assert.equal(home.emptyHidden, false, 'empty state is hidden');
    assert.match(home.emptyText, /Шинэ өрх/);
    assert.match(home.emptyText, /Гүйлгээ алга/);
    assert.equal(home.overviewHidden, true, 'zero dashboard replaced the empty state');
    assert.equal(home.summaryHidden, true, 'goal chart replaced the empty state');
    assert.equal(home.ytHidden, true, 'YouTube block is on the new Home');
    assert.match(home.who, /Сараа/);
    const rpc = await page.evaluate(() => (window.__rpcs || []).find((item) => item.name === 'create_household'));
    assert.equal(rpc.args.p_name, 'Шинэ өрх');
    assert.equal(rpc.args.p_display_name, 'Сараа');
}));

test('coming back from the SMS app to a reloaded page continues where the signup stopped', () => withPage('', async (page) => {
  await page.waitForSelector('#welcome [data-w="signup"]');
  await page.click('#welcome [data-w="signup"]');
  await page.waitForSelector('#phone-start');
  await page.type('#phone', '99112233');
  await page.click('#consent');
  await page.click('#phone-start button[type="submit"]');
  await page.waitForSelector('#phone-verify');

  // SMS апп руу гарахад хөтөч хуудсыг хаана, sessionStorage ч үлдэхгүй
  const reopen = async () => {
    await page.evaluate(() => sessionStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' });
  };
  await reopen();
  await page.waitForSelector('#phone-password', { timeout: 8000 }); // нэг ч товч дараагүй
  await reopen();
  await page.waitForSelector('#phone-password', { timeout: 8000 });
  await page.type('#new-password', 'nuutsug1');
  await page.type('#new-password2', 'nuutsug1');
  await page.click('#consent');
  await page.click('#phone-password button[type="submit"]');
  await page.waitForSelector('#household-form');
  assert.equal(await page.evaluate(() => localStorage.getItem('bidnii-sanhuu-phone-challenge')), null);
}));

test('with billing on, a new household sees the price, pays on Byl, comes back, and gets in', () => withPage('', async (page) => {
  await page.evaluate(() => {
    localStorage.bill = JSON.stringify({ enabled: true, price: 9999, active: false, paid_until: null });
    localStorage.mockHh = '1';
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#pay-go');
  assert.equal(await page.$eval('#app', (el) => el.hidden), true, 'the app is open without payment');
  assert.match(await page.$eval('.pay', (el) => el.textContent), /9,999₮/);
  assert.equal(await page.$('#pay-skip'), null);
  await page.click('#pay-check');
  await page.waitForFunction(() => /хараахан орж ирээгүй/.test(document.querySelector('#pay-note').textContent));
  const home = page.url();
  await page.click('#pay-go');
  await page.waitForFunction(() => location.hostname === 'byl.mn');
  await page.goto(`${home}?paid=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#pay-note')?.textContent.includes('хараахан'));
  assert.equal(await page.evaluate(() => location.search), '');
  page.bylCheck = { active: true, paid: true, paidUntil: '2099-01-02T03:04:05Z' };
  await page.evaluate(() => { localStorage.bill = JSON.stringify({ enabled: true, price: 9999, active: true, paid_until: '2099-01-02T03:04:05Z' }); });
  await page.click('#pay-check');
  await page.waitForFunction(() => document.body.dataset.view === 'home' && !document.querySelector('#app').hidden);
  assert.match(await page.$eval('.toast', (el) => el.textContent), /2099 оны 1-р сарын 2/);
  assert.equal(await page.$eval('#billing-note', (el) => el.hidden), true);
}));

test('an expired household can still look, and is asked to renew', () => withPage('', async (page) => {
  await page.evaluate(() => {
    localStorage.bill = JSON.stringify({ enabled: true, price: 9999, active: false, paid_until: '2026-01-02T03:04:05Z' });
    localStorage.mockHh = '1';
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#pay-skip');
  await page.click('#pay-skip');
  await page.waitForFunction(() => !document.querySelector('#billing-note').hidden && !document.querySelector('#app').hidden);
  await page.click('#billing-note [data-renew]');
  await page.waitForSelector('#pay-go');
  await page.click('#pay-skip');
  await page.waitForFunction(() => document.body.dataset.view === 'home' && !document.querySelector('#app').hidden);
}));

async function withPage(hash, run) {
  const chrome = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
  ].filter(Boolean).find((p) => existsSync(p));
  assert.ok(chrome, 'Chrome is required');
  const { default: puppeteer } = await import('puppeteer-core');

  const leaked = [];
  const pageErrors = [];
  const server = await startServer();
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => { try { localStorage.setItem('sanhuu-tour', '1'); } catch { /* about:blank */ } }); // заавар товчнуудыг халхлахгүй
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const url = req.url();
      let host = '';
      try { host = new URL(url).hostname; } catch { /* data urls */ }
      if (host.endsWith('supabase.co')) {
        leaked.push(url);
        req.abort().catch(() => {});
        return;
      }
      if (url.includes('/vendor/supabase-js-')) {
        req.respond({
          status: 200,
          contentType: 'application/javascript; charset=utf-8',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: mockSupabaseModule(),
        }).catch(() => {});
        return;
      }
      if (url.endsWith('/api/byl')) {
        const { action } = JSON.parse(req.postData());
        const out = action === 'pay' ? { url: 'https://byl.mn/h/checkout/1/x' } : page.bylCheck || { active: false, paid: false };
        return void req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(out) }).catch(() => {});
      }
      if (host === 'byl.mn') return void req.respond({ status: 200, contentType: 'text/html', body: 'byl' }).catch(() => {});
      req.continue().catch(() => {});
    });
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
    await page.goto(server.url + hash, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await run(page);
    assert.deepEqual(leaked, []);
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await server.close();
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

function startServer() {
  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(`${ROOT}/`) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

function mockSupabaseModule() {
  return `
let joined = Boolean(localStorage.mockHh);
let sessionUser = joined ? ${JSON.stringify(USER)} : null;
let hhName = '';
let displayName = 'Гишүүн';
const USER = ${JSON.stringify(USER)};
const HH = ${JSON.stringify(HH)};
const tables = () => ({
  household_members: joined ? [{
    household_id: HH, user_id: USER, role: 'owner', name: displayName, emoji: '🙂',
    avatar_path: null, created_at: '2026-11-23T00:00:00Z',
  }] : [],
  households: joined ? [{ id: HH, name: hhName, monthly_target: 4000000 }] : [],
  incomes: [], expenses: [], audit_log: [], achievements: [], transfers: [],
  income_types: [], messages: [], chat_reads: [], admins: [], push_subscriptions: [],
});
function chain(table) {
  const op = { eqs: [], inserted: null };
  const rows = () => (tables()[table] || []).filter((row) => op.eqs.every(([k, v]) => row[k] === v));
  const b = {
    select() { return b; },
    eq(k, v) { op.eqs.push([k, v]); return b; },
    neq() { return b; }, in() { return b; }, order() { return b; }, limit() { return b; },
    insert() { return b; }, update() { return b; }, upsert() { return b; }, delete() { return b; },
    range() { return Promise.resolve({ data: rows(), error: null }); },
    maybeSingle() {
      const data = rows();
      return Promise.resolve({ data: data[0] || null, error: data.length > 1 ? { message: 'multiple' } : null });
    },
    single() { return Promise.resolve({ data: rows()[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: rows(), error: null }).then(resolve, reject); },
  };
  return b;
}
function channel() { const ch = { on() { return ch; }, subscribe() { return ch; } }; return ch; }
let polls = 0;
export function createClient() {
  return {
    auth: {
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
      async getSession() {
        return { data: { session: sessionUser ? { user: { id: sessionUser } } : null }, error: null };
      },
      async signInWithPassword() {
        sessionUser = USER;
        return { data: { user: { id: USER } }, error: null };
      },
      async signOut() { sessionUser = null; },
    },
    from: chain,
    rpc(name, args) {
      window.__rpcs = window.__rpcs || [];
      window.__rpcs.push({ name, args });
      if (name.startsWith('billing_') && localStorage.bill) return Promise.resolve({ data: JSON.parse(localStorage.bill), error: null });
      if (name === 'create_household' || name === 'join_household') {
        joined = true;
        hhName = args?.p_name || 'Урилгаар';
        displayName = args?.p_display_name || 'Гишүүн';
      }
      return Promise.resolve({ data: { household_id: HH }, error: null });
    },
    channel,
    removeChannel() {},
    storage: { from() { return { async createSignedUrls() { return { data: [], error: null }; } }; } },
    functions: {
      invoke(_name, opts) {
        const body = opts?.body || {};
        if (body.action === 'start') {
          return Promise.resolve({ data: { challenge: {
            challengeId: '11111111-1111-4111-8111-111111111111',
            purpose: body.purpose,
            phone: '99112233',
            shortcode: '144773',
            text: '482916',
            smsUri: 'sms:144773?body=482916',
            displayInstruction: 'Та өөрийн 99112233 дугаараас 144773 дугаарт "482916" гэж SMS илгээнэ үү.',
            expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
            priceTugrik: 150,
          } }, error: null });
        }
        if (body.action === 'status') {
          polls += 1;
          return Promise.resolve({ data: { status: polls < 2 ? 'pending' : 'verified', expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString() }, error: null });
        }
        return Promise.resolve({ data: { ok: true, phone: '+97699112233', purpose: body.purpose || 'signup' }, error: null });
      },
    },
  };
}
`;
}
