import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, allocDelta, incomeSplits, buildLedger, fmt, fmtShort, fmtSigned, parseAmount, monthRange, spendLevel, dailyAllowance, ruleFor, withRule, cleanRules,
} from '../js/finance.js';
import * as fx from './fixture.mjs';
import { describe as describeRow } from '../js/finance.js';

const pick = (a) => ({ household: a.household, goal: a.goal, risk: a.risk });
const sum = (a) => a.household + a.goal + a.risk;

test('4,000,000₮ — яг зорилтоор хуваагдана', () => {
  const a = allocate(4_000_000);
  assert.deepEqual(pick(a), { household: 2_400_000, goal: 800_000, risk: 800_000 });
  assert.equal(a.excess, 0);
});

test('4,600,000₮ — илүүдэл 600,000₮ өрхөөс бусад 2 дансанд эзлэх хувиар', () => {
  const a = allocate(4_600_000);
  assert.equal(a.excess, 600_000);
  // 20:20 → 300,000 / 300,000
  assert.deepEqual(pick(a), { household: 2_400_000, goal: 1_100_000, risk: 1_100_000 });
  assert.equal(sum(a), 4_600_000);
});

test('3,800,000₮ — хувиар пропорциональ', () => {
  const a = allocate(3_800_000);
  assert.deepEqual(pick(a), { household: 2_280_000, goal: 760_000, risk: 760_000 });
  assert.equal(a.excess, 0);
});

test('бутархай үлдэгдэл эрсдэлийн санд орно', () => {
  const a = allocate(3_333_333);
  assert.equal(sum(a), 3_333_333);
  assert.deepEqual(pick(a), { household: 1_999_999, goal: 666_666, risk: 666_668 });

  const b = allocate(4_000_001);
  assert.equal(b.excess, 1);
  assert.equal(b.risk, 800_001);
  assert.equal(sum(b), 4_000_001);

  const c = allocate(4_000_031); // 31 → 15.5 / 15.5 → 15 / 15 + 1
  assert.deepEqual(pick(c), { household: 2_400_000, goal: 800_015, risk: 800_016 });
});

test('0 ба сөрөг орлого', () => {
  assert.equal(sum(allocate(0)), 0);
  assert.equal(sum(allocate(-5)), 0);
});

test('тестийн өгөгдөл: тоо ширхэг ба дүн', () => {
  const m = fx;
  const byMonth = (rows, mm) => rows.filter((r) => r.date.slice(5, 7) === mm);
  const total = (rows) => rows.reduce((s, r) => s + r.amount, 0);

  assert.equal(byMonth(m.expenses, '07').length, 16);
  assert.equal(byMonth(m.expenses, '08').length, 15);
  assert.equal(byMonth(m.expenses, '09').length, 15);
  assert.equal(total(byMonth(m.expenses, '07')), 2_174_500);
  assert.equal(total(byMonth(m.expenses, '08')), 2_324_000);
  assert.equal(total(byMonth(m.expenses, '09')), 2_221_000);

  assert.equal(total(byMonth(m.incomes, '07')), 4_000_000);
  assert.equal(total(byMonth(m.incomes, '08')), 4_600_000);
  assert.equal(total(byMonth(m.incomes, '09')), 3_800_000);

  const who = new Set(m.expenses.map((r) => r.created_by));
  assert.deepEqual([...who].sort(), [fx.ENKH, fx.TSETSGEE].sort());
});

test('үйлдлийн бүртгэлийн текст +/− тэмдэгтэй', () => {
  assert.equal(describeRow('expense', { amount: 45_000, category: 'food', note: 'Номин' }), '🛒 −45,000₮ зарлага · Хүнс · Номин');
  assert.equal(describeRow('income', { amount: 2_000_000, source: 'salary', note: '' }), '💼 +2,000,000₮ орлого · Цалин');
  assert.equal(describeRow('achievement', { emoji: '🏆', title: 'Хадгаламж 1 сая' }), '🏆 Амжилт: Хадгаламж 1 сая');
});

