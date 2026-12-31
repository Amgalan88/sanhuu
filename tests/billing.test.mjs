// Жилийн төлбөр: хуурамч мэдэгдэл, туршилтын 100₮, давхар төлөлт эрх нээхгүй. Сүлжээ, прод руу хандахгүй.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { MSG, createByl, handleByl, handleWebhook, returnUrl, validSignature } from '../api/_byl/logic.js';
import { createDeps } from '../api/_byl/deps.js';
import { BILLING_OFF, billingState, canRenew, normalizeBilling, noticeText, priceLine, promoLine, renderPay, safePayUrl } from '../js/billing.js';
import { authGate } from '../js/household.js';

const DAY = 86_400_000;
const NOW = Date.parse('2027-01-10T00:00:00Z');
const SECRET = 'test-secret';
const HH = 'hh-1';

function world({ enabled = true, live = true, ready = true, until = null } = {}) {
  const w = {
    now: NOW, until, rows: [], remote: new Map(), created: [], down: false, seq: 0,
    sub: () => (w.until ? new Date(w.until).toISOString() : null),
  };
  const confirm = async (id, amount) => {
    const row = w.rows.find((r) => r.id === id);
    if (row.status === 'paid') return;
    Object.assign(row, { status: 'paid', paid_amount: amount, paid_at: new Date(w.now).toISOString() });
    if (row.live) w.until = Math.max(w.until || 0, w.now) + 365 * DAY;
  };
  w.deps = {
    webhookSecret: SECRET,
    now: () => w.now,
    randomId: () => `pay-${++w.seq}`,
    userFromJwt: async (t) => (t === 'good' ? { id: 'u1' } : t === 'homeless' ? { id: 'u2' } : null),
    db: {
      ready: true,
      info: async () => ({ enabled, price: 9999 }),
      householdOf: async (id) => (id === 'u1' ? HH : null),
      paidUntil: async () => w.sub(),
      pending: async (hid, l) => w.rows.filter((r) => r.household_id === hid && r.live === l && r.status === 'pending').reverse().slice(0, 3),
      paidSince: async (hid, l, since) => w.rows.some((r) => r.live === l && r.paid_at >= since),
      byCheckout: async (id) => w.rows.find((r) => r.checkout_id === id) || null,
      insert: async (row) => { w.rows.push({ status: 'pending', created_at: new Date(w.now).toISOString(), checked_at: null, ...row }); },
      touch: async (id, at) => { w.rows.find((r) => r.id === id).checked_at = at; },
      confirm,
    },
    byl: {
      ready, live, projectId: '7',
      createCheckout: async (args) => {
        if (w.down) throw new Error('down');
        w.created.push(args);
        const id = 100 + w.created.length;
        w.remote.set(id, { status: 'open', amount_total: args.amount });
        return { id, url: `https://byl.mn/h/checkout/${id}/x` };
      },
      getCheckout: async (id) => { if (w.down) throw new Error('down'); return w.remote.get(id); },
    },
  };
  w.call = async (action, token = 'good') => {
    const res = await handleByl(new Request('https://x.test/api/byl', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, origin: 'https://app.test' }, body: JSON.stringify({ action }),
    }), w.deps);
    return { status: res.status, ...(await res.json()) };
  };
  w.hook = async (event, { secret = SECRET, signature } = {}) => {
    const raw = JSON.stringify(event);
    const res = await handleWebhook(new Request('https://x.test/api/byl-webhook', {
      method: 'POST', headers: { 'byl-signature': signature ?? createHmac('sha256', secret).update(raw).digest('hex') }, body: raw,
    }), w.deps);
    return res.status;
  };
  return w;
}
const completed = (id, project = 7) => ({ id: 1, project_id: project, type: 'checkout.completed', data: { object: { id, status: 'complete', amount_total: '9999.000000000000' } } });

test('төлөх → webhook → эрх яг нэг жил; давтагдсан мэдэгдэл дахин нэмэхгүй', async () => {
  const w = world();
  const res = await w.call('pay');
  assert.equal(res.url, 'https://byl.mn/h/checkout/101/x');
  assert.deepEqual(w.created[0], { id: 'pay-1', amount: 9999, successUrl: 'https://app.test/?paid=1' });
  assert.equal(await w.hook(completed(101)), 200);
  assert.equal(await w.hook(completed(101)), 200);
  assert.equal(w.until, NOW + 365 * DAY);
  assert.equal(w.rows[0].paid_amount, 9999);
  const back = await w.call('check');
  assert.equal(back.active, true);
  assert.equal(back.paid, true);
});

