// Бидний санхүү v3: өрхийн мөнгөний загвар. DOM-гүй, цэвэр функцууд.
// Сарын орлого − тогтмол − хааяа гардаг − хуримтлал = уян зардал (сар бүр хянах ганц тоо).
export const OUT = [
  { id: 'food', name: 'Хүнс', icon: 'basket', hue: 142 }, { id: 'cafe', name: 'Кофе, хоол', icon: 'coffee', hue: 28 },
  { id: 'car', name: 'Унаа', icon: 'car', hue: 212 }, { id: 'home', name: 'Байр', icon: 'home', hue: 262 },
  { id: 'kids', name: 'Хүүхэд', icon: 'baby', hue: 330 }, { id: 'health', name: 'Эрүүл мэнд', icon: 'health', hue: 4 },
  { id: 'wear', name: 'Хувцас', icon: 'shirt', hue: 190 }, { id: 'fun', name: 'Зугаа', icon: 'party', hue: 48 },
  { id: 'phone', name: 'Утас, нет', icon: 'phone', hue: 232 }, { id: 'loan', name: 'Зээл', icon: 'bank', hue: 300 },
  { id: 'gift', name: 'Бэлэг, ёслол', icon: 'gift', hue: 350 }, { id: 'other', name: 'Бусад', icon: 'dots', hue: 90 },
];
export const IN = [
  { id: 'salary', name: 'Цалин', icon: 'work', hue: 158 }, { id: 'side', name: 'Нэмэлт ажил', icon: 'laptop', hue: 158 },
  { id: 'aid', name: 'Тэтгэмж', icon: 'user', hue: 158 }, { id: 'gain', name: 'Бусад орлого', icon: 'cash', hue: 158 },
];
const MOVE = { id: 'move', name: 'Шилжүүлэг', icon: 'move', hue: 210 };
export const cat = (id) => OUT.find((c) => c.id === id) || IN.find((c) => c.id === id) || (id === 'move' ? MOVE : OUT.at(-1));

const two = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const mon = (s) => s.slice(0, 7);
export const day = (s) => Number(s.slice(8, 10));
export const daysIn = (m) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
export const addMonth = (m, k) => iso(new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1)).slice(0, 7);
export const on = (m, d) => `${m}-${two(Math.min(d, daysIn(m)))}`;
export const gap = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 864e5);
export const num = (n) => Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+$)/g, ',');
export const fmt = (n) => `${n < 0 ? '−' : ''}${num(n)}₮`;
export const short = (n) => { const a = Math.abs(n), s = n < 0 ? '−' : ''; return a >= 1e6 ? `${s}${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1).replace(/\.0$/, '')} сая` : a >= 1e3 ? `${s}${Math.round(a / 1e3)} мянга` : `${s}${a}`; };
const sum = (a, f = (x) => x) => a.reduce((n, x) => n + f(x), 0);

export const blank = () => ({
  v: 3, sample: false, start: '', members: [{ id: 'a', name: 'Би' }], tx: [],
  accounts: [{ id: 'main', kind: 'bank', name: 'Гол данс', open: 0 }, { id: 'cash', kind: 'cash', name: 'Бэлэн мөнгө', open: 0 }],
  plan: { income: 0, fixed: [], yearly: [], limits: {} }, look: { mode: 'auto', sky: 'season', size: 0 },
});

// ---------- Төсөв ----------
export const saves = (S) => S.accounts.filter((a) => a.kind === 'save');
export function plan(S, m) {
  const fixed = sum(S.plan.fixed, (f) => f.amount), yearly = Math.round(sum(S.plan.yearly, (y) => y.amount) / 12), save = sum(saves(S), (a) => a.monthly || 0);
  const full = S.plan.income - fixed - yearly - save;
  // Сарын дундаас эхэлсэн бол үлдсэн өдрөөр нь
  const part = S.start && mon(S.start) === m ? (daysIn(m) - day(S.start) + 1) / daysIn(m) : 1;
  return { income: S.plan.income, fixed, yearly, save, full, flex: Math.round(Math.max(0, full) * part / 100) * 100, over: full < 0 };
}
export const spends = (S, m) => S.tx.filter((t) => t.type === 'out' && mon(t.date) === m);
export const isFlex = (t) => t.type === 'out' && !t.fixed && !t.yearly;
export const flexSpends = (S, m) => spends(S, m).filter(isFlex);
export const income = (S, m) => sum(S.tx.filter((t) => t.type === 'in' && mon(t.date) === m), (t) => t.amount);

