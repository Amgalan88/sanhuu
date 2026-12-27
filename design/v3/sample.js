// Жишээ өрх: Болд, Сараа, нэг хүүхэд. Зохиомол. Огноо нь үзэж буй өдөртэй тааран үүснэ.
import { blank, iso, mon, day, daysIn, addMonth, on, balance, flexSpends, plan, average } from './logic.js';

export function sample(now = new Date()) {
  const S = blank(), today = iso(now), cur = mon(today);
  S.sample = true; S.members = [{ id: 'a', name: 'Болд' }, { id: 'b', name: 'Сараа' }];
  S.accounts = [
    { id: 'khan', kind: 'bank', name: 'Хаан банк', open: 0 }, { id: 'golomt', kind: 'bank', name: 'Голомт банк', open: 0 }, { id: 'cash', kind: 'cash', name: 'Бэлэн мөнгө', open: 0 },
    { id: 'safe', kind: 'save', name: 'Нөөц мөнгө', icon: 'shield', open: 1_850_000, target: 6_000_000, monthly: 150_000 },
    { id: 'japan', kind: 'save', name: 'Японд аялах', icon: 'plane', open: 1_300_000, target: 7_500_000, monthly: 200_000 },
    { id: 'flat', kind: 'thing', name: 'Байр', icon: 'building', open: 165_000_000 }, { id: 'prius', kind: 'thing', name: 'Машин', icon: 'car', open: 18_000_000 },
    { id: 'mort', kind: 'loan', name: 'Орон сууцны зээл', open: 79_600_000, rate: 6, pay: 620_000 }, { id: 'pay', kind: 'loan', name: 'Цалингийн зээл', open: 5_350_000, rate: 18, pay: 285_000 },
  ];
  S.plan = {
    income: 3_800_000,
    fixed: [
      { id: 'f1', name: 'Орон сууцны зээл', amount: 620_000, day: 5, cat: 'loan', loan: 'mort', acc: 'golomt' }, { id: 'f2', name: 'Цэцэрлэг', amount: 150_000, day: 8, cat: 'kids', acc: 'golomt' },
      { id: 'f3', name: 'Цалингийн зээл', amount: 285_000, day: 11, cat: 'loan', loan: 'pay', acc: 'khan' }, { id: 'f4', name: 'СӨХ, дулаан, ус', amount: 185_000, day: 20, cat: 'home', acc: 'khan' },
      { id: 'f5', name: 'Утас, интернэт', amount: 78_000, day: 28, cat: 'phone', acc: 'khan' },
    ],
    yearly: [{ id: 'y1', name: 'Цагаан сар', amount: 1_500_000, month: 2, cat: 'gift' }, { id: 'y2', name: 'Машины даатгал, татвар', amount: 360_000, month: 6, cat: 'car' }, { id: 'y3', name: 'Сургуулийн бэлтгэл', amount: 480_000, month: 8, cat: 'kids' }],
    limits: {},
  };
  let seed = 77, n = 0; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const add = (t) => t.date <= today && S.tx.push({ id: `s${++n}`, who: 'a', note: '', ...t });
  const SHOP = [ // [ангилал, нэр, дундаж дүн, жин]
    ['food', 'Номин', 46_000, 5], ['food', 'Захын мах', 78_000, 2], ['food', 'Талх, сүү', 11_500, 6], ['cafe', 'Кофе', 8_900, 4], ['cafe', 'Өдрийн хоол', 16_500, 5],
    ['car', 'Бензин', 60_000, 3], ['car', 'Такси', 9_500, 2], ['health', 'Эмийн сан', 24_000, 2], ['kids', 'Тоглоом, ном', 22_000, 1], ['kids', 'Живх, хувцас', 45_000, 1],
    ['wear', 'Хувцас', 68_000, 1], ['fun', 'Кино', 32_000, 1], ['other', 'Үсчин', 28_000, 1], ['gift', 'Төрсөн өдрийн бэлэг', 50_000, 1]];
  const bag = SHOP.flatMap((x) => Array(x[3]).fill(x));
  for (let k = 6; k >= 0; k--) {
    const m = addMonth(cur, -k), end = daysIn(m);
    for (const [d, who, amount, acc, note] of [[10, 'a', 1_050_000, 'khan', 'Болдын цалин'], [25, 'a', 1_050_000, 'khan', 'Болдын цалин'], [5, 'b', 850_000, 'golomt', 'Сараагийн цалин'], [20, 'b', 850_000, 'golomt', 'Сараагийн цалин']]) add({ type: 'in', cat: 'salary', who, amount, acc, note, date: on(m, d) });
    if (k % 3 === 1) add({ type: 'in', cat: 'side', who: 'a', amount: 260_000, acc: 'khan', note: 'Нэмэлт ажил', date: on(m, 17) });
    for (const f of S.plan.fixed) if (k || on(m, f.day) < today) add({ type: 'out', cat: f.cat, amount: f.amount, acc: f.acc, note: f.name, date: on(m, f.day), fixed: f.id, ...(f.loan ? { loan: f.loan } : {}) });
    for (const y of S.plan.yearly) if (+m.slice(5) === y.month) add({ type: 'out', cat: y.cat, amount: y.amount, acc: 'khan', note: y.name, date: on(m, 14), yearly: y.id });
    if (k || day(today) >= 26) add({ type: 'move', cat: 'move', amount: 150_000, acc: 'khan', to: 'safe', date: on(m, 25) });
    if (k) add({ type: 'move', cat: 'move', amount: 200_000, acc: 'golomt', to: 'japan', date: on(m, 26) });
    const rows = [];
    for (let d = 1; d <= end; d++) for (let i = 0, c = Math.floor(rnd() * 3.4); i < c; i++) { const x = bag[Math.floor(rnd() * bag.length)]; rows.push([d, x, x[2] * (0.75 + rnd() * 0.5), rnd()]); }
    // Сарын нийт уян зардал 1.72–1.9 сая орчим
    const total = rows.reduce((a, r) => a + r[2], 0), want = [1_810_000, 1_905_000, 1_760_000, 1_880_000, 1_790_000, 1_930_000, 1_850_000][k];
    for (const [d, x, a, r] of rows) add({ type: 'out', cat: x[0], note: x[1], amount: Math.max(2_000, Math.round((a * want) / total / 100) * 100), who: r < 0.5 ? 'a' : 'b', acc: r < 0.45 ? 'khan' : r < 0.86 ? 'golomt' : 'cash', date: on(m, d) });
  }
  if (!flexSpends(S, cur).some((t) => t.date === today)) add({ type: 'out', cat: 'cafe', note: 'Кофе', amount: 8_500, acc: 'khan', date: today });
  // Дансны одоогийн үлдэгдлийг бодит хэмжээнд
  for (const [id, want] of [['khan', 684_300], ['golomt', 412_800], ['cash', 65_000]]) { const a = S.accounts.find((x) => x.id === id); a.open += want - balance(S, a); }
  // Ангиллын хязгаар: дунджаар, нийлбэр нь уян зардалтай тэнцүү
  const ids = ['food', 'cafe', 'car', 'kids', 'health', 'wear', 'fun'], flex = plan(S, cur).flex;
  for (const id of ids) S.plan.limits[id] = Math.max(40_000, Math.round(average(S, cur, id) / 10_000) * 10_000);
  S.plan.limits.other = Math.max(50_000, flex - ids.reduce((a, id) => a + S.plan.limits[id], 0));
  const t = flexSpends(S, cur).at(-2); if (t) t.talk = [{ who: t.who === 'a' ? 'b' : 'a', text: 'Энэ юу байсан бэ?' }];
  return S;
}
