// Өрхийн мэдээллийн түгжээ: шифр, түлхүүр олгох сервер, аппын давхарга. Сүлжээ, прод руу хандахгүй.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEALED, decrypt, encrypt, importKey, openRow, sealRow, toBase64 } from '../js/seal.js';
import { MSG, handleKey } from '../api/_key/logic.js';
import { createDeps } from '../api/_key/deps.js';
import { SupabaseStore } from '../js/store.js';

const MASTER = 'm'.repeat(40);
const HH = { u1: 'hh-1', u2: 'hh-1', u3: 'hh-2' };
const newKey = () => importKey(crypto.getRandomValues(new Uint8Array(32)));

/** Санах ой дахь сан: серверийн deps, аппын supabase-js хоёр нэг хүснэгтийг хэрэглэнэ. */
function world({ master = MASTER, migrated = true } = {}) {
  const w = { master, keys: new Map(), tables: {}, pushes: [], keyCalls: [] };
  for (const t of [...Object.keys(SEALED), 'income_types', 'household_items', 'chat_reads', 'household_members', 'households']) w.tables[t] = [];
  w.tables.household_members = Object.entries(HH).map(([user_id, household_id]) => ({ user_id, household_id, name: user_id, emoji: '🙂', role: 'owner' }));
  w.tables.households = [{ id: 'hh-1', name: 'А' }, { id: 'hh-2', name: 'Б' }];
  w.deps = () => ({
    master: w.master,
    userFromJwt: async (t) => (HH[t] || t === 'u9' ? { id: t } : null),
    db: {
      ready: true,
      householdOf: async (id) => HH[id] ?? null,
      wrappedKey: async (hid) => (migrated ? w.keys.get(hid) ?? null : undefined),
      sampleKey: async () => { const [e] = w.keys; return e ? { household_id: e[0], wrapped: e[1] } : null; },
      saveKey: async (hid, wrapped) => { if (!w.keys.has(hid)) w.keys.set(hid, wrapped); },
      unsealed: async (t, hid, fields, limit) => w.tables[t].filter((r) => r.household_id === hid && !r.enc).slice(0, limit),
      sealRows: async (t, hid, rows) => {
        let n = 0;
        for (const { id, enc } of rows) {
          const row = w.tables[t].find((r) => r.id === id && r.household_id === hid && !r.enc);
          if (row) { for (const f of SEALED[t]) row[f] = null; row.enc = enc; n += 1; }
        }
        return n;
      },
    },
  });
  w.ask = async (token, action = 'key') => {
    w.keyCalls.push(action);
    const res = await handleKey(new Request('https://x.test/api/key', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ action }) }), w.deps());
    return { status: res.status, body: await res.json() };
  };
  const from = (t) => {
    const eqs = [];
    let out = null;
    let patch = null;
    const rows = () => out || w.tables[t].filter((r) => eqs.every(([k, v]) => (r[k] ?? false) === v));
    const settle = () => { const r = rows(); if (patch) r.forEach((x) => Object.assign(x, patch)); return { data: structuredClone(r), error: null }; };
    const b = {
      select: () => b, order: () => b, limit: () => b, in: () => b,
      eq: (k, v) => { eqs.push([k, v]); return b; },
      insert: (x) => { out = [x].flat().map((r) => ({ deleted: false, mock: false, created_at: new Date().toISOString(), ...structuredClone(r) })); w.tables[t].push(...out); return b; },
      update: (x) => { patch = x; return b; },
      range: async (a, z) => ({ data: settle().data.slice(a, z + 1), error: null }),
      maybeSingle: async () => ({ data: settle().data[0] ?? null, error: null }),
      single: async () => ({ data: settle().data[0], error: null }),
      then: (ok, no) => Promise.resolve(settle()).then(ok, no),
    };
    return b;
  };
  w.store = async (user) => {
    const s = new SupabaseStore('https://x.test', 'anon');
    s.sb = {
      from,
      auth: { getSession: async () => ({ data: { session: { access_token: user } } }), signInWithPassword: async () => ({ data: { user: { id: user } }, error: null }) },
      rpc: async () => ({ data: null, error: null }),
      functions: { invoke: async (name, o) => { w.pushes.push(o.body.body); return { data: {}, error: null }; } },
      storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) },
    };
    s.keyCall = async (action) => {
      const { status, body } = await w.ask(user, action);
      if (status !== 200) throw new Error(body.error);
      return body;
    };
    await s.signIn({ email: 'x', password: 'y' });
    return s;
  };
  return w;
}