export function month(S, m, now) {
  const p = plan(S, m), today = iso(now), dim = daysIn(m), cur = mon(today) === m, d = cur ? now.getDate() : dim;
  const flexSpent = sum(flexSpends(S, m), (t) => t.amount), left = p.flex - flexSpent, daysLeft = dim - d + 1;
  return { ...p, m, day: d, dim, cur, daysLeft, flexSpent, left, perDay: Math.max(0, Math.floor(left / daysLeft / 100) * 100), pace: d / dim,
    spent: sum(spends(S, m), (t) => t.amount), got: income(S, m) };
}
/** Өдрөөр хуримтлагдсан зарлага: [1-ний, 2-ны, ...] */
export function curve(S, m, upTo = daysIn(m)) {
  const a = Array(daysIn(m)).fill(0); for (const t of spends(S, m)) a[day(t.date) - 1] += t.amount;
  let n = 0; return a.map((x) => (n += x)).slice(0, upTo);
}
/** Тогтмол төлбөр: энэ сарын төлөв */
export function fixed(S, m, now) {
  const today = iso(now);
  return S.plan.fixed.map((f) => { const date = on(m, f.day), tx = S.tx.find((t) => t.fixed === f.id && mon(t.date) === m); return { ...f, date, m, tx, skip: !tx && !!S.start && date < S.start, days: gap(today, date) }; })
    .sort((a, b) => a.date.localeCompare(b.date));
}
/** Ойрын N хоногт төлөх (хоцорсон нь орно) */
export function upcoming(S, now, span = 14) {
  const m = mon(iso(now));
  return [m, addMonth(m, 1)].flatMap((k) => fixed(S, k, now)).filter((f) => !f.tx && !f.skip && f.days <= span);
}
/** Хааяа гардаг: дараагийн хугацаа, сард хойш тавих дүн, одоо бэлэн байх ёстой дүн */
export function yearly(S, now) {
  const m = mon(iso(now));
  return S.plan.yearly.map((y) => {
    let due = `${m.slice(0, 4)}-${two(y.month)}`; if (due < m) due = `${+m.slice(0, 4) + 1}-${two(y.month)}`;
    const months = (+due.slice(0, 4) - +m.slice(0, 4)) * 12 + (+due.slice(5, 7) - +m.slice(5, 7));
    return { ...y, due, months, each: Math.round(y.amount / 12), ready: Math.round((y.amount * (12 - months)) / 12) };
  }).sort((a, b) => a.months - b.months);
}
export function byCat(S, m, { flex = false, upTo = 31 } = {}) {
  const r = {}; for (const t of flex ? flexSpends(S, m) : spends(S, m)) if (day(t.date) <= upTo) r[t.cat] = (r[t.cat] || 0) + t.amount;
  return r;
}
/** Хязгаар санал болгох: сүүлийн 3 бүтэн сарын дундаж */
export function average(S, m, id) {
  const ms = [1, 2, 3].map((k) => addMonth(m, -k)).filter((k) => spends(S, k).length);
  return ms.length ? Math.round(sum(ms, (k) => byCat(S, k, { flex: true })[id] || 0) / ms.length / 1000) * 1000 : 0;
}