test('хуурамч гарын үсэг, өөр төсөл, мэдэхгүй төлбөр эрх нээхгүй', async () => {
  const w = world();
  await w.call('pay');
  assert.equal(await w.hook(completed(101), { secret: 'wrong' }), 401);
  assert.equal(await w.hook(completed(101), { signature: '' }), 401);
  assert.equal(await w.hook(completed(101), { signature: 'zz' }), 401);
  assert.equal(await w.hook(completed(101, 8)), 200);
  assert.equal(await w.hook(completed(999)), 200);
  assert.equal(await w.hook({ ...completed(101), type: 'invoice.paid' }), 200);
  assert.equal(w.until, null);
  assert.equal(await validSignature('{}', createHmac('sha256', '').update('{}').digest('hex'), ''), false, 'an unset secret must not verify');
});

test('Test горимын 100₮ хэзээ ч эрх нээхгүй; асаасан үед Test горимоор төлбөр авахгүй', async () => {
  const w = world({ enabled: false, live: false });
  assert.equal((await w.call('pay')).test, true);
  await w.hook(completed(101));
  const res = await w.call('check');
  assert.equal(res.paid, true);
  assert.equal(res.test, true);
  assert.equal(w.until, null);
  assert.equal((await world({ enabled: true, live: false }).call('pay')).error, MSG.notReady);
  assert.equal((await world({ enabled: false, live: true }).call('pay')).error, MSG.off);
  assert.equal((await world({ ready: false }).call('pay')).status, 503);
});

test('webhook ирээгүй ч буцаж ирэхэд нээгдэнэ, хоёр дахь удаа төлүүлэхгүй', async () => {
  const w = world();
  await w.call('pay');
  assert.equal((await w.call('pay')).url, 'https://byl.mn/h/checkout/101/x', 'the open page is reused');
  assert.equal(w.created.length, 1);
  w.now += 10_000;
  assert.equal((await w.call('check')).active, false);
  w.remote.get(101).status = 'complete';
  const again = await w.call('pay');
  assert.equal(again.paid, true);
  assert.equal(again.url, undefined);
  assert.equal(w.created.length, 1);
  assert.equal(w.until, w.now + 365 * DAY);
  assert.equal((await w.call('pay')).error, MSG.early);
});

test('дансны шилжүүлэг хүлээгдэж байхад шинэ нэхэмжлэл үүсгэхгүй; хугацаа дууссан хуудсыг солино', async () => {
  const w = world();
  await w.call('pay');
  w.remote.get(101).status = 'pending';
  assert.equal((await w.call('pay')).waiting, true);
  assert.equal(w.created.length, 1);
  w.remote.get(101).status = 'expired';
  assert.equal((await w.call('pay')).url, 'https://byl.mn/h/checkout/102/x');
});

test('сунгахад үлдсэн хоног алга болохгүй; Byl унтарсан бол ойлгомжтой алдаа', async () => {
  const w = world({ until: NOW + 10 * DAY });
  await w.call('pay');
  await w.hook(completed(101));
  assert.equal(w.until, NOW + 375 * DAY);
  const down = world();
  down.down = true;
  assert.deepEqual(await down.call('pay'), { status: 502, error: MSG.byl });
  assert.equal(down.rows.length, 0);
});

test('нэвтрээгүй, өрхгүй хүн; буцах хаяг зөвхөн https', async () => {
  const w = world();
  assert.equal((await w.call('pay', 'bad')).status, 401);
  assert.equal((await w.call('pay', 'homeless')).error, MSG.noHousehold);
  assert.equal(returnUrl('http://localhost:5173'), undefined);
  assert.equal(returnUrl(null), undefined);
});

test('Byl руу зөвхөн дугаар, үнэ очно; токен header-т', async () => {
  const calls = [];
  const byl = createByl({
    projectId: '7', token: 'tok', live: false,
    fetchImpl: async (url, init) => { calls.push({ url, ...init }); return new Response(JSON.stringify({ data: { id: 5, url: 'https://byl.mn/h/checkout/5/x' } })); },
  });
  await byl.createCheckout({ id: 'p1', amount: 9999, successUrl: 'https://app.test/?paid=1' });
  assert.equal(calls[0].url, 'https://byl.mn/api/v1/projects/7/checkouts');
  assert.equal(calls[0].headers.authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(calls[0].body), {
    client_reference_id: 'p1', success_url: 'https://app.test/?paid=1', email_collection: false,
    items: [{ price_data: { unit_amount: 9999, product_data: { name: 'Бидний санхүү, 1 жилийн эрх' } }, quantity: 1 }],
  });
  await assert.rejects(createByl({ projectId: '7', token: 't', fetchImpl: async () => new Response('{"message":"x"}', { status: 402 }) }).getCheckout(5));
});

