import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, plan, month, curve, fixed, upcoming, yearly, balance, worth, loanMonths, saving, parseBank, iso, mon, addMonth, short, fmt } from '../design/v3/logic.js';
import { sample } from '../design/v3/sample.js';

const mk = () => { const S = blank(); S.plan.income = 3_000_000; S.plan.fixed = [{ id: 'f', name: 'Түрээс', amount: 900_000, day: 5, cat: 'home', acc: 'main' }]; S.plan.yearly = [{ id: 'y', name: 'Цагаан сар', amount: 1_200_000, month: 2 }]; S.accounts.push({ id: 's', kind: 'save', name: 'Нөөц', open: 0, monthly: 200_000 }); return S; };
const out = (amount, date, x = {}) => ({ id: `${amount}${date}`, type: 'out', cat: 'food', amount, date, acc: 'main', ...x });

test('v3: уян зардал = орлого − тогтмол − хааяа/12 − хуримтлал', () => {
  const S = mk(); assert.equal(plan(S, '2026-12').flex, 1_800_000);
  S.start = '2026-12-17'; assert.equal(plan(S, '2026-12').flex, 871_000); assert.equal(plan(S, '2027-01').flex, 1_800_000);
  S.plan.income = 500_000; assert.equal(plan(S, '2027-01').flex, 0); assert.equal(plan(S, '2027-01').over, true);
});
test('v3: тогтмол, хааяа гардаг, шилжүүлэг уян зардалд орохгүй', () => {
  const S = mk(); S.tx = [out(100_000, '2026-12-02'), out(900_000, '2026-12-05', { fixed: 'f' }), out(50_000, '2026-12-06', { yearly: 'y' }), out(200_000, '2026-12-07', { type: 'move', to: 's' }), out(70_000, '2026-11-30')];
  const r = month(S, '2026-12', new Date(2026, 11, 22));
  assert.equal(r.flexSpent, 100_000); assert.equal(r.left, 1_700_000); assert.equal(r.daysLeft, 10); assert.equal(r.perDay, 170_000); assert.equal(r.spent, 1_050_000);
  assert.equal(curve(S, '2026-12', 6).at(-1), 1_050_000); assert.equal(curve(S, '2026-11').length, 30);
  assert.equal(balance(S, S.accounts[0]), -1_320_000); assert.equal(balance(S, S.accounts[2]), 200_000); assert.equal(saving(S, '2026-12')[0].need, 0);
});
test('v3: төлөх төлбөр: хоцорсон, төлсөн, дараа сар, эхлэхээс өмнөх', () => {
  const S = mk(), now = new Date(2026, 11, 27);
  assert.deepEqual(upcoming(S, now).map((f) => [f.date, f.days]), [['2026-12-05', -22], ['2027-01-05', 9]]);
  S.tx.push(out(900_000, '2026-12-05', { fixed: 'f' })); assert.deepEqual(upcoming(S, now).map((f) => f.date), ['2027-01-05']);
  S.tx = []; S.start = '2026-12-20'; assert.deepEqual(upcoming(S, now).map((f) => f.date), ['2027-01-05']);
  S.plan.fixed[0].day = 31; assert.equal(fixed(S, '2027-02', now)[0].date, '2027-02-28');
});
test('v3: хааяа гардаг зардал: дараагийн хугацаа, бэлэн байх дүн', () => {
  const [y] = yearly(mk(), new Date(2026, 11, 27)); assert.deepEqual([y.due, y.months, y.each, y.ready], ['2027-02', 2, 100_000, 1_000_000]);
  assert.equal(yearly(mk(), new Date(2027, 1, 3))[0].months, 0); assert.equal(yearly(mk(), new Date(2027, 2, 3))[0].months, 11);
});
test('v3: зээл: хүүг хасаад үндсэн өр буурна', () => {
  const S = blank(), a = { id: 'l', kind: 'loan', open: 1_200_000, rate: 12 }; S.accounts.push(a);
  S.tx = [out(112_000, '2026-12-05', { loan: 'l' })]; assert.equal(balance(S, a), 1_100_000); assert.equal(balance(S, a, '2026-12-01'), 1_200_000);
  assert.equal(worth(S).debt, 1_100_000); assert.equal(loanMonths(1_200_000, 0, 100_000), 12); assert.equal(loanMonths(1_000_000, 24, 10_000), Infinity); assert.equal(loanMonths(1_000_000, 12, 88_849), 12);
});
test('v3: банкны мэдэгдэл', () => {
  const f = (s) => { const r = parseBank(s); return r && [r.type, r.amount, r.cat]; };
  assert.deepEqual(f('5012***789 dansnaas zarlaga 42,500.00 MNT. Utga: NOMIN SUPERMARKET. Uldegdel: 1,284,300.00 MNT 2026-12-27 18:22'), ['out', 42_500, 'food']);
  assert.deepEqual(f('Таны 5012345678 дансанд 1,050,000.00₮ орлого орлоо. Утга: цалин. Үлдэгдэл 1,734,300.00₮'), ['in', 1_050_000, 'salary']);
  assert.deepEqual(f('Картын гүйлгээ: 8900₮, CU, 2026.12.27. Үлдэгдэл: 684,300₮'), ['out', 8_900, 'food']);
  assert.deepEqual(f('Зарлага -60,000 Шунхлай ШТС'), ['out', 60_000, 'car']);
  assert.equal(f('Сайн уу, маргааш уулзъя'), null); assert.equal(f('Нэг удаагийн код 482913'), null); assert.equal(f(''), null);
});
test('v3: жишээ өрх жилийн аль ч өдөр бодит харагдана', () => {
  for (let i = 0; i < 366; i++) {
    const now = new Date(2026, 11, 27 + i, 12), S = sample(now), m = mon(iso(now)), r = month(S, m, now);
    assert.ok(r.flex > 1_800_000 && r.flex < 2_100_000); assert.ok(r.left > 0, `${iso(now)} үлдэгдэл ${r.left}`);
    assert.ok(S.tx.every((t) => t.date <= iso(now) && t.amount > 0)); assert.ok(upcoming(S, now).every((f) => f.days >= 0)); assert.ok(upcoming(S, now, 31).length > 0);
    assert.ok(worth(S).net > worth(S, `${addMonth(m, -5)}-31`).net);
    const lim = Object.values(S.plan.limits); assert.ok(lim.every((x) => x >= 40_000)); assert.ok(Math.abs(lim.reduce((a, b) => a + b, 0) - r.flex) < 60_000, `${iso(now)} хязгаар`);
  }
});
test('v3: бичиглэл', () => { assert.equal(fmt(-1234567), '−1,234,567₮'); assert.equal(short(7_500_000), '7.5 сая'); assert.equal(short(45_000), '45 мянга'); });