test('a sealed row shows nothing, opens to the same values, and cannot be moved', async () => {
  const key = await newKey();
  const row = { id: 'r1', household_id: 'hh-1', date: '2027-01-02', amount: 1234567, source: 'salary', note: 'Цалин 💰', alloc: { household: 60, goal: 40 } };
  const sealed = await sealRow(key, 'incomes', row);
  for (const f of SEALED.incomes) assert.equal(sealed[f], null);
  assert.ok(!/1234567|Цалин|salary/.test(JSON.stringify(sealed)));
  assert.equal(sealed.date, '2027-01-02');
  assert.deepEqual(await openRow(key, 'incomes', sealed), row);
  assert.notEqual((await sealRow(key, 'incomes', row)).enc, sealed.enc, 'same row, new cipher text');
  await assert.rejects(openRow(key, 'incomes', { ...sealed, id: 'r2' }));
  await assert.rejects(openRow(key, 'incomes', { ...sealed, household_id: 'hh-2' }));
  await assert.rejects(openRow(key, 'expenses', sealed));
  await assert.rejects(openRow(await newKey(), 'incomes', sealed));
  await assert.rejects(openRow(null, 'incomes', sealed), /no key/);
  assert.deepEqual(await openRow(null, 'incomes', { ...row, enc: null }), row, 'old plain rows pass through');
  const long = 'ө'.repeat(2000);
  assert.ok((await sealRow(key, 'messages', { id: 'm', household_id: 'h', body: long })).enc.length < 40000);
});

test('a key goes only to members of that household, and stays the same', async () => {
  const w = world();
  const a = await w.ask('u1');
  const b = await w.ask('u2');
  const c = await w.ask('u3');
  assert.equal(a.status, 200);
  assert.equal(a.body.key, b.body.key, 'two members share one key');
  assert.notEqual(a.body.key, c.body.key, 'another household has another key');
  assert.equal(atob(a.body.key).length, 32);
  assert.ok(!JSON.stringify([...w.keys]).includes(a.body.key), 'stored wrapped only');
  assert.deepEqual(await w.ask('stranger'), { status: 401, body: { error: MSG.auth } });
  assert.deepEqual(await w.ask('u9'), { status: 409, body: { error: MSG.noHousehold } });
});

test('without the migration or DATA_KEY nothing is sealed; a lost or changed DATA_KEY stops instead of starting over', async () => {
  assert.deepEqual((await world({ migrated: false }).ask('u1')).body, { off: true });
  const w = world({ master: '' });
  assert.deepEqual((await w.ask('u1')).body, { off: true });
  w.master = 'short';
  assert.equal((await w.ask('u1')).status, 503);
  w.master = MASTER;
  const { key } = (await w.ask('u1')).body;
  w.master = '';
  assert.equal((await w.ask('u1')).status, 503);
  assert.equal((await w.ask('u3')).status, 503, 'a new household is not left open');
  w.master = 'x'.repeat(40);
  assert.equal((await w.ask('u1')).status, 503);
  assert.equal((await w.ask('u3')).status, 503, 'no second master key');
  assert.equal(w.keys.size, 1);
  w.master = MASTER;
  assert.equal((await w.ask('u1')).body.key, key);
});

test('two phones asking at once end up with one key', async () => {
  const w = world();
  const keys = await Promise.all(['u1', 'u2', 'u1', 'u2'].map(async (u) => (await w.ask(u)).body.key));
  assert.equal(new Set(keys).size, 1);
});

test('the app saves and reads through the seal: the database never sees the money', async () => {
  const w = world();
  const one = await w.store('u1');
  const two = await w.store('u2');
  const income = await one.add('income', { date: '2027-01-02', amount: 2500000, source: 'salary', note: 'Нууц тайлбар', alloc: { household: 100 } });
  assert.equal(income.amount, 2500000);
  await one.add('expense', { date: '2027-01-02', amount: 45600, category: 'food', account: 'household', note: 'Номин' });
  await one.markDone(income, [{ account: 'household', amount: 2500000 }]);
  await one.sendMessage('Өнөөдөр 45,600₮ зарлаа');
  const stored = JSON.stringify(Object.fromEntries(Object.keys(SEALED).map((t) => [t, w.tables[t]])));
  for (const secret of ['2500000', '45600', '45,600', '2,500,000', 'salary', 'food', 'Нууц', 'Номин', 'зарлаа']) assert.ok(!stored.includes(secret), secret);
  assert.ok(!/\d{3}|Нууц|Номин|зарлаа/.test(w.pushes.join(' ')), w.pushes.join(' | '));

  const seen = await two.loadAll();
  assert.deepEqual([seen.incomes[0].amount, seen.incomes[0].note, seen.incomes[0].source], [2500000, 'Нууц тайлбар', 'salary']);
  assert.deepEqual([seen.expenses[0].amount, seen.expenses[0].category, seen.expenses[0].account], [45600, 'food', 'household']);
  assert.equal(seen.transfers[0].amount, 2500000);
  assert.equal(seen.messages[0].body, 'Өнөөдөр 45,600₮ зарлаа');
  assert.ok(seen.audit.some((a) => a.text.includes('2,500,000')));
  const other = await w.store('u3');
  assert.equal((await other.loadAll()).incomes.length, 0);
});

