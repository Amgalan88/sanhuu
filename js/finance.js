// Санхүүгийн цэвэр логик — DOM, сүлжээнээс хамааралгүй тул unit test хийхэд хялбар.
// Хуваарилалтыг хадгалдаггүй: орлого/зарлагаас үргэлж дахин тооцоолно.

// Шинэ өрхийн анхны сарын зорилт. Өрх бүрийн бодит зорилт households.monthly_target-аас ирнэ.
export const TARGET = 4_000_000;

export const ACCOUNTS = [
  { key: 'household', name: 'Өрхийн хэрэглээ', short: 'Өрх',       emoji: '🏠', pct: 60, color: '#f2c14e', from: 'Өрхийн данснаас', to: 'Өрхийн дансанд' },
  { key: 'goal',      name: 'Зорилтот',        short: 'Зорилтот',   emoji: '🎯', pct: 20, color: '#b388ff', from: 'Зорилтот данснаас', to: 'Зорилтот дансанд' },
  { key: 'risk',      name: 'Эрсдэлийн сан',   short: 'Эрсдэл',    emoji: '🛡️', pct: 20, color: '#ff7a59', from: 'Эрсдэлийн сангаас', to: 'Эрсдэлийн санд' },
];

export const SAVING_KEYS = ['goal', 'risk'];

// Хуучин 🏦 Хадгаламж, ✈️ Аялал дансууд 🎯 Зорилтот дансанд нэгдсэн.
// Өмнөх бүртгэл (зарлага, байршуулсан даалгавар, хувийн тохиргоо) дахь эдгээр түлхүүрийг goal гэж уншина.
export const MERGED_INTO = { savings: 'goal', travel: 'goal' };
export const accountKey = (k) => MERGED_INTO[k] || k;

export const EXPENSE_CATEGORIES = [
  { key: 'food',      emoji: '🛒', name: 'Хүнс' },
  { key: 'housing',   emoji: '💡', name: 'Орон сууц/төлбөр', short: 'Орон сууц' },
  { key: 'transport', emoji: '🚗', name: 'Тээвэр' },
  { key: 'health',    emoji: '💊', name: 'Эрүүл мэнд' },
  { key: 'kids',      emoji: '🧸', name: 'Хүүхэд' },
  { key: 'comm',      emoji: '📱', name: 'Холбоо' },
  { key: 'other',     emoji: '🧺', name: 'Бусад' },
];

// Орлогын төрөл. name, emoji, alloc-ийг тохиргооноос (applyIncomeTypes) сольж болно.
// alloc: null → стандарт дүрэм (4 саяын зорилт), эсвэл { household, goal, risk } хувь (нийлбэр 100).
export const INCOME_SOURCES = [
  { key: 'salary', emoji: '💼', name: 'Цалин', alloc: null },
  { key: 'bonus',  emoji: '🎁', name: 'Урамшуулал', alloc: null },
  { key: 'side',   emoji: '🧑‍💻', name: 'Нэмэлт орлого', alloc: null },
  { key: 'other',  emoji: '💵', name: 'Бусад', alloc: null },
];
export const DEFAULT_SOURCES = Object.fromEntries(INCOME_SOURCES.map((s) => [s.key, { ...s }]));

/** Хувийн хуваарилалт зөв эсэх: бүх данс (хуучин түлхүүрийг нэгтгэнэ), 0–100 бүхэл, нийлбэр 100. Зөв бол цэвэрлэсэн хуулбар, үгүй бол null. */
export function cleanAlloc(a) {
  if (!a || typeof a !== 'object') return null;
  const out = Object.fromEntries(ACCOUNTS.map((x) => [x.key, 0]));
  for (const [k, raw] of Object.entries(a)) {
    const key = accountKey(k);
    if (!(key in out)) continue;
    const v = Number(raw ?? 0);
    if (!Number.isInteger(v) || v < 0 || v > 100) return null;
    out[key] += v; // хуучин хадгаламж/аяллын хувь зорилтот руу нэмэгдэнэ
  }
  return Object.values(out).reduce((x, y) => x + y, 0) === 100 ? out : null;
}