test('дэлгэцийн төлөв: миграцигүй, унтраалттай үед хэнийг ч зогсоохгүй', () => {
  const at = (days) => new Date(NOW + days * DAY).toISOString();
  for (const row of [undefined, null, {}, { household_id: 'x' }, { enabled: false, active: false }]) {
    assert.equal(normalizeBilling(row).active, true);
    assert.equal(billingState(normalizeBilling(row)), 'off');
  }
  const b = (active, d) => normalizeBilling({ enabled: true, price: 9999, active, paid_until: d == null ? null : at(d) });
  assert.equal(billingState(b(false, null), NOW), 'unpaid');
  assert.equal(billingState(b(false, -1), NOW), 'expired');
  assert.equal(billingState(b(true, 5), NOW), 'soon');
  assert.match(noticeText(b(true, 30), NOW), /1 жил 9,999₮/, 'households from before the fee must hear about it 30 days ahead');
  assert.equal(billingState(b(true, 200), NOW), 'ok');
  assert.equal(canRenew(b(true, 200), NOW), false);
  assert.equal(canRenew(b(true, 20), NOW), true);
  assert.equal(noticeText(b(true, 200), NOW), '');
  assert.match(noticeText(b(false, -1), NOW), /дууссан/);
  assert.equal(priceLine(BILLING_OFF), '');
  assert.match(priceLine(b(true, 200)), /9,999₮/);
  const [during, after] = ['2027-01-31T23:59:00+08:00', '2027-02-01T00:00:00+08:00'].map(Date.parse);
  assert.equal(promoLine(b(true, 200), during), 'Шинэ жил −50% · 1 жил 9,999₮');
  assert.match(priceLine(b(true, 200), during), /^Шинэ жилийн хямдрал −50%\. /);
  assert.equal(promoLine(b(true, 200), after), '', 'the discount must not stay up after it ends');
  assert.doesNotMatch(priceLine(b(true, 200), after), /хямдрал/);
  assert.equal(promoLine(BILLING_OFF, during), '');
  assert.match(renderPay(b(false, null)), /Төлбөр буцаагдахгүй/); // төлөхөөс өмнө мэдэгдэнэ
  assert.match(renderPay(b(false, null)), /pay-delete/);
  assert.doesNotMatch(renderPay(b(false, null)), /pay-skip/);
  assert.match(renderPay(b(false, -1)), /pay-skip/);
  assert.equal(authGate({ me: {}, needsPayment: true }), 'payment');
  assert.equal(authGate({ me: null, needsPayment: true }), 'login');
  assert.equal(authGate({ needsHousehold: true, needsPayment: true }), 'household');
  assert.equal(safePayUrl('https://byl.mn/h/checkout/1/x'), 'https://byl.mn/h/checkout/1/x');
  for (const bad of ['javascript:alert(1)', 'https://byl.mn.evil.test/', 'http://byl.mn/', '', null]) assert.equal(safePayUrl(bad), '');
});

test('Vercel env: түлхүүргүй бол ойлгомжтой татгалзана, түлхүүртэй бол зөв хаяг руу очно', async () => {
  const post = (deps) => handleByl(new Request('https://x.test/api/byl', {
    method: 'POST', headers: { authorization: 'Bearer user-jwt', origin: 'https://app.test' }, body: '{"action":"pay"}',
  }), deps);
  const none = await post(createDeps({}, async () => { throw new Error('no network expected'); }));
  assert.equal(none.status, 503);

  const calls = [];
  const deps = createDeps({ SUPABASE_SERVICE_ROLE_KEY: ' server-key\n', BYL_PROJECT_ID: '7', BYL_TOKEN: 'tok', BYL_LIVE: 'TRUE', BYL_WEBHOOK_SECRET: 's' }, async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ path: u.pathname + u.search, host: u.host, auth: init.headers.authorization, method: init.method || 'GET', body: init.body });
    const reply = (x) => new Response(x === null ? '' : JSON.stringify(x));
    if (u.pathname === '/auth/v1/user') return reply({ id: 'u1' });
    if (u.pathname.endsWith('/household_members')) return reply([{ household_id: HH }]);
    if (u.pathname.endsWith('/billing_info')) return reply({ enabled: true, price: 9999 });
    if (u.host === 'byl.mn') return reply({ data: { id: 55, url: 'https://byl.mn/h/checkout/55/x' } });
    return reply(init.method === 'POST' ? null : []);
  });
  assert.deepEqual(await (await post(deps)).json(), { url: 'https://byl.mn/h/checkout/55/x', test: false });
  assert.equal(calls[0].auth, 'Bearer user-jwt');
  for (const c of calls.slice(1)) assert.equal(c.auth, c.host === 'byl.mn' ? 'Bearer tok' : 'Bearer server-key', c.path);
  assert.ok(calls.some((c) => c.path.includes('live=is.true&status=eq.pending')));
  const saved = JSON.parse(calls.at(-1).body);
  assert.equal(calls.at(-1).path, '/rest/v1/payments');
  assert.deepEqual([saved.household_id, saved.amount, saved.live, saved.checkout_id], [HH, 9999, true, 55]);
});

test('төлбөр анхнаасаа унтраалттай, серверийн түлхүүр хөтөчийн кодод ороогүй', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('supabase/migrations/20261231160000_billing.sql'), /enabled boolean not null default false/);
  for (const p of ['js/store.js', 'js/app.js', 'js/billing.js']) assert.doesNotMatch(read(p), /BYL_|api\/_byl/);
});