test('өрхийн дансны үлдэгдэл дараа сард шилжинэ (7–9-р сар)', () => {
  const m = fx;
  const L = buildLedger(m.incomes, m.expenses, { toMonth: '2026-10' });
  const at = (k) => L.find((r) => r.month === k);

  assert.equal(at('2026-07').carryIn, 0);
  assert.equal(at('2026-07').householdLeft, 225_500);
  assert.equal(at('2026-08').carryIn, 225_500);
  assert.equal(at('2026-08').available, 2_625_500);
  assert.equal(at('2026-08').householdLeft, 301_500);
  assert.equal(at('2026-09').carryIn, 301_500);
  assert.equal(at('2026-09').householdLeft, 360_500);

  // Орлогогүй 10-р сар: зөвхөн шилжсэн үлдэгдэл
  assert.equal(at('2026-10').income, 0);
  assert.equal(at('2026-10').available, 360_500);

  // Зорилтот, эрсдэлийн сан хуримтлагдана
  assert.deepEqual(at('2026-09').balances, {
    household: 360_500,
    goal: 800_000 + 1_100_000 + 760_000,
    risk: 800_000 + 1_100_000 + 760_000,
  });
});

test('хэтэрсэн зарцуулалт дараа сараас хасагдана', () => {
  const incomes = [
    { date: '2026-01-05', amount: 4_000_000 },
    { date: '2026-02-05', amount: 4_000_000 },
  ];
  const expenses = [
    { date: '2026-01-20', amount: 2_500_000 },
    { date: '2026-02-10', amount: 1_000_000 },
  ];
  const [jan, feb] = buildLedger(incomes, expenses);
  assert.equal(jan.householdLeft, -100_000);
  assert.equal(feb.carryIn, -100_000);
  assert.equal(feb.available, 2_300_000);
  assert.equal(feb.householdLeft, 1_300_000);
});

test('хоосон сар дундуур байсан ч шилжилт үргэлжилнэ, устгасан мөр тооцогдохгүй', () => {
  const L = buildLedger(
    [{ date: '2026-01-05', amount: 1_000_000 }, { date: '2026-03-05', amount: 1_000_000, deleted: true }],
    [{ date: '2026-01-10', amount: 100_000 }, { date: '2026-03-10', amount: 50_000 }],
  );
  assert.deepEqual(L.map((r) => r.month), ['2026-01', '2026-02', '2026-03']);
  assert.equal(L[1].carryIn, 500_000);
  assert.equal(L[2].income, 0);
  assert.equal(L[2].householdLeft, 450_000);
  assert.equal(L[2].balances.goal, 200_000);
});

