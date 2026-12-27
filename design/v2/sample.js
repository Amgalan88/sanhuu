// Жишээ өрх: Болд, Сараа. Огноо нь үзэж буй өдөртэй тааран үүснэ — demo хэзээ ч хоцрохгүй.
import { iso, mon, daysIn, addMonth, splitIncome, today } from './logic.js';

export const RULE = { pct: { home: 60, goal: 20, safe: 20 }, target: 4_000_000, over: true };

export function blank(mode = 'pair') {
  return {
    v: 1, sample: false, mode, rule: structuredClone(RULE), open: { home: 0, goal: 0, safe: 0 },
    members: [{ id: 'a', name: 'Би' }, ...(mode === 'solo' ? [] : [{ id: 'b', name: 'Хань' }])],
    tx: [], bills: [], goals: [], done: [], paydays: [], look: { mode: 'auto', sky: 'season', size: 0 },
  };
}

export function sample(now = new Date()) {
  const S = blank();
  S.sample = true;
  S.members = [{ id: 'a', name: 'Болд' }, { id: 'b', name: 'Сараа' }];
  S.open = { home: 0, goal: 3_150_000, safe: 3_900_000 };
  S.paydays = [10, 25];
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const cur = mon(iso(now));
  let n = 0;
  const add = (t) => S.tx.push({ id: `s${++n}`, ...t });
  const DAILY = [
    ['food', 'Номин', 38_600], ['food', 'Захын мах', 46_000], ['food', 'Талх, сүү', 9_800], ['cafe', 'Кофе', 8_500],
    ['cafe', 'Өдрийн хоол', 14_500], ['car', 'Бензин', 40_000], ['car', 'Такси', 9_000], ['health', 'Эмийн сан', 21_500],
    ['kids', 'Дэвтэр, харандаа', 12_400], ['wear', 'Бээлий', 29_000], ['other', 'Үсчин', 25_000], ['cafe', 'Цайны газар', 17_000],
  ];
  const BILLS = [['Байрны төлбөр', 285_000, 5, 'home'], ['Цэцэрлэг', 180_000, 12, 'kids'], ['Интернэт, утас', 74_000, 20, 'home'], ['Машины даатгал', 65_000, 28, 'car']];
  S.bills = BILLS.map(([name, amount, d, c], i) => ({ id: `b${i}`, name, amount, day: d, cat: c, paid: [] }));

  for (let k = 5; k >= 0; k--) {
    const m = addMonth(cur, -k), last = k ? daysIn(m) : now.getDate();
    let before = 0;
    for (const [d, who, amount, c, note] of [[10, 'a', 2_250_000, 'salary', 'Болдын цалин'], [18, 'a', k % 2 ? 0 : 280_000, 'side', 'Нэмэлт ажил'], [25, 'b', 1_800_000, 'salary', 'Сараагийн цалин']]) {
      if (!amount || d > last) continue;
      add({ type: 'in', amount, cat: c, note, who, date: `${m}-${String(d).padStart(2, '0')}`, split: splitIncome(amount, before, S.rule), moved: { goal: true, safe: true } });
      before += amount;
    }
    for (let d = 1; d <= last; d++) {
      const date = `${m}-${String(d).padStart(2, '0')}`;
      const todayRow = !k && d === last;
      const count = todayRow ? 1 : pick([1, 1, 2, 2, 3, 3, 4]);
      for (let i = 0; i < count; i++) {
        const [c, note, base] = todayRow ? DAILY[4] : pick(DAILY);
        add({ type: 'out', amount: Math.round((base * (0.8 + rnd() * 0.5)) / 100) * 100, cat: c, note, who: (n * 7 + d) % 5 < 2 ? 'a' : 'b', date, bucket: 'home' });
      }
      for (const b of S.bills) if (b.day === d && !todayRow) { b.paid.push(m); add({ type: 'out', amount: b.amount, cat: b.cat, note: b.name, who: 'a', date, bucket: 'home', bill: b.id }); }
    }
  }
  S.tx.filter((t) => t.type === 'in').sort((a, b) => (a.date < b.date ? 1 : -1))[0].moved = {};      // хамгийн сүүлийн орлогын шилжүүлэг хүлээгдэж байна
  // Үлдэгдлийг бодит хэмжээнд: дараагийн орлого хүртэл өдөрт 60 мянга орчим
  const t = today(S, now);
  S.open.home = Math.round((t.daysLeft * (58_000 + (now.getDate() % 7) * 2_300) - t.free - t.spent) / 100) * 100;
  const last = S.tx.filter((t) => t.type === 'out' && !t.bill).at(-3);
  if (last) last.talk = [{ who: last.who === 'a' ? 'b' : 'a', text: 'Энийг хоёр хуваачихсан шүү' }];
  S.goals = [
    { id: 'g1', name: 'Японд аялах', icon: 'plane', target: 9_000_000, share: 70, monthly: 600_000 },
    { id: 'g2', name: 'Машины урьдчилгаа', icon: 'car', target: 15_000_000, share: 30, monthly: 270_000 },
  ];
  S.done = [{ id: 'd1', name: 'Хүүгийн дугуй', amount: 480_000, month: addMonth(cur, -4) }];
  return S;
}