/** Тохиргооны мөрүүдийг ({ key, name, emoji, alloc }) INCOME_SOURCES-д хэрэглэнэ. Хоосон бол анхны утга. */
export function applyIncomeTypes(rows = []) {
  const base = Object.values(DEFAULT_SOURCES).map((d) => {
    const r = rows.find((x) => x.key === d.key) || {};
    return { key: d.key, emoji: cleanEmoji(r.emoji, d.emoji), name: String(r.name ?? '').trim().slice(0, 40) || d.name, alloc: cleanAlloc(r.alloc) };
  });
  const own = rows.filter((r) => isCustomKey(r.key) && String(r.name ?? '').trim()).sort(byCreated).map((r) => ({
    key: r.key, emoji: cleanEmoji(r.emoji, '💵'), name: String(r.name).trim().slice(0, 40), alloc: cleanAlloc(r.alloc), custom: true, archived: !!r.archived,
  }));
  INCOME_SOURCES.splice(0, INCOME_SOURCES.length, ...base.slice(0, -1), ...own, base.at(-1)); // "Бусад" үргэлж сүүлд
}

// ---------- Өрхийн ерөнхий хуваарилалтын дүрэм ----------
// households.alloc_rules: [{ from: '2027-01', household, goal, risk, …нэмсэн данс }] — тухайн сараас эхлэн хүчинтэй.
// Дүрэм солиход өмнөх саруудын тооцоо хэвээр үлдэнэ. Хоосон бол анхны 60/20/20.
export const DEFAULT_ALLOC = Object.fromEntries(ACCOUNTS.map((a) => [a.key, a.pct]));