test('rows from before the seal are converted once, without losing a value', async () => {
  const w = world({ master: '' });
  const s = await w.store('u1');
  for (let i = 1; i <= 900; i += 1) w.tables.expenses.push({ id: `e${i}`, household_id: 'hh-1', date: '2026-12-01', amount: i, category: 'food', account: 'household', note: i % 3 ? null : `т${i}`, deleted: i % 10 === 0, mock: false });
  await s.add('income', { date: '2026-12-02', amount: 777, source: 'other', note: null, alloc: null });
  w.tables.incomes.push({ id: 'z', household_id: 'hh-2', amount: 5, source: 'other', deleted: false, mock: false });
  const before = await s.loadAll();
  assert.ok(w.tables.expenses.every((r) => !r.enc), 'off: still plain');

  w.master = MASTER;
  const fresh = await w.store('u1');
  const during = await fresh.loadAll();
  assert.equal(during.expenses.length, 810);
  for (let i = 0; i < 400 && w.tables.expenses.some((r) => !r.enc); i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.ok(w.tables.expenses.every((r) => r.enc && r.amount === null), 'deleted rows too');
  assert.ok(w.tables.incomes.find((r) => r.id === 'z').amount === 5, 'another household is not touched');
  await new Promise((r) => setTimeout(r, 30));
  const after = await (await w.store('u2')).loadAll();
  const view = (d) => d.expenses.map((r) => [r.id, r.amount, r.category, r.account, r.note ?? null]);
  assert.deepEqual(view(after), view(before));
  assert.equal(after.incomes[0].amount, 777);
  assert.equal(w.keyCalls.filter((a) => a === 'seal').length, 1);
});

test('when the key cannot be fetched the app neither writes plain text nor shows wrong numbers', async () => {
  const w = world();
  const s = await w.store('u1');
  await s.add('expense', { date: '2027-01-02', amount: 10, category: 'food', account: 'household', note: null });
  const t = await w.store('u1');
  const real = t.keyCall;
  t.keyCall = async () => { throw new Error('offline'); };
  await assert.rejects(t.loadAll(), /түгжээг нээж чадсангүй/);
  await assert.rejects(t.add('expense', { date: '2027-01-02', amount: 99, category: 'food', account: 'household' }), /түгжээг нээж чадсангүй/);
  assert.equal(w.tables.expenses.length, 1);
  t.keyCall = real;
  assert.equal((await t.loadAll()).expenses[0].amount, 10, 'works again without signing in');
  t.keyCall = async () => ({ off: true });
  await t.signOut().catch(() => {});
  const u = await w.store('u1');
  u.keyCall = async () => ({ off: true });
  await assert.rejects(u.loadAll(), /нээж чадсангүй/, 'sealed rows with the seal reported off');
});

test('server wiring: household comes from the token, old schema means off', async () => {
  const calls = [];
  const deps = createDeps({ SUPABASE_SERVICE_ROLE_KEY: 'srv', DATA_KEY: ` ${MASTER}\n` }, async (url, init = {}) => {
    calls.push(String(url));
    if (url.includes('/auth/v1/user')) return new Response(JSON.stringify({ id: 'u1' }));
    if (url.includes('household_members')) return new Response(JSON.stringify([{ household_id: 'hh-1' }]));
    return new Response(JSON.stringify({ code: 'PGRST205', message: 'no table' }), { status: 404 });
  });
  assert.equal(deps.master, MASTER);
  const res = await handleKey(new Request('https://x.test/api/key', { method: 'POST', headers: { authorization: 'Bearer t' }, body: '{"action":"key","household_id":"hh-2"}' }), deps);
  assert.deepEqual(await res.json(), { off: true });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.ok(calls.every((c) => !c.includes('hh-2')));
});

test('the migration, the app and the server agree on which columns are sealed', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20270102090000_sealed_rows.sql', import.meta.url), 'utf8');
  for (const [table, fields] of Object.entries(SEALED)) {
    const list = sql.match(new RegExp(`when '${table}' then array\\[([^\\]]+)\\]`))[1].match(/\w+/g);
    assert.deepEqual(list, fields, table);
  }
});

test('encrypt and decrypt refuse an unknown version', async () => {
  const key = await newKey();
  const s = await encrypt(key, 'a', 'x');
  assert.equal(await decrypt(key, s, 'x'), 'a');
  await assert.rejects(decrypt(key, s.replace('v1.', 'v2.'), 'x'), /version/);
  assert.equal(toBase64(new Uint8Array([1, 2])), 'AQI=');
});
