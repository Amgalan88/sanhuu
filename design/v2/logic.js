// Мөнгөний тооцоо — DOM-гүй цэвэр функцууд. Demo-гийн бүх тоо эндээс гарна.

export const BUCKETS = [
  { id: 'home', name: 'Өрх', full: 'Өрхийн хэрэглээ', to: 'өрхөд', hint: 'Хоол, байр, унаа, өдөр тутам' },
  { id: 'goal', name: 'Зорилго', full: 'Зорилго', to: 'зорилгод', hint: 'Аялал, машин, том худалдан авалт' },
  { id: 'safe', name: 'Нөөц', full: 'Нөөц мөнгө', to: 'нөөцөд', hint: 'Гэнэтийн зардал, ажилгүй үе' },
];
export const bucket = (id) => BUCKETS.find((b) => b.id === id) || BUCKETS[0];

export const OUT = [
  { id: 'food', name: 'Хүнс', icon: 'basket' },
  { id: 'cafe', name: 'Кофе, хоол', icon: 'coffee' },
  { id: 'car', name: 'Унаа', icon: 'car' },
  { id: 'home', name: 'Байр, төлбөр', icon: 'lamp' },
  { id: 'kids', name: 'Хүүхэд', icon: 'baby' },
  { id: 'health', name: 'Эрүүл мэнд', icon: 'health' },
  { id: 'wear', name: 'Хувцас', icon: 'shirt' },
  { id: 'other', name: 'Бусад', icon: 'dots' },
];
export const IN = [
  { id: 'salary', name: 'Цалин', icon: 'work' },
  { id: 'side', name: 'Нэмэлт', icon: 'laptop' },
  { id: 'gift', name: 'Бэлэг', icon: 'gift' },
  { id: 'else', name: 'Бусад', icon: 'dots' },
];
export const cat = (id) => OUT.find((c) => c.id === id) || IN.find((c) => c.id === id) || OUT.at(-1);

// ---------- Огноо, мөнгө ----------
const p2 = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const mon = (s) => s.slice(0, 7);
export const day = (s) => Number(s.slice(8, 10));
export const daysIn = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
export const addMonth = (m, n) => iso(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)).slice(0, 7);
export const num = (n) => {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '−' : '') + String(Math.abs(v)).replace(/\B(?=(\d{3})+$)/g, ',');
};
export const fmt = (n) => `${num(n)}₮`;
export const short = (n) => (Math.abs(n) >= 1e6 ? `${(Math.round(n / 1e4) / 100).toString()} сая₮` : fmt(n));

// ---------- Хуваарь ----------
/** Сарын нийт орлогыг хуваана. over: зорилтоос давсан хэсэг өрхөд биш, хуримтлалд. Үлдэгдэл төгрөг нөөцөд. */
export function allocate(total, { pct, target, over }) {
  const base = over && target > 0 ? Math.min(total, target) : total;
  const extra = total - base;
  const save = pct.goal + pct.safe;
  const home = Math.floor((base * pct.home) / 100) + (save ? 0 : extra);
  const goal = Math.floor((base * pct.goal) / 100) + (save ? Math.floor((extra * pct.goal) / save) : 0);
  return { home, goal, safe: total - home - goal };
}
/** Энэ орлого данс бүрд хэдийг нэмэх вэ (сарын өмнөх орлогоос хамаарна) */
export function splitIncome(amount, before, rule) {
  const a = allocate(before, rule), b = allocate(before + amount, rule);
  return { home: b.home - a.home, goal: b.goal - a.goal, safe: b.safe - a.safe };
}
export const direct = (amount, id) => ({ home: 0, goal: 0, safe: 0, [id]: amount });

// ---------- Дэвтэр ----------
const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0);
export const incomes = (S, m) => S.tx.filter((t) => t.type === 'in' && (!m || mon(t.date) === m));
export const outs = (S, m, b) => S.tx.filter((t) => t.type === 'out' && (!m || mon(t.date) === m) && (!b || t.bucket === b));

/** Дансны одоогийн үлдэгдэл (upTo сарыг оруулаад) */
export function balance(S, id, upTo = '9999-99') {
  const ok = (t) => mon(t.date) <= upTo;
  return S.open[id] + sum(S.tx.filter((t) => t.type === 'in' && ok(t)), (t) => t.split[id])
    - sum(S.tx.filter((t) => t.type === 'out' && t.bucket === id && ok(t)), (t) => t.amount);
}

export const unpaid = (S, m) => S.bills.filter((b) => !b.paid?.includes(m)).sort((a, b) => a.day - b.day);