/** Зөв мөрүүдийг сараар нь эрэмбэлнэ, буруу мөрийг алгасна. */
export function cleanRules(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((r) => ({ from: String(r?.from ?? ''), ...cleanAlloc(r) }))
    .filter((r) => /^\d{4}-(0[1-9]|1[0-2])$/.test(r.from) && 'household' in r)
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

/** Тухайн сард үйлчлэх хувь: { household, goal, risk } */
export function ruleFor(month, rules) {
  const hit = cleanRules(rules).filter((r) => r.from <= month).at(-1);
  return hit ? Object.fromEntries(ACCOUNTS.map((a) => [a.key, hit[a.key] || 0])) : { ...DEFAULT_ALLOC };
}

/** from сараас шинэ хувь мөрдөнө. Түүнээс хойшхи өмнөх төлөвлөгөөг орлоно, өнгөрсөн сард хүрэхгүй. */
export function withRule(rules, from, alloc) {
  const past = cleanRules(rules).filter((r) => r.from < from);
  const now = ruleFor(from, past);
  return ACCOUNTS.every((a) => now[a.key] === (alloc[a.key] || 0)) ? past : [...past, { from, ...alloc }];
}

/** Орлогыг хувиар хуваана: доош тоймлоод үлдэгдлийг хамгийн их хувьтай дансанд. */
export function splitByPct(amount, pctMap) {
  const total = Math.max(0, Math.trunc(Number(amount) || 0));
  const out = Object.fromEntries(ACCOUNTS.map((a) => [a.key, Math.floor((total * (pctMap[a.key] || 0)) / 100)]));
  const top = ACCOUNTS.reduce((b, a) => ((pctMap[a.key] || 0) > (pctMap[b.key] || 0) ? a : b)).key;
  out[top] += total - Object.values(out).reduce((x, y) => x + y, 0);
  return out;
}

/** "🏠 60% · 🏦 10% …" — 0%-ийг алгасна. null бол стандарт дүрэм. */
export function allocLabel(a) {
  const c = cleanAlloc(a);
  if (!c) return 'стандарт дүрэм';
  return ACCOUNTS.filter((x) => c[x.key]).map((x) => `${x.emoji} ${c[x.key]}%`).join(' · ');
}

/** Орлогыг нэг дансанд шууд (100%) оруулах хувь: { household: 0, goal: 100, risk: 0 } */
export const directAlloc = (key) => Object.fromEntries(ACCOUNTS.map((a) => [a.key, a.key === key ? 100 : 0]));

/** Орлого нэг дансанд шууд орсон бол тэр дансны түлхүүр, хуваарилагдсан бол null */
export function directAccount(r) {
  const rule = incomeRule(r);
  return rule ? ACCOUNTS.find((a) => rule[a.key] === 100)?.key ?? null : null;
}

/** Орлогын мөр өөрийн хувьтай бол тэр хувь (бүртгэх үед хадгалсан), үгүй бол null (стандарт дүрэм). */
export const incomeRule = (r) => cleanAlloc(r?.alloc);

/** Зарлагыг аль данснаас гаргасан: хуучин мөрөнд account байхгүй бол өрхийн данс. */
export const expenseAccount = (r) => (SAVING_KEYS.includes(accountKey(r?.account)) ? accountKey(r.account) : 'household');

// ---------- Өрхийн өөрөө нэмсэн данс, зарлагын төрөл ----------
// Нэмсэн данс хуримтлалын данс шиг ажиллана: сар бүр хуримтлагдаж, зөвхөн өөрийн зарлагаар хасагдана.
// Хассан (archived) зүйл жагсаалтад үлдэнэ — хуучин гүйлгээ, тооцоо өөрчлөгдөхгүй.
const TONES = ['#2fa8a0', '#e87fb0', '#5b8def', '#7fb24a', '#c98a4b', '#8b97ad'];
const BASE_ACCOUNTS = [...ACCOUNTS];
const BASE_CATEGORIES = [...EXPENSE_CATEGORIES];
export const isCustomKey = (k) => /^c_[a-z0-9]{8}$/.test(String(k));
const cleanEmoji = (e, fallback) => (e && !/[<>&"'\s]/.test(e) ? String(e) : fallback);
const byCreated = (a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) || (a.key < b.key ? -1 : 1);

/** Дансны нэрийг өгүүлбэрт залгах: "Машин данснаас", "Өрхийн данс" → "Өрхийн данснаас" */
function accountForms(name) {
  if (/данс$/i.test(name)) return { from: `${name}наас`, to: `${name}анд` };
  if (/(^|\s)сан$/i.test(name)) return { from: `${name}гаас`, to: `${name}д` };
  return { from: `${name} данснаас`, to: `${name} дансанд` };
}

/** household_items мөрүүдийг ({ kind, key, name, emoji, archived, created_at }) ACCOUNTS, EXPENSE_CATEGORIES-д нэмнэ. */
export function applyCustomItems(rows = []) {
  const pickKind = (kind) => rows.filter((r) => r.kind === kind && isCustomKey(r.key) && String(r.name ?? '').trim()).sort(byCreated);
  const accounts = pickKind('account').map((r, i) => {
    const name = String(r.name).trim().slice(0, 40);
    return {
      key: r.key, name, short: name, emoji: cleanEmoji(r.emoji, '🏦'), pct: 0, color: TONES[i % TONES.length], tone: (i % TONES.length) + 1,
      ...accountForms(name), custom: true, archived: !!r.archived,
    };
  });
  ACCOUNTS.splice(0, ACCOUNTS.length, ...BASE_ACCOUNTS, ...accounts);
  SAVING_KEYS.splice(0, SAVING_KEYS.length, ...ACCOUNTS.slice(1).map((a) => a.key));
  for (const k of Object.keys(DEFAULT_ALLOC)) delete DEFAULT_ALLOC[k];
  for (const a of ACCOUNTS) DEFAULT_ALLOC[a.key] = a.pct;

  const cats = pickKind('category').map((r) => ({
    key: r.key, name: String(r.name).trim().slice(0, 40), emoji: cleanEmoji(r.emoji, '🧺'), custom: true, archived: !!r.archived,
  }));
  // "Бусад" үргэлж сүүлд: categoryOf үл таних түлхүүрийг түүн рүү буулгадаг
  EXPENSE_CATEGORIES.splice(0, EXPENSE_CATEGORIES.length, ...BASE_CATEGORIES.slice(0, -1), ...cats, BASE_CATEGORIES.at(-1));
}

/** Сонгуулах жагсаалт: хассан зүйлгүй */
export const activeOf = (list) => list.filter((x) => !x.archived);

export const categoryOf = (key) => EXPENSE_CATEGORIES.find((c) => c.key === key) || EXPENSE_CATEGORIES.at(-1);
export const accountOf = (key) => ACCOUNTS.find((a) => a.key === accountKey(key)) || ACCOUNTS[0];
export const sourceOf = (key) => INCOME_SOURCES.find((c) => c.key === key) || INCOME_SOURCES.at(-1);

/**
 * Сарын нийт орлогыг дансуудад хуваана. pct — тухайн сарын хувь (анхны утга 60 / 20 / 20).
 * target — тухайн өрхийн сарын зорилт. Өгөөгүй бол шинэ өрхийн анхны утга.
 * - Зорилт хүртэл: хувиар пропорциональ.
 * - Зорилтоос илүү: илүүдлийг хуримтлалын дансуудад эзлэх хувиар нь (20:20 → 50% / 50%) нэмнэ.
 *   Хуримтлалын хувь 0 бол илүүдэл өрхийн дансанд үлдэнэ.
 * - Бутархайн үлдэгдэл эрсдэлийн санд; тэр 0% бол хамгийн их хувьтай дансанд.
 */
export function allocate(total, target = TARGET, rule = DEFAULT_ALLOC) {
  const pct = Object.fromEntries(ACCOUNTS.map((a) => [a.key, rule[a.key] || 0]));
  total = Math.max(0, Math.trunc(Number(total) || 0));
  const cap = Math.max(0, Math.trunc(Number(target)));
  const goal = Number.isFinite(cap) ? cap : TARGET;
  const base = Math.min(total, goal);
  const excess = total - base;
  const out = Object.fromEntries(ACCOUNTS.map((a) => [a.key, Math.floor((base * pct[a.key]) / 100)]));
  const saving = SAVING_KEYS.reduce((s, k) => s + pct[k], 0);
  if (excess && saving) for (const k of SAVING_KEYS) out[k] += Math.floor((excess * pct[k]) / saving);

  const used = ACCOUNTS.reduce((s, a) => s + out[a.key], 0);
  const rest = pct.risk ? 'risk' : ACCOUNTS.reduce((b, a) => (pct[a.key] > pct[b.key] ? a : b)).key;
  out[excess && !saving ? 'household' : rest] += total - used;
  return { ...out, total, excess };
}

// ---------- Огноо ----------

export const monthKey = (date) => String(date).slice(0, 7);

export function addMonths(key, n) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function monthRange(from, to) {
  const out = [];
  for (let k = from; k <= to; k = addMonths(k, 1)) out.push(k);
  return out;
}

export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function monthLabel(key, withYear = true) {
  const [y, m] = key.split('-').map(Number);
  return withYear ? `${y} оны ${m}-р сар` : `${m}-р сар`;
}

/** Сар дуустал өдөрт дунджаар хэдийг зарцуулж болох (өнөөдрийг оруулаад). Доош тоймлоно. */
export function dailyAllowance(left, today) {
  if (!(left > 0)) return 0;
  const [y, m, d] = today.split('-').map(Number);
  const perDay = left / (new Date(y, m, 0).getDate() - d + 1);
  const step = perDay >= 10_000 ? 1_000 : 100;
  return Math.floor(perDay / step) * step;
}

// ---------- Дэвтэр (ledger) ----------

/**
 * Сар бүрийн хуваарилалт, өрхийн дансны шилжилт, хуримтлалыг тооцоолно.
 * Өрхийн дансны үлдэгдэл (хасах байж болно) дараа сарын өрхийн дансанд шилжинэ.
 * 🎯 Зорилтот, 🛡️ Эрсдэлийн сан сар бүр хуримтлагдана; тэдгээрээс гаргасан зарлага (account) тухайн дансаас хасагдана.
 * spent — зөвхөн өрхийн дансны зарлага, withdrawn — хуримтлалын данс бүрээс гаргасан зарлага.
 */
export function buildLedger(incomes, expenses, { toMonth, target = TARGET, rules = [] } = {}) {
  const inc = incomes.filter((r) => !r.deleted);
  const exp = expenses.filter((r) => !r.deleted);
  const keys = [...inc, ...exp].map((r) => monthKey(r.date));
  if (toMonth) keys.push(toMonth);
  if (!keys.length) return [];

  const first = keys.reduce((a, b) => (a < b ? a : b));
  const last = keys.reduce((a, b) => (a > b ? a : b));

  const incomeBy = groupSum(inc);
  const stdBy = groupSum(inc.filter((r) => !incomeRule(r)));
  const customBy = {}; // өөрийн хувьтай орлогын сарын хуваарилалт
  for (const r of inc) {
    const rule = incomeRule(r);
    if (!rule) continue;
    const m = monthKey(r.date);
    const sp = splitByPct(r.amount, rule);
    customBy[m] ||= Object.fromEntries(ACCOUNTS.map((a) => [a.key, 0]));
    for (const a of ACCOUNTS) customBy[m][a.key] += sp[a.key];
  }
  const spentBy = groupSum(exp.filter((r) => expenseAccount(r) === 'household'));
  const withdrawnBy = Object.fromEntries(SAVING_KEYS.map((k) => [k, groupSum(exp.filter((r) => expenseAccount(r) === k))]));

  let carry = 0;
  const saved = Object.fromEntries(SAVING_KEYS.map((k) => [k, 0]));

  return monthRange(first, last).map((month) => {
    const income = incomeBy[month] || 0;
    const spent = spentBy[month] || 0;
    // Стандарт дүрмийн орлого (4 саяын зорилт) + өөрийн хувьтай орлого
    const std = allocate(stdBy[month] || 0, target, ruleFor(month, rules));
    const alloc = { ...std, total: income };
    if (customBy[month]) for (const a of ACCOUNTS) alloc[a.key] += customBy[month][a.key];
    const carryIn = carry;
    const available = alloc.household + carryIn;
    const householdLeft = available - spent;
    carry = householdLeft;
    const withdrawn = Object.fromEntries(SAVING_KEYS.map((k) => [k, withdrawnBy[k][month] || 0]));
    const fundSpent = SAVING_KEYS.reduce((s, k) => s + withdrawn[k], 0);
    for (const k of SAVING_KEYS) saved[k] += alloc[k] - withdrawn[k];

    return {
      month,
      income,
      spent,
      alloc,
      std,
      excess: alloc.excess,
      carryIn,
      available,
      householdLeft,
      withdrawn,
      fundSpent,
      balances: { household: householdLeft, ...saved },
    };
  });
}

function groupSum(rows) {
  const out = {};
  for (const r of rows) {
    const k = monthKey(r.date);
    out[k] = (out[k] || 0) + Math.trunc(r.amount);
  }
  return out;
}

export function emptyMonth(month) {
  const alloc = allocate(0);
  return {
    month, income: 0, spent: 0, alloc, std: alloc, excess: 0, carryIn: 0, available: 0, householdLeft: 0,
    withdrawn: Object.fromEntries(SAVING_KEYS.map((k) => [k, 0])), fundSpent: 0,
    balances: Object.fromEntries(ACCOUNTS.map((a) => [a.key, 0])),
  };
}

/** Өрхийн дансны зарцуулалтын түвшин: ok (<70%), warn (70–90%), bad (>90% эсвэл хэтэрсэн). */
export function spendLevel(spent, available) {
  if (available <= 0) return spent > 0 ? 'bad' : 'ok';
  const r = spent / available;
  return r > 0.9 ? 'bad' : r >= 0.7 ? 'warn' : 'ok';
}

// ---------- Формат ----------

export function fmtNum(n) {
  const v = Math.trunc(Number(n) || 0);
  const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return v < 0 ? `-${s}` : s;
}

export const fmt = (n) => `${fmtNum(n)}₮`;

export const MINUS = '−';
/** Орлого "+", зарлага "−" тэмдэгтэй: +500,000₮ / −45,000₮ */
export const fmtSigned = (n, kind) => `${kind === 'income' ? '+' : MINUS}${fmt(Math.abs(n))}`;

/** Сарын орлого before → after болоход данс бүрт хэд нэмэгдсэн. */
export function allocDelta(before, after, target = TARGET, pct = DEFAULT_ALLOC) {
  const a = allocate(before, target, pct);
  const b = allocate(after, target, pct);
  return Object.fromEntries(ACCOUNTS.map((x) => [x.key, b[x.key] - a[x.key]]));
}

/**
 * Орлого бүрийн хуваарилалт ("байршуулах даалгавар"). Сар бүрт бүртгэсэн дарааллаар нь
 * allocDelta(өмнөх стандарт орлогын нийлбэр, нийлбэр + энэ орлого); өөрийн хувьтай орлого бол splitByPct.
 * Сарын нийлбэр нь buildLedger-ийн alloc-той яг тэнцэнэ.
 * Буцаах: { [income.id]: { household, goal, risk } }
 */
export function incomeSplits(incomes, target = TARGET, rules = []) {
  const rows = incomes.filter((r) => !r.deleted).sort((a, b) =>
    String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) || String(a.id).localeCompare(String(b.id)));
  const sumBy = {};
  const out = {};
  for (const r of rows) {
    const rule = incomeRule(r);
    if (rule) { out[r.id] = splitByPct(r.amount, rule); continue; }
    const m = monthKey(r.date);
    const before = sumBy[m] || 0;
    sumBy[m] = before + Math.trunc(r.amount);
    out[r.id] = allocDelta(before, sumBy[m], target, ruleFor(m, rules));
  }
  return out;
}

/** Товч формат: 1,330,000 → "1.33 сая", 237,500 → "237.5 мян". */
export function fmtShort(n) {
  const v = Math.trunc(Number(n) || 0);
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  const trim = (x) => x.replace(/\.?0+$/, '');
  if (a >= 1_000_000) return `${sign}${trim((a / 1_000_000).toFixed(2))} сая`;
  if (a >= 1_000) return `${sign}${trim((a / 1_000).toFixed(1))} мян`;
  return fmt(v);
}

export function parseAmount(str) {
  const digits = String(str ?? '').replace(/\D/g, '');
  return digits ? Math.min(Number(digits), 999_999_999) : 0;
}

/** Үйлдлийн бүртгэлийн текст: "🛒 −45,000₮ зарлага · Хүнс · Номин" */
export function describe(kind, r) {
  if (kind === 'achievement') return `${r.emoji} Амжилт: ${r.title}`;
  if (kind === 'transfer') {
    // r: { income, items: [{ account, amount }] }
    const s = sourceOf(r.income.source);
    const what = r.items.length === 1
      ? `${accountOf(r.items[0].account).emoji} ${accountOf(r.items[0].account).name} ${fmt(r.items[0].amount)}`
      : r.items.map((t) => `${accountOf(t.account).emoji} ${fmt(t.amount)}`).join(', ');
    return `${what} · ${s.emoji} ${s.name} ${fmtSigned(r.income.amount, 'income')}-ийн хуваарилалт`;
  }
  if (kind === 'income') {
    const s = sourceOf(r.source);
    const to = directAccount(r);
    const into = to ? ` · ${accountOf(to).emoji} ${accountOf(to).to} шууд` : '';
    return `${s.emoji} ${fmtSigned(r.amount, 'income')} орлого${into} · ${s.name}${r.note ? ` · ${r.note}` : ''}`;
  }
  const c = categoryOf(r.category);
  const acc = expenseAccount(r);
  const from = acc === 'household' ? '' : ` · ${accountOf(acc).emoji} ${accountOf(acc).from}`;
  return `${c.emoji} ${fmtSigned(r.amount, 'expense')} зарлага${from} · ${c.name}${r.note ? ` · ${r.note}` : ''}`;
}