test('формат ба туслах функцууд', () => {
  assert.equal(fmt(2_400_000), '2,400,000₮');
  assert.equal(fmt(-20_000), '-20,000₮');
  assert.equal(fmt(0), '0₮');
  assert.equal(parseAmount('2,400,000₮'), 2_400_000);
  assert.equal(fmtShort(1_330_000), '1.33 сая');
  assert.equal(fmtShort(2_000_000), '2 сая');
  assert.equal(fmtShort(237_500), '237.5 мян');
  assert.equal(fmtShort(665_000), '665 мян');
  assert.equal(fmtShort(-150_000), '-150 мян');
  assert.equal(fmtShort(500), '500₮');
  assert.equal(fmtSigned(500_000, 'income'), '+500,000₮');
  assert.equal(fmtSigned(45_000, 'expense'), '−45,000₮');
  assert.equal(parseAmount(''), 0);
  assert.deepEqual(monthRange('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.equal(spendLevel(500, 1000), 'ok');
  assert.equal(spendLevel(800, 1000), 'warn');
  assert.equal(spendLevel(950, 1000), 'bad');
  assert.equal(spendLevel(10, 0), 'bad');
});

// ---------- Санамсаргүй дүнгээр дүрмийг шалгах ----------
function rng(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

test('санамсаргүй 20,000 дүн: нийлбэр хадгалагдана, хувь ба илүүдлийн дүрэм биелнэ', () => {
  const r = rng(42);
  const PCT = { household: 60, goal: 20, risk: 20 };
  for (let i = 0; i < 20_000; i++) {
    const total = i < 200 ? i : Math.floor(r() * 12_000_000);
    const a = allocate(total);
    assert.equal(sum(a), total, `нийлбэр ${total}`);
    for (const k of Object.keys(PCT)) assert.ok(a[k] >= 0, `сөрөг ${k} ${total}`);

    if (total <= 4_000_000) {
      assert.equal(a.excess, 0);
      for (const k of ['household', 'goal']) {
        assert.ok(Math.abs(a[k] - (total * PCT[k]) / 100) < 1, `${k} ${total}`);
      }
      assert.ok(a.risk - (total * 20) / 100 < 5 && a.risk >= Math.floor((total * 20) / 100), `risk ${total}`);
    } else {
      const ex = total - 4_000_000;
      assert.equal(a.excess, ex);
      assert.equal(a.household, 2_400_000, `өрх илүүдэл авахгүй ${total}`);
      // илүүдэл 20:20 харьцаагаар
      assert.ok(Math.abs(a.goal - (800_000 + ex / 2)) < 1, `goal ${total}`);
      assert.ok(Math.abs(a.risk - (800_000 + ex / 2)) < 4, `risk ${total}`);
    }
  }
});

test('санамсаргүй 12 сарын гүйлгээ: шилжилт ба хуримтлал гинжин байдлаар зөв', () => {
  const r = rng(7);
  for (let run = 0; run < 300; run++) {
    const incomes = [], expenses = [];
    for (let m = 1; m <= 12; m++) {
      if (r() < 0.15) continue; // заримдаа хоосон сар
      const mm = String(m).padStart(2, '0');
      for (let j = 0; j < 1 + Math.floor(r() * 3); j++) incomes.push({ date: `2027-${mm}-0${1 + j}`, amount: Math.floor(r() * 2_500_000) + 1 });
      for (let j = 0; j < Math.floor(r() * 20); j++) expenses.push({ date: `2027-${mm}-1${j % 10}`, amount: Math.floor(r() * 300_000) + 1, deleted: r() < 0.05 });
    }
    const L = buildLedger(incomes, expenses, { toMonth: '2027-12' });
    let carry = 0;
    const acc = { goal: 0, risk: 0 };
    for (const row of L) {
      const inc = incomes.filter((x) => x.date.startsWith(row.month)).reduce((s, x) => s + x.amount, 0);
      const exp = expenses.filter((x) => !x.deleted && x.date.startsWith(row.month)).reduce((s, x) => s + x.amount, 0);
      assert.equal(row.income, inc);
      assert.equal(row.spent, exp);
      assert.equal(row.carryIn, carry);
      assert.equal(row.available, allocate(inc).household + carry);
      assert.equal(row.householdLeft, row.available - exp);
      carry = row.householdLeft;
      for (const k of Object.keys(acc)) { acc[k] += allocate(inc)[k]; assert.equal(row.balances[k], acc[k]); }
      assert.equal(row.balances.household, row.householdLeft);
    }
    // Нийт мөнгөний тэнцэл: бүх орлого = бүх зарлага + бүх дансны үлдэгдэл
    const last = L.at(-1);
    const totalIn = incomes.reduce((s, x) => s + x.amount, 0);
    const totalOut = expenses.filter((x) => !x.deleted).reduce((s, x) => s + x.amount, 0);
    assert.equal(totalIn, totalOut + Object.values(last.balances).reduce((s, v) => s + v, 0));
  }
});

test('allocDelta: нэг орлого данс бүрт хэд нэмснийг зөв харуулна', () => {
  // 3,500,000 → 4,100,000: 500,000 нь хувиар, 100,000 нь илүүдэл
  const d = allocDelta(3_500_000, 4_100_000);
  assert.deepEqual(d, { household: 300_000, goal: 150_000, risk: 150_000 });
  assert.equal(Object.values(d).reduce((a, b) => a + b, 0), 600_000);
  assert.deepEqual(allocDelta(0, 2_000_000), { household: 1_200_000, goal: 400_000, risk: 400_000 });
});

test('incomeSplits: 500,000₮ орлого → 3 дансны даалгавар', () => {
  const sp = incomeSplits([{ id: 'a', date: '2026-10-03', amount: 500_000, created_at: '2026-10-03T05:00:00Z' }]);
  assert.deepEqual(sp.a, { household: 300_000, goal: 100_000, risk: 100_000 });
});

test('incomeSplits: бүртгэсэн дарааллаар, сарын нийлбэр allocate-тэй тэнцэнэ', () => {
  const incomes = [
    // огноо нь эрт ч сүүлд бүртгэсэн — дарааллыг created_at тодорхойлно
    { id: 'c', date: '2026-10-01', amount: 600_000, created_at: '2026-10-20T00:00:00Z' },
    { id: 'a', date: '2026-10-05', amount: 3_500_000, created_at: '2026-10-05T00:00:00Z' },
    { id: 'x', date: '2026-10-06', amount: 999, created_at: '2026-10-06T00:00:00Z', deleted: true },
    { id: 'n', date: '2026-11-02', amount: 1_000_000, created_at: '2026-11-02T00:00:00Z' },
  ];
  const sp = incomeSplits(incomes);
  assert.deepEqual(sp.a, { household: 2_100_000, goal: 700_000, risk: 700_000 });
  // 3.5 сая → 4.1 сая: 500,000 хувиар + 100,000 илүүдэл
  assert.deepEqual(sp.c, { household: 300_000, goal: 150_000, risk: 150_000 });
  assert.equal(sp.x, undefined);
  assert.deepEqual(sp.n, pick(allocate(1_000_000))); // шинэ сар 0-ээс эхэлнэ

  const r = rng(11);
  for (let run = 0; run < 200; run++) {
    const rows = Array.from({ length: 1 + Math.floor(r() * 6) }, (_, i) => ({
      id: `i${i}`, date: '2027-03-15', amount: Math.floor(r() * 2_000_000) + 1, created_at: `2027-03-15T00:00:0${i}Z`,
    }));
    const s = incomeSplits(rows);
    const total = allocate(rows.reduce((t, x) => t + x.amount, 0));
    for (const k of Object.keys(pick(total))) assert.equal(rows.reduce((t, x) => t + s[x.id][k], 0), total[k]);
  }
});

test('describe: байршуулсан даалгаврын бүртгэл', () => {
  const income = { amount: 500_000, source: 'salary' };
  // хуучин 'savings' түлхүүр зорилтот гэж уншигдана
  assert.equal(describeRow('transfer', { income, items: [{ account: 'savings', amount: 50_000 }] }),
    '🎯 Зорилтот 50,000₮ · 💼 Цалин +500,000₮-ийн хуваарилалт');
  assert.equal(describeRow('transfer', { income, items: [{ account: 'goal', amount: 100_000 }, { account: 'risk', amount: 100_000 }] }),
    '🎯 100,000₮, 🛡️ 100,000₮ · 💼 Цалин +500,000₮-ийн хуваарилалт');
});

test('хуримтлалын данснаас гаргасан зарлага тухайн дансаас хасагдана, өрхөд нөлөөлөхгүй', () => {
  const incomes = [
    { id: 'i1', date: '2026-07-05', amount: 4_000_000 },
    { id: 'i2', date: '2026-08-05', amount: 4_000_000 },
  ];
  const expenses = [
    { id: 'e1', date: '2026-07-10', amount: 1_000_000, category: 'food' },                      // хуучин мөр: account байхгүй → өрх
    { id: 'e2', date: '2026-07-20', amount: 150_000, category: 'transport', account: 'travel' },
    { id: 'e3', date: '2026-08-02', amount: 300_000, category: 'health', account: 'risk' },
    { id: 'e4', date: '2026-08-03', amount: 50_000, category: 'other', account: 'household' },
    { id: 'e5', date: '2026-08-04', amount: 999_000, category: 'other', account: 'savings', deleted: true },
  ];
  const [jul, aug] = buildLedger(incomes, expenses);

  assert.equal(jul.spent, 1_000_000);
  assert.equal(jul.householdLeft, 1_400_000);
  assert.deepEqual(jul.withdrawn, { goal: 150_000, risk: 0 }); // хуучин 'travel' → зорилтот
  assert.equal(jul.fundSpent, 150_000);
  assert.deepEqual(jul.balances, { household: 1_400_000, goal: 650_000, risk: 800_000 });

  assert.equal(aug.spent, 50_000);
  assert.equal(aug.householdLeft, 1_400_000 + 2_400_000 - 50_000);
  assert.equal(aug.fundSpent, 300_000);
  assert.deepEqual(aug.balances, { household: 3_750_000, goal: 1_450_000, risk: 1_300_000 });
});

test('хуримтлалын данс хасах руу орж болно (хэтэрсэн)', () => {
  const [m] = buildLedger([{ id: 'i', date: '2026-07-01', amount: 1_000_000 }],
    [{ id: 'e', date: '2026-07-02', amount: 280_000, category: 'other', account: 'goal' }]);
  assert.equal(m.balances.goal, 200_000 - 280_000);
  assert.equal(m.householdLeft, 600_000);
});

test('describe: хуримтлалын данснаас гаргасан зарлага', () => {
  assert.equal(describeRow('expense', { amount: 450_000, category: 'transport', account: 'travel', note: 'Тийз' }),
    '🚗 −450,000₮ зарлага · 🎯 Зорилтот данснаас · Тээвэр · Тийз');
  assert.equal(describeRow('expense', { amount: 45_000, category: 'food', account: 'household', note: '' }), '🛒 −45,000₮ зарлага · Хүнс');
});

// ---------- Орлогын төрлийн тохиргоо ----------
import { cleanAlloc, splitByPct, applyIncomeTypes, sourceOf as srcOf, allocLabel } from '../js/finance.js';

test('allocate uses the household target when one is passed, and 4 million when it is not', () => {
  const custom = allocate(3_600_000, 3_000_000);
  assert.equal(custom.excess, 600_000);
  assert.equal(custom.household, 1_800_000);
  assert.equal(custom.goal, 900_000);
  assert.equal(custom.risk, 900_000);
  const standard = allocate(3_600_000);
  assert.equal(standard.excess, 0);
  assert.equal(standard.total, 3_600_000);
});

test('cleanAlloc: нийлбэр 100, бүхэл, 0–100 байх ёстой', () => {
  assert.deepEqual(cleanAlloc({ household: 0, goal: 50, risk: 50 }), { household: 0, goal: 50, risk: 50 });
  // хуучин хадгаламж/аяллын хувь зорилтот руу нэгдэнэ
  assert.deepEqual(cleanAlloc({ household: 0, savings: 50, travel: 25, goal: 25 }), { household: 0, goal: 100, risk: 0 });
  assert.equal(cleanAlloc({ household: 60, savings: 30 }), null);   // 90
  assert.equal(cleanAlloc({ household: 50.5, savings: 49.5 }), null);
  assert.equal(cleanAlloc({ household: 120, savings: -20 }), null);
  assert.equal(cleanAlloc(null), null);
});

test('splitByPct: үлдэгдэл хамгийн их хувьтай дансанд, нийлбэр хадгалагдана', () => {
  const sp = splitByPct(100_001, { household: 0, goal: 50, risk: 50 });
  assert.deepEqual(sp, { household: 0, goal: 50_001, risk: 50_000 });
  assert.equal(allocLabel({ household: 0, goal: 50, risk: 50 }), '🎯 50% · 🛡️ 50%');
  assert.equal(allocLabel({ savings: 10, travel: 5, goal: 5, household: 60, risk: 20 }), '🏠 60% · 🎯 20% · 🛡️ 20%');
  assert.equal(allocLabel(null), 'стандарт дүрэм');
});

test('өөрийн хувьтай орлого 4 саяын дүрэмд орохгүй, шууд хувиар хуваагдана', () => {
  const bonus = { household: 0, goal: 50, risk: 50 };
  const incomes = [
    { id: 's', date: '2026-10-01', amount: 4_000_000, source: 'salary', created_at: '2026-10-01T00:00:00Z' },
    { id: 'b', date: '2026-10-10', amount: 600_000, source: 'bonus', alloc: bonus, created_at: '2026-10-10T00:00:00Z' },
  ];
  const [row] = buildLedger(incomes, []);
  assert.equal(row.income, 4_600_000);
  assert.equal(row.excess, 0); // урамшуулал илүүдэлд тооцогдохгүй
  assert.deepEqual(pick(row.alloc), { household: 2_400_000, goal: 1_100_000, risk: 1_100_000 });
  assert.deepEqual(pick(row.std), pick(allocate(4_000_000)));
  const sp = incomeSplits(incomes);
  assert.deepEqual(sp.b, { household: 0, goal: 300_000, risk: 300_000 });
  for (const k of Object.keys(sp.s)) assert.equal(sp.s[k] + sp.b[k], row.alloc[k]);
});

test('applyIncomeTypes: нэр, эможи, хувь; хоосон бол анхны утга', () => {
  applyIncomeTypes([{ key: 'bonus', name: '  Шагнал ', emoji: '🏆', alloc: { savings: 100 } }, { key: 'side', name: '', alloc: { savings: 40 } }]);
  assert.equal(srcOf('bonus').name, 'Шагнал');
  assert.equal(srcOf('bonus').emoji, '🏆');
  assert.deepEqual(srcOf('bonus').alloc, { household: 0, goal: 100, risk: 0 });
  assert.equal(srcOf('side').name, 'Нэмэлт орлого');
  assert.equal(srcOf('side').alloc, null); // 40% ≠ 100 → стандарт
  applyIncomeTypes([]);
  assert.equal(srcOf('bonus').name, 'Урамшуулал');
  assert.equal(srcOf('bonus').alloc, null);
});

// ---------- Орлогыг нэг дансанд шууд ----------
import { directAlloc, directAccount } from '../js/finance.js';

test('орлогыг нэг дансанд шууд: хуваарилахгүй, зорилтын илүүдэлд тооцогдохгүй', () => {
  assert.deepEqual(directAlloc('goal'), { household: 0, goal: 100, risk: 0 });
  const incomes = [
    { id: 's', date: '2026-12-01', amount: 4_000_000, source: 'salary', created_at: '2026-12-01T00:00:00Z' },
    { id: 'g', date: '2026-12-05', amount: 300_000, source: 'bonus', alloc: directAlloc('goal'), created_at: '2026-12-05T00:00:00Z' },
    { id: 'h', date: '2026-12-06', amount: 50_000, source: 'other', alloc: directAlloc('household'), created_at: '2026-12-06T00:00:00Z' },
  ];
  assert.equal(directAccount(incomes[0]), null);
  assert.equal(directAccount(incomes[1]), 'goal');
  assert.equal(directAccount({ alloc: { household: 50, goal: 50, risk: 0 } }), null); // хуваасан бол шууд биш
  const [row] = buildLedger(incomes, []);
  assert.equal(row.income, 4_350_000);
  assert.equal(row.excess, 0);
  assert.deepEqual(pick(row.alloc), { household: 2_450_000, goal: 1_100_000, risk: 800_000 });
  const sp = incomeSplits(incomes);
  assert.deepEqual(sp.g, { household: 0, goal: 300_000, risk: 0 });
  assert.equal(describeRow('income', incomes[1]), '🎁 +300,000₮ орлого · 🎯 Зорилтот дансанд шууд · Урамшуулал');
});

test('өдрийн зарцуулах дүн: өнөөдрийг оруулаад сар дуустал, доош тоймлоно', () => {
  assert.equal(dailyAllowance(1_675_800, '2026-12-22'), 167_000); // 10 өдөр
  assert.equal(dailyAllowance(50_000, '2026-12-31'), 50_000);     // сүүлийн өдөр
  assert.equal(dailyAllowance(29_000, '2028-02-10'), 1_400);      // өндөр жил: 20 өдөр
  assert.equal(dailyAllowance(0, '2026-12-22'), 0);
  assert.equal(dailyAllowance(-5_000, '2026-12-22'), 0);
});

const RULES = [{ from: '2026-11', household: 50, goal: 30, risk: 20 }];
const inc = (id, date, amount, extra = {}) => ({ id, date, amount, source: 'salary', created_at: `${date}T00:00:00Z`, ...extra });

test('хуваарилалтын дүрэм: солисон сараас хойш л үйлчилнэ, өмнөх сарууд хэвээр', () => {
  const incomes = [inc('a', '2026-10-05', 1_000_000), inc('b', '2026-11-05', 1_000_000)];
  const [oct, nov] = buildLedger(incomes, [], { target: 4_000_000, rules: RULES });
  assert.deepEqual([oct.alloc.household, oct.alloc.goal, oct.alloc.risk], [600_000, 200_000, 200_000]);
  assert.deepEqual([nov.alloc.household, nov.alloc.goal, nov.alloc.risk], [500_000, 300_000, 200_000]);
  const splits = incomeSplits(incomes, 4_000_000, RULES);
  assert.deepEqual(splits.a, { household: 600_000, goal: 200_000, risk: 200_000 });
  assert.deepEqual(splits.b, { household: 500_000, goal: 300_000, risk: 200_000 });
});

test('хуваарилалтын дүрэм: ямар ч хувь, дүнд мөнгө алга болохгүй, даалгавар дэвтэртэй тэнцэнэ', () => {
  for (const [household, goal, risk] of [[60, 20, 20], [100, 0, 0], [0, 100, 0], [70, 30, 0], [33, 33, 34], [0, 0, 100], [81, 0, 19]]) {
    const rules = [{ from: '2026-01', household, goal, risk }];
    for (const target of [4_000_000, 1_234_567]) {
      const incomes = [inc('a', '2026-11-01', 999_999), inc('b', '2026-11-02', 3_333_331), inc('c', '2026-11-03', 777)];
      const [m] = buildLedger(incomes, [], { target, rules });
      const sp = Object.values(incomeSplits(incomes, target, rules));
      for (const k of ['household', 'goal', 'risk']) {
        assert.ok(Number.isInteger(m.alloc[k]) && m.alloc[k] >= 0, `${k} ${household}/${goal}/${risk}`);
        assert.equal(sp.reduce((s, x) => s + x[k], 0), m.alloc[k]);
      }
      assert.equal(m.alloc.household + m.alloc.goal + m.alloc.risk, 999_999 + 3_333_331 + 777);
      if (!goal) assert.equal(m.alloc.goal, 0);
      if (!risk) assert.equal(m.alloc.risk, 0);
    }
  }
});

test('withRule: ирээдүйн төлөвлөгөөг орлоно, өнгөрснийг үлдээнэ, буруу мөрийг алгасна', () => {
  const next = withRule(RULES, '2027-01', { household: 40, goal: 40, risk: 20 });
  assert.equal(next.length, 2);
  assert.equal(ruleFor('2026-12', next).household, 50);
  assert.equal(ruleFor('2027-03', next).household, 40);
  assert.equal(ruleFor('2026-10', next).household, 60);
  assert.deepEqual(withRule(next, '2026-12', { household: 50, goal: 30, risk: 20 }), RULES);
  assert.deepEqual(cleanRules([{ from: 'x', household: 100 }, { from: '2026-01', household: 90 }, null, { from: '2026-13', household: 100 }]), []);
  assert.deepEqual(cleanRules(undefined), []);
});
