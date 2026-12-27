import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, splitIncome, direct, balance, today, report, goals, waiting, nextPay, lastPay, missedPay, iso, daysIn, addMonth, fmt, short, monthsTo } from '../design/v2/logic.js';
import { sample, blank, RULE } from '../design/v2/sample.js';

const total = (a) => a.home + a.goal + a.safe;

test('v2: хуваарь — нийлбэр хадгалагдана, давсан орлого хуримтлалд', () => {
  assert.deepEqual(allocate(4_000_000, RULE), { home: 2_400_000, goal: 800_000, safe: 800_000 });
  assert.deepEqual(allocate(4_600_000, RULE), { home: 2_400_000, goal: 1_100_000, safe: 1_100_000 });
  assert.deepEqual(allocate(4_600_000, { ...RULE, over: false }), { home: 2_760_000, goal: 920_000, safe: 920_000 });
  assert.deepEqual(allocate(5_000_000, { pct: { home: 100, goal: 0, safe: 0 }, target: 4_000_000, over: true }), { home: 5_000_000, goal: 0, safe: 0 });
  let seed = 9; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 5000; i++) {
    const home = Math.floor(r() * 101), goal = Math.floor(r() * (101 - home));
    const rule = { pct: { home, goal, safe: 100 - home - goal }, target: Math.floor(r() * 6e6), over: r() < 0.5 };
    const a = Math.floor(r() * 5e6), b = Math.floor(r() * 5e6);
    const s1 = splitIncome(a, 0, rule), s2 = splitIncome(b, a, rule);
    assert.equal(total(s1), a); assert.equal(total(s2), b);
    for (const k of ['home', 'goal', 'safe']) assert.ok(s1[k] >= 0, `${k} сөрөг`);
  }
  assert.deepEqual(direct(500, 'goal'), { home: 0, goal: 500, safe: 0 });
});

const tx = (type, amount, date, x = {}) => ({ id: `${type}${amount}${date}`, type, amount, date, cat: 'food', bucket: 'home', ...(type === 'in' ? { split: direct(amount, 'home') } : {}), ...x });

test('v2: дараагийн орлогын өдөр — сар, жил, богино сар дамнана', () => {
  const f = (days, y, m, d) => iso(nextPay(days, new Date(y, m - 1, d, 15, 30)));
  assert.equal(f([10, 25], 2026, 12, 9), '2026-12-10');
  assert.equal(f([10, 25], 2026, 12, 10), '2026-12-25');
  assert.equal(f([10, 25], 2026, 12, 27), '2027-01-10');
  assert.equal(f([31], 2027, 2, 3), '2027-02-28');
  assert.equal(f([], 2026, 12, 27), '2027-01-01');
  assert.equal(iso(lastPay([10, 25], new Date(2027, 0, 3))), '2026-12-25');
});

test('v2: өнөөдрийн хэмжээ = (үлдсэн − төлбөр) / дараагийн орлого хүртэлх өдөр', () => {
  const S = blank(), now = new Date(2026, 11, 15);
  S.paydays = [10, 25];
  S.tx = [tx('in', 1_000_000, '2026-12-10'), tx('out', 100_000, '2026-12-12')];
  S.bills = [{ id: 'b', name: 'Байр', amount: 100_000, day: 20, cat: 'home', paid: [] }, { id: 'c', name: 'Дараа', amount: 999_000, day: 28, cat: 'home', paid: [] }];
  assert.equal(today(S, now).now, 80_000);                          // (900,000 − 100,000) / 10; 28-ны төлбөр орлогын дараа тул хасахгүй
  S.tx.push(tx('out', 30_000, '2026-12-15'));
  assert.equal(today(S, now).perDay, 80_000);                       // өнөөдөр зарцуулсан нь өдрийн хэмжээг өөрчлөхгүй
  assert.equal(today(S, now).now, 50_000);
  S.tx.push(tx('out', 90_000, '2026-12-15'));
  assert.equal(today(S, now).now, -40_000);
  assert.equal(today(S, now).next, 75_500);                         // 680,000 / 9, 100-аар доош
  S.tx.push(tx('out', 500_000, '2026-12-15', { bucket: 'goal' }));
  assert.equal(today(S, now).now, -40_000, 'зорилгын зарлага өрхөд нөлөөлөхгүй');
  S.bills[0].paid = ['2026-12']; S.tx.push(tx('out', 100_000, '2026-12-15', { bill: 'b' }));
  assert.equal(today(S, now).now, -40_000, 'төлбөр төлөхөд өдрийн хэмжээ өөрчлөгдөхгүй');
});

test('v2: сүүлийн өдөр бүх үлдэгдлийг "өнөөдөр зарцуул" гэхгүй; сарын дундаас эхэлсэн хүнд зөв', () => {
  const S = blank();
  S.paydays = [1];
  S.tx = [tx('in', 3_100_000, '2026-12-01')];
  const t = today(S, new Date(2026, 11, 31));
  assert.equal(t.perDay, 150_000);                                  // 100,000 × 1.5
  assert.equal(t.capped, true);
  assert.equal(today(S, new Date(2026, 11, 1)).perDay, 100_000);
  const N = blank(); N.paydays = [10]; N.tx = [tx('in', 700_000, '2026-12-27')];
  assert.equal(today(N, new Date(2026, 11, 27)).perDay, 50_000);    // 14 өдөр
});

test('v2: орлого бүртгээгүй бол сануулна', () => {
  const S = blank(); S.paydays = [10, 25]; S.tx = [tx('in', 1, '2026-12-10')];
  assert.equal(missedPay(S, new Date(2026, 11, 26)), '2026-12-25');
  assert.equal(missedPay(S, new Date(2026, 11, 14)), null);
  S.tx.push(tx('in', 1, '2026-12-24'));
  assert.equal(missedPay(S, new Date(2026, 11, 26)), null);
});

test('v2: жишээ өгөгдөл жилийн аль ч өдөр ойлгомжтой тоо гаргана', () => {
  for (let i = 0; i < 366; i++) {
    const now = new Date(2026, 11, 1 + i), S = sample(now), t = today(S, now);
    assert.ok(t.now > 0, `${t.date}: ${t.now}`);
    assert.ok(t.left > 0 && t.perDay >= 50_000 && t.perDay < 80_000, `${t.date}: өдөрт ${t.perDay}`);
    assert.equal(missedPay(S, now), null, t.date);
    assert.ok(S.tx.every((x) => x.date <= t.date), `${t.date}: ирээдүйн гүйлгээ`);
    assert.ok(waiting(S).length === 2, `${t.date}: ${waiting(S).length}`);
    assert.ok(goals(S).every((g) => g.pct > 5 && g.pct < 100));
    const r = report(S, t.month, now);
    assert.equal(r.rows.reduce((a, c) => a + c.sum, 0), r.total);
  }
});

test('v2: туслахууд', () => {
  assert.equal(daysIn('2028-02'), 29);
  assert.equal(addMonth('2026-12', 1), '2027-01');
  assert.equal(addMonth('2026-01', -1), '2025-12');
  assert.equal(fmt(-1234567), '−1,234,567₮');
  assert.equal(short(2_450_000), '2.45 сая₮');
  assert.equal(monthsTo(1_000_000, 300_000), 4);
  assert.equal(monthsTo(1, 0), Infinity);
  assert.equal(balance(blank(), 'home'), 0);
});