// ---------- Данс, өр ----------
export function balance(S, a, upTo = '9999') {
  if (a.kind === 'loan') {      // төлбөрөөс хүүг нь хасаж, үндсэн өрийг бууруулна
    return S.tx.filter((t) => t.loan === a.id && t.date <= upTo).sort((x, y) => x.date.localeCompare(y.date))
      .reduce((b, t) => Math.max(0, b - Math.max(0, t.amount - (b * (a.rate || 0)) / 1200)), a.open);
  }
  return S.tx.reduce((b, t) => (t.date > upTo ? b : b + (t.acc === a.id ? (t.type === 'in' ? t.amount : -t.amount) : 0) + (t.type === 'move' && t.to === a.id ? t.amount : 0)), a.open);
}
export function worth(S, upTo) {
  const of = (...k) => sum(S.accounts.filter((a) => k.includes(a.kind)), (a) => balance(S, a, upTo));
  const cash = of('bank', 'cash'), save = of('save'), things = of('thing'), debt = of('loan');
  return { cash, save, things, debt, net: cash + save + things - debt };
}
/** Зээл хэдэн сарын дараа дуусах вэ */
export function loanMonths(bal, rate, pay) {
  if (bal <= 0) return 0; const r = (rate || 0) / 1200; if (!r) return Math.ceil(bal / pay);
  return pay <= bal * r ? Infinity : Math.ceil(-Math.log(1 - (bal * r) / pay) / Math.log(1 + r));
}
export const monthsTo = (left, each) => (left <= 0 ? 0 : each > 0 ? Math.ceil(left / each) : Infinity);
/** Хуримтлалд энэ сард шилжүүлсэн эсэх */
export function saving(S, m) {
  return saves(S).map((a) => { const done = sum(S.tx.filter((t) => t.type === 'move' && t.to === a.id && mon(t.date) === m), (t) => t.amount); return { ...a, done, need: Math.max(0, (a.monthly || 0) - done), bal: balance(S, a) }; });
}

// ---------- Банкны мэдэгдэл ----------
/** Мэдэгдлийн бичвэрээс дүн, төрөл, тайлбарыг олно. Олдохгүй бол null. */
export function parseBank(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim(); if (!s) return null;
  const list = [...s.matchAll(/[-−+]?\d[\d,' ]*(?:\.\d{1,2})?/g)].map((m) => {
    const raw = m[0].trim(), n = Math.round(Number(raw.replace(/[^\d.]/g, ''))), pre = s.slice(Math.max(0, m.index - 26), m.index).toLowerCase(), post = s.slice(m.index + m[0].length, m.index + m[0].length + 6).toLowerCase();
    const near = pre.split(/[.;,:\n](?=\s)|\d/).at(-1) || pre;
    let p = 0;
    if (/[,']\d{3}|\.\d{2}$/.test(raw)) p += 3; if (/^\s?(₮|mnt|төг|tug|tg)/.test(post)) p += 3;
    if (/дүн|dun|гүйлгээ|guilgee|зарлага|zarlaga|орлого|orlogo|amount/.test(pre)) p += 3;
    if (/[-−+]/.test(raw[0])) p += 1;
    if (/үлдэгдэл|uldegdel|uldegdliin|balance|bal\b/.test(near)) p -= 9;
    if (/^[-/.:]\d|^\s?(он|сар)/.test(post) || /\d[-/:.]$/.test(pre) || (/^\d{8,}$/.test(raw)) || /данс|dans|acc/.test(near) && !/[,.]/.test(raw)) p -= 9;
    return { n, p, raw };
  }).filter((x) => x.n >= 50 && x.n < 1e9 && x.p > 0).sort((a, b) => b.p - a.p);
  if (!list.length) return null;
  const low = s.toLowerCase(), type = /орлого|orlogo|орсон|orson|credit/.test(low) && !/зарлага|zarlaga/.test(low) || list[0].raw[0] === '+' ? 'in' : 'out';
  const note = (s.match(/(?:утга|utga|тайлбар|tailbar|description)\s*[:\-]?\s*([^.;,]{2,40})/i)?.[1] || '').trim();
  const guess = [['food', /номин|nomin|e-?mart|carrefour|хүнс|market|маркет|cu\b|gs25|сансар/i], ['car', /шунхлай|shunkhlai|петровис|petrovis|magnai|магнай|taxi|такси|ubcab|бензин/i], ['cafe', /coffee|кофе|cafe|кафе|ресторан|pizza|burger|kfc/i], ['health', /эмийн|emiin|pharm|эмнэлэг/i], ['phone', /mobicom|unitel|skytel|gmobile|univision/i], ['salary', /цалин|tsalin|salary/i]]
    .find(([, r]) => r.test(s))?.[0] || '';
  return { amount: list[0].n, type, note, cat: (guess === 'salary') === (type === 'in') ? guess : '' };
}