// ---------- Орлогоос орлогын хооронд ----------
const at = (m, d) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, Math.min(d, daysIn(m)));
const gap = (a, b) => Math.round((b - a) / 864e5);
const base = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Дараагийн орлого орох өдөр (өнөөдрөөс хойш). Өдөр заагаагүй бол дараа сарын 1. */
export function nextPay(days, now) {
  const t = base(now), m = mon(iso(t));
  if (!days?.length) return at(addMonth(m, 1), 1);
  return [m, addMonth(m, 1)].flatMap((k) => days.map((d) => at(k, d))).filter((d) => d > t).sort((x, y) => x - y)[0];
}
export function lastPay(days, now) {
  const t = base(now), m = mon(iso(t));
  if (!days?.length) return at(m, 1);
  return [addMonth(m, -1), m].flatMap((k) => days.map((d) => at(k, d))).filter((d) => d <= t).sort((x, y) => y - x)[0];
}
/** Дараагийн орлогоос өмнө төлөх төлбөр (хугацаа хэтэрсэн нь орно) */
export function due(S, now) {
  const end = nextPay(S.paydays, now), m = mon(iso(now));
  return [m, addMonth(m, 1)].flatMap((k) => unpaid(S, k).map((b) => ({ b, month: k, date: at(k, b.day) })))
    .filter((x) => x.date < end).map((x) => ({ ...x, days: gap(base(now), x.date) }));
}

/** Нүүрний ганц тоо: өнөөдөр хэдийг зарцуулж болох вэ */
export function today(S, now = new Date()) {
  const d = iso(now), m = mon(d), end = nextPay(S.paydays, now), daysLeft = gap(base(now), end);
  const first = S.tx.reduce((a, t) => (t.date < a ? t.date : a), d);          // дөнгөж эхэлсэн хүнд эхэлсэн өдрөөс
  const start = [iso(lastPay(S.paydays, now)), first].sort().at(-1);
  const left = balance(S, 'home');                                            // өрхөд үлдсэн
  const list = due(S, now), bills = sum(list, (x) => x.b.amount);
  const free = left - bills;
  const own = outs(S, null, 'home').filter((t) => !t.bill && t.date >= start && t.date <= d);
  const spent = sum(own.filter((t) => t.date === d), (t) => t.amount);
  // Сүүлийн өдөр их үлдсэн ч "бүгдийг өнөөдөр зарцуул" гэж хэлэхгүй: жигд дунджаас 1.5 дахинаас ихгүй.
  const even = (free + sum(own, (t) => t.amount)) / Math.max(1, gap(new Date(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10)), end));
  const raw = (free + spent) / daysLeft, cap = Math.max(0, even * 1.5), cut = (v) => Math.max(0, Math.floor(v / 100) * 100);
  const perDay = cut(Math.min(raw, cap));
  return { date: d, month: m, day: now.getDate(), end: iso(end), daysLeft, left, due: list, bills, free, spent, even, perDay,
    capped: raw > cap, now: perDay - spent, next: daysLeft > 1 ? cut(Math.min(free / (daysLeft - 1), cap)) : 0 };
}
/** Орлого орох өдөр өнгөрсөн ч бүртгээгүй бол сануулна */
export function missedPay(S, now) {
  if (!S.paydays?.length) return null;
  const p = lastPay(S.paydays, now), days = gap(p, base(now)), from = new Date(p); from.setDate(from.getDate() - 4);
  return days <= 5 && !S.tx.some((t) => t.type === 'in' && t.date >= iso(from)) ? iso(p) : null;
}

/** Өдөр бүрийн өрхийн зарлага (тогтмол төлбөргүй) — унь бүрийн урт */
export function perDaySpend(S, m) {
  const out = Array(daysIn(m)).fill(0);
  for (const t of outs(S, m, 'home')) if (!t.bill) out[day(t.date) - 1] += t.amount;
  return out;
}

// ---------- Зорилго, нөөц ----------
export function goals(S) {
  const flow = balance(S, 'goal');
  return S.goals.map((g) => {
    const saved = Math.max(0, Math.round((flow * g.share) / 100));
    return { ...g, saved, pct: Math.min(100, (saved / g.target) * 100), left: Math.max(0, g.target - saved) };
  });
}
/** Сүүлийн 3 бүтэн сарын дундаж зарлага; байхгүй бол энэ сарынх */
export function avgSpend(S, m) {
  const past = [1, 2, 3].map((k) => sum(outs(S, addMonth(m, -k)), (t) => t.amount)).filter(Boolean);
  return past.length ? past.reduce((a, b) => a + b, 0) / past.length : sum(outs(S, m), (t) => t.amount);
}
/** Сард yм нэмбэл хэдэн сард хүрэх */
export const monthsTo = (left, perMonth) => (left <= 0 ? 0 : perMonth > 0 ? Math.ceil(left / perMonth) : Infinity);
export const waiting = (S) => incomes(S).flatMap((t) => ['goal', 'safe'].filter((b) => t.split[b] > 0 && !t.moved?.[b]).map((b) => ({ t, b, amount: t.split[b] })));

/** Ангиллаар: энэ сар ба өмнөх сарын мөн үе */
export function report(S, m, now = new Date()) {
  const cur = m === mon(iso(now)) ? now.getDate() : 31;
  const by = (mm) => outs(S, mm).filter((t) => day(t.date) <= cur);
  const a = by(m), b = by(addMonth(m, -1));
  const rows = OUT.map((c) => ({ ...c, sum: sum(a.filter((t) => t.cat === c.id), (t) => t.amount), prev: sum(b.filter((t) => t.cat === c.id), (t) => t.amount) }))
    .filter((c) => c.sum || c.prev).sort((x, y) => y.sum - x.sum);
  return { rows, total: sum(a, (t) => t.amount), prev: sum(b, (t) => t.amount), income: sum(incomes(S, m), (t) => t.amount), partial: cur !== 31 };
}
