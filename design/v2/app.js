import * as L from './logic.js';
import { sample, blank } from './sample.js';
import { toono, skyOf } from './toono.js';
import { icon } from './icons.js';

const { fmt, num, short, cat, bucket } = L;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'sanhuu-v2';
const now = () => new Date();
const todayStr = () => L.iso(now());
const uid = () => `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MARK = `<svg viewBox="0 0 28 28" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<path d="M14 5.2V.8" stroke="var(--paint)" stroke-width="2.6" stroke-linecap="round" transform="rotate(${i * 30} 14 14)"/>`).join('')}<circle cx="14" cy="14" r="7.6" fill="var(--blue)" stroke="var(--wood)" stroke-width="3"/></svg>`;

// ============================================================
// Төлөв
// ============================================================
let S = load(), view = '', month = L.mon(todayStr()), T = null, query = '', shown = null;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s?.v === 1 && !(s.sample && !s.touched && s.on !== todayStr())) return s;
  } catch { /* хадгалалтгүй */ }
  return fresh();
}
function fresh(look) { const s = sample(now()); s.on = todayStr(); if (look) s.look = look; return s; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* хадгалалтгүй */ } }
const change = (fn) => { fn(); S.touched = true; save(); render(); };

const who = (id) => S.members.find((m) => m.id === id) || S.members[0];
const av = (m, cls = '') => `<span class="av ${m.id === 'b' ? 'b' : ''} ${cls}" aria-hidden="true">${esc(m.name.trim()[0]?.toUpperCase() || '?')}</span>`;
const solo = () => S.members.length < 2;

function look() {
  const m = S.look.mode, h = document.documentElement;
  h.dataset.mode = m !== 'auto' ? m : (h.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  h.dataset.size = S.look.size;
}
new MutationObserver(look).observe(document.documentElement, { attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', look);

const WD = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
const dateObj = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const mname = (m) => `${+m.slice(5, 7)}-р сар`;
const dname = (s) => {
  const diff = Math.round((dateObj(todayStr()) - dateObj(s)) / 864e5);
  return diff === 0 ? 'Өнөөдөр' : diff === 1 ? 'Өчигдөр' : diff === -1 ? 'Маргааш' : `${mname(s)}ын ${L.day(s)}, ${WD[dateObj(s).getDay()]}`;
};

// ============================================================
// Чиглүүлэлт
// ============================================================
const VIEWS = { today: vToday, list: vList, save: vSave, report: vReport, us: vUs };
const go = (v) => { if (location.hash.slice(1) === v) render(); else location.hash = v; };
addEventListener('hashchange', () => { query = ''; month = L.mon(todayStr()); $('#dlg').open && $('#dlg').close(); render(); scrollTo(0, 0); });

function render() {
  const v = location.hash.slice(1), app = v in VIEWS || v === 'start';
  T?.off(); T = null;
  $('#land').hidden = app; $('#root').hidden = !app;
  look();
  if (!app) { view = ''; landing(); return; }
  if (v === 'start') { view = v; start(); return; }
  view = v;
  $('#root').innerHTML = `<div class="app">${VIEWS[v]()}</div>
    <div class="tabs"><a class="brand" href="#">${MARK}<span>Бидний санхүү</span></a><nav aria-label="Үндсэн цэс">
      ${[['today', 'home', 'Өнөөдөр'], ['list', 'list', 'Гүйлгээ']].map(tab).join('')}
      <button class="add" data-add aria-label="Гүйлгээ нэмэх">${icon('plus')}</button>
      ${[['save', 'save', 'Хуримтлал'], ['report', 'chart', 'Тайлан']].map(tab).join('')}</nav></div>`;
  if (v === 'today') hero();
}
const tab = ([v, ic, name]) => `<button data-go="${v}" ${view === v ? 'aria-current="page"' : ''}>${icon(ic)}${name}</button>`;
const top = (left) => `<header class="top">${left || `<a class="brand" href="#">${MARK}<span>Бидний санхүү</span></a>`}
  <button class="ppl" data-go="us" aria-label="Бид ба тохиргоо">${S.members.map((m) => av(m)).join('')}</button></header>`;
const h1 = (t) => top(`<h1>${t}</h1>`);

// ============================================================
// Өнөөдөр
// ============================================================
function vToday() {
  const t = L.today(S, now()), wait = L.waiting(S), miss = L.missedPay(S, now()), empty = !S.tx.length;
  const recent = [...S.tx].sort(newest).slice(0, 5);
  const soon = t.due.filter((x) => x.days <= 7);
  return `${top()}
  <div class="home2"><div>
    <section class="toono" id="toono" aria-label="Өнөөдрийн хэмжээ ба сарын өдрүүд"></section>
    <div class="say">
      <p>${empty ? 'Эхлээд орлогоо нэмээрэй' : t.now < 0 && t.daysLeft > 1 ? `Маргаашаас өдөрт <b class="n">${fmt(t.next)}</b> бол ${until(t)} хүрнэ` : `Өрхөд <b class="n">${fmt(t.left)}</b> байна, ${until(t)} ${t.daysLeft} өдөр`}</p>
      ${empty ? '<button class="go" style="max-width:300px;margin:14px auto 0" data-add="in">Орлого нэмэх</button>' : '<button class="link" data-how aria-expanded="false">Яаж бодсон бэ?</button>'}
    </div>
    <div class="how" id="how" hidden>
      <div><span>Өрхөд үлдсэн</span><span>${fmt(t.left)}</span></div>
      <div><span>Түүнээс өмнө төлөх төлбөр</span><span>${t.bills ? '−' + fmt(t.bills) : fmt(0)}</span></div>
      <div><span>${S.paydays.length ? `Дараагийн орлого ${+t.end.slice(5, 7)}/${L.day(t.end)}` : 'Сар дуусахад'}</span><span>${t.daysLeft} өдөр</span></div>
      <div><span>Өдөрт</span><span>${fmt(t.perDay)}</span></div>
      <p>${t.capped ? 'Их үлдсэн ч бүгдийг өнөөдөр зарцуул гэж хэлэхгүй. Үлдсэн нь цааш шилжинэ.' : 'Унь бүр нэг өдөр. Будагдсан урт нь тэр өдрийн зарлага, тасархай цагираг нь өдрийн хэмжээ. Дээр нь дарж үзээрэй.'}</p>
    </div>
  </div><div>
    ${wait.length || soon.length || miss ? `<section class="sec"><header><h2>Хийх зүйл</h2></header><ul>
      ${miss ? `<li><div class="row hot">${icon('work')}<span><b>Орлого орсон уу?</b><small>${dname(miss)} орох ёстой байсан</small></span><button class="do" data-add="in">Нэмэх</button></div></li>` : ''}
      ${wait.length ? `<li><button class="row hot" data-move>${icon('move')}<span><b>Хуримтлал руу шилжүүлэх</b><small>${wait.length} шилжүүлэг хүлээж байна</small></span><span class="n">${fmt(wait.reduce((a, w) => a + w.amount, 0))}</span></button></li>` : ''}
      ${soon.map(({ b, days, month: k }) => `<li><div class="row">${icon('cal')}<span><b>${esc(b.name)}</b><small>${fmt(b.amount)} · ${days < 0 ? `<span class="bad">${-days} өдөр хэтэрсэн</span>` : days === 0 ? 'өнөөдөр' : days === 1 ? 'маргааш' : `${days} өдрийн дараа`}</small></span><button class="do" data-paid="${b.id}:${k}">Төлсөн</button></div></li>`).join('')}
    </ul></section>` : ''}
    ${recent.length ? `<section class="sec"><header><h2>Сүүлийн гүйлгээ</h2><button class="link" data-go="list">Бүгд ${icon('right')}</button></header><ul>${recent.map((x) => txRow(x, true)).join('')}</ul></section>` : ''}
    ${S.sample ? `<p class="soft" style="margin-top:26px;font-size:.92rem">Жишээ өгөгдөл харуулж байна. <button class="link" data-go="start">Өөрийнхөөрөө эхлэх</button></p>` : ''}
  </div></div>`;
}
const until = (t) => (S.paydays.length ? 'дараагийн орлого хүртэл' : 'сар дуустал');
function hero() {
  const t = L.today(S, now()), m = t.month, spend = L.perDaySpend(S, m);
  const say = (v) => (v >= 0 ? ['Өнөөдөр', fmt(v), 'зарцуулж болно'] : ['Өнөөдрийн хэмжээнээс', fmt(-v), 'давсан']);
  T = toono($('#toono'), { onDay: (d) => [`${mname(m)}ын ${d}`, fmt(spend[d - 1]), 'зарцуулсан'] });
  T.set({ days: spend, today: t.day, pay: L.mon(t.end) === m && S.paydays.length ? L.day(t.end) : 0, limit: Math.max(1000, t.even), sky: skyOf(S.look.sky), text: say(t.now) });
  if (shown !== null && shown !== t.now && !calm) {
    const a = shown, t0 = performance.now(), me = T;
    const f = (n) => { const k = Math.min(1, (n - t0) / 700), e = 1 - (1 - k) ** 3; if (T !== me) return; me.say(say(Math.round((a + (t.now - a) * e) / 100) * 100)); if (k < 1) requestAnimationFrame(f); else me.say(say(t.now)); };
    requestAnimationFrame(f);
  }
  shown = t.now;
}
const newest = (a, b) => b.date.localeCompare(a.date) || S.tx.indexOf(b) - S.tx.indexOf(a);
function txRow(t, withDate) {
  const c = cat(t.cat), split = t.type === 'in' && Object.values(t.split).filter(Boolean).length === 1 ? bucket(Object.keys(t.split).find((k) => t.split[k])).name : '';
  const sub = [solo() ? '' : who(t.who).name, withDate ? dname(t.date).split(',')[0] : '', t.note ? c.name : '', t.type === 'out' && t.bucket !== 'home' ? `${bucket(t.bucket).name}оос`.replace('Нөөцоос', 'Нөөцөөс') : split && `шууд ${split}`].filter(Boolean).join(' · ');
  return `<li><button class="row" data-edit="${t.id}">${icon(c.icon)}<span><b>${esc(t.note || c.name)}</b><small><span>${esc(sub)}</span>${t.talk?.length ? icon('talk') : ''}</small></span><span class="n ${t.type === 'in' ? 'good' : ''}">${t.type === 'in' ? '+' : ''}${fmt(t.amount)}</span></button></li>`;
}

// ============================================================
// Гүйлгээ
// ============================================================
let filter = 'all';
const monthNav = () => `<div class="mnav"><button class="sq" data-mon="-1" aria-label="Өмнөх сар">${icon('left')}</button><b>${month.slice(0, 4) === todayStr().slice(0, 4) ? '' : month.slice(0, 4) + ' '}${mname(month)}</b><button class="sq" data-mon="1" aria-label="Дараах сар" ${month >= L.mon(todayStr()) ? 'disabled style="opacity:.25"' : ''}>${icon('right')}</button></div>`;
function vList() {
  return `${h1('Гүйлгээ')}<div class="narrow">
    <div class="find">${icon('search')}<input id="q" type="search" placeholder="Нэр, дүн, ангиллаар хайх" value="${esc(query)}" aria-label="Гүйлгээ хайх" enterkeyhint="search"></div>
    <div class="scroll"><div class="pick" role="group" aria-label="Шүүх">${[['all', 'Бүгд'], ['out', 'Зарлага'], ['in', 'Орлого'], ...(solo() ? [] : S.members.map((m) => [m.id, m.name]))].map(([k, n]) => `<button data-filter="${k}" aria-pressed="${filter === k}">${esc(n)}</button>`).join('')}</div></div>
    <div id="rows">${listRows()}</div></div>`;
}
function listRows() {
  const q = query.trim().toLowerCase(), qn = q.replace(/[^\d]/g, '');
  const rows = S.tx.filter((t) => (q ? `${t.note} ${cat(t.cat).name} ${who(t.who).name}`.toLowerCase().includes(q) || (qn.length > 1 && String(t.amount).includes(qn)) : L.mon(t.date) === month)
    && (filter === 'all' || t.type === filter || t.who === filter)).sort(newest).slice(0, 200);
  const days = [...new Set(rows.map((r) => r.date))];
  const head = q ? `<p class="soft" style="padding-top:16px">${rows.length ? `${rows.length} гүйлгээ, бүх сараас` : ''}</p>` : `<div class="sec" style="margin-top:8px"><header>${monthNav()}<span class="soft">${rows.length} гүйлгээ</span></header></div>`;
  if (!rows.length) return `${head}<p class="none">${q ? `“${esc(query)}” олдсонгүй` : 'Энэ сард гүйлгээ алга.'}</p>`;
  return head + days.map((d) => {
    const r = rows.filter((x) => x.date === d), o = r.filter((x) => x.type === 'out').reduce((a, x) => a + x.amount, 0);
    return `<div class="dayh"><span>${dname(d)}</span><span>${o ? fmt(o) : ''}</span></div><ul>${r.map((x) => txRow(x)).join('')}</ul>`;
  }).join('');
}

// ============================================================
// Хуримтлал
// ============================================================
const when = (n) => { if (n === 0) return 'Хүрсэн'; if (!isFinite(n) || n > 600) return 'Сард нэмэх дүнгээ тавиарай'; const m = L.addMonth(L.mon(todayStr()), n); return `${m.slice(0, 4)} оны ${mname(m)}д`; };
const reach = (n) => (n && n <= 600 ? `${when(n)} хүрнэ.` : when(n));
function vSave() {
  const gs = L.goals(S), safe = L.balance(S, 'safe'), avg = L.avgSpend(S, L.mon(todayStr())), cover = avg ? safe / avg : 0, wait = L.waiting(S);
  return `${h1('Хуримтлал')}<div class="narrow">
    <p class="big">${fmt(L.balance(S, 'goal') + safe)}</p><p class="soft">Зорилго, нөөц хоёрт нийт</p>
    ${wait.length ? `<button class="row hot first" data-move style="margin-top:12px">${icon('move')}<span><b>Шилжүүлэх ${wait.length} дүн байна</b><small>Банкны апп-аараа хийгээд тэмдэглэ</small></span>${icon('right')}</button>` : ''}
    <section class="sec"><header><h2>Зорилго</h2><button class="link" data-goal="new">${icon('plus')} Нэмэх</button></header>
      ${gs.map((g, i) => `<button class="goal ${i ? '' : 'first'}" data-goal="${g.id}"><header>${icon(g.icon)}<b>${esc(g.name)}</b><span class="n">${Math.floor(g.pct)}%</span></header>
        <div class="bar"><i style="width:${g.pct}%"></i></div><p><span class="n" style="font-weight:400">${fmt(g.saved)} / ${short(g.target)}</span><span>${when(L.monthsTo(g.left, g.monthly))}</span></p></button>`).join('') || '<p class="none">Юунд хуримтлуулж байна вэ? Нэг зорилго нэмээрэй.</p>'}
    </section>
    <section class="sec"><header><h2>Нөөц мөнгө</h2><span class="n">${fmt(safe)}</span></header>
      <p style="margin:4px 0 12px">${avg ? `Орлогогүй болбол <b class="n">${cover.toFixed(1)} сар</b> амьдрахад хүрнэ.` : 'Гэнэтийн зардал, ажилгүй үед.'} <span class="soft">Зорилт: 3–6 сар.</span></p>
      <div class="months" role="img" aria-label="6 сараас ${cover.toFixed(1)}">${[0, 1, 2, 3, 4, 5].map((i) => `<i style="--v:${Math.max(0, Math.min(1, cover - i))}"></i>`).join('')}</div>
    </section>
    ${S.done.length ? `<section class="sec"><header><h2>Биелсэн</h2></header><ul>${S.done.map((d) => `<li><div class="row">${icon('star')}<span><b>${esc(d.name)}</b><small>${d.month.slice(0, 4)} оны ${mname(d.month)}</small></span><span class="n">${fmt(d.amount)}</span></div></li>`).join('')}</ul></section>` : ''}
  </div>`;
}

// ============================================================
// Тайлан
// ============================================================
function vReport() {
  const r = L.report(S, month, now()), max = Math.max(1, ...r.rows.flatMap((c) => [c.sum, c.prev]));
  const diff = r.total - r.prev, pm = mname(L.addMonth(month, -1)), mv = r.rows.filter((c) => c.prev).sort((a, b) => Math.abs(b.sum - b.prev) - Math.abs(a.sum - a.prev))[0];
  const story = !r.total ? 'Энэ сард зарлага алга' : !r.prev ? `${mname(month)}д ${short(r.total)} зарцуулжээ` : Math.abs(diff) < r.prev * 0.03 ? `${pm}ынхтай бараг адил зарцуулжээ` : `${pm}ынхаас ${short(Math.abs(diff))} ${diff < 0 ? 'бага' : 'их'} зарцуулжээ`;
  const six = [5, 4, 3, 2, 1, 0].map((k) => { const m = L.addMonth(L.mon(todayStr()), -k); return { m, i: L.incomes(S, m).reduce((a, t) => a + t.amount, 0), o: L.outs(S, m).reduce((a, t) => a + t.amount, 0) }; }), sm = Math.max(1, ...six.flatMap((x) => [x.i, x.o]));
  return `${h1('Тайлан')}<div class="narrow">${monthNav().replace('class="mnav"', 'class="mnav" style="margin-left:-12px"')}
    <p class="story">${story}.</p>
    ${mv && r.total ? `<p class="soft">Хамгийн их өөрчлөгдсөн нь ${esc(mv.name)}: ${fmt(Math.abs(mv.sum - mv.prev))} ${mv.sum < mv.prev ? 'бага' : 'их'}.${r.partial ? ' Мөн үетэй нь харьцуулав.' : ''}</p>` : ''}
    <section class="sec"><header><h2>Юунд зарцуулав</h2><span class="n">${fmt(r.total)}</span></header>
      ${r.rows.map((c) => `<div class="cmp"><div><span>${c.name}</span><span class="n">${fmt(c.sum)}</span></div><div class="bar"><i style="width:${(c.sum / max) * 100}%"></i>${c.prev ? `<u style="left:${(c.prev / max) * 100}%"></u>` : ''}</div></div>`).join('') || '<p class="none">Гүйлгээ нэмэхэд энд гарна.</p>'}
      ${r.prev ? `<p class="soft" style="font-size:.9rem;margin-top:6px">Босоо зураас: ${pm}ын мөн үе</p>` : ''}
    </section>
    <section class="sec"><header><h2>Сүүлийн 6 сар</h2></header><div class="key"><span style="--c:var(--blue)">Орлого</span><span style="--c:var(--paint)">Зарлага</span></div>
      <div class="six">${six.map((x) => `<button data-month="${x.m}" aria-pressed="${x.m === month}" aria-label="${mname(x.m)}: орлого ${fmt(x.i)}, зарлага ${fmt(x.o)}"><span><i style="height:${(x.i / sm) * 100}%"></i><i style="height:${(x.o / sm) * 100}%"></i></span>${+x.m.slice(5, 7)}-р</button>`).join('')}</div>
    </section></div>`;
}

// ============================================================
// Бид
// ============================================================
const pick = (attr, cur, list) => `<div class="pick" role="group">${list.map(([k, n]) => `<button data-${attr}="${k}" aria-pressed="${String(cur) === String(k)}">${n}</button>`).join('')}</div>`;
function vUs() {
  const p = S.rule.pct, row = (attr, ic, t, val = '') => `<li><button class="row" ${attr}>${icon(ic)}<b>${t}</b><span class="val">${val}${icon('right')}</span></button></li>`;
  return `<header class="top"><h1>Бид</h1><button class="sq" data-go="today" aria-label="Хаах">${icon('x')}</button></header><div class="narrow set">
    <ul>${S.members.map((m) => `<li><button class="row" data-name="${m.id}" style="grid-template-columns:34px minmax(0,1fr) auto">${av(m)}<b>${esc(m.name)}</b><span class="val">${icon('edit')}</span></button></li>`).join('')}
      <li><button class="row" data-invite>${icon('user')}<b>${solo() ? 'Ханиа, гэр бүлээ нэмэх' : 'Гэр бүлийн хүн нэмэх'}</b><span class="val">${icon('right')}</span></button></li></ul>
    <section class="sec"><h2>Мөнгөний дүрэм</h2><ul>${row('data-rule', 'target', 'Орлогын хуваарь', `${p.home} / ${p.goal} / ${p.safe}`)}${row('data-bills', 'repeat', 'Тогтмол төлбөр', S.bills.length || 'Нэмэх')}</ul></section>
    <section class="sec"><h2>Харагдах байдал</h2><div class="look">
      <div><p>Өнгө</p>${pick('mode', S.look.mode, [['auto', 'Утсаараа'], ['light', 'Гэрэл'], ['dark', 'Харанхуй'], ['warm', 'Нүдэнд ээлтэй']])}</div>
      <div><p>Тооноор харагдах тэнгэр</p>${pick('sky', S.look.sky, [['season', 'Улирлаар'], ['snow', 'Цас'], ['rain', 'Бороо'], ['sun', 'Нар'], ['leaf', 'Навч'], ['none', 'Тайван']])}</div>
      <div><p>Үсгийн хэмжээ</p>${pick('size', S.look.size, [[0, 'Энгийн'], [1, 'Том'], [2, 'Маш том']])}</div></div></section>
    <section class="sec"><h2>Эрх, мэдээлэл</h2><ul>${row('data-plan', 'star', 'Багц', solo() ? 'Үнэгүй' : 'Өрх')}${row('data-copyall', 'export', 'Бүх гүйлгээг хуулах', 'CSV')}${row('data-safety', 'lock', 'Мэдээлэл хаана байдаг вэ')}</ul></section>
    <section class="sec"><h2>Demo</h2><ul>${row('data-go="start"', 'edit', 'Өөрийн тоогоор эхлэх')}${row('data-reset', 'undo', 'Жишээ өгөгдлийг сэргээх')}${row('data-go=""', 'home', 'Танилцуулга хуудас')}</ul></section></div>`;
}

// ============================================================
// Цонх
// ============================================================
const dlg = $('#dlg');
function sheet(html, cls = '') { dlg.className = cls; dlg.innerHTML = `<div class="sheet">${html}</div>`; if (!dlg.open) dlg.showModal(); dlg.firstChild.scrollTop = 0; }
const head = (t, back) => `<header>${back ? `<button class="sq" ${back} aria-label="Буцах" style="margin-left:-12px">${icon('left')}</button>` : ''}<h2 style="font-size:1.25rem;flex:1">${t}</h2><button class="sq" data-x aria-label="Хаах">${icon('x')}</button></header>`;
/** Огноо: бичихгүй, сонгоно. Сүүлийн 14 өдөр, бусдыг нь засах цонхонд. */
const dayOpts = (cur) => Array.from({ length: 14 }, (_, i) => { const d = now(); d.setDate(d.getDate() - i); const s = L.iso(d); return `<option value="${s}" ${s === cur ? 'selected' : ''}>${i < 2 ? dname(s) : `${WD[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}`}</option>`; }).join('');
const close = () => dlg.open && dlg.close();
dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
dlg.addEventListener('close', () => { A = null; });

let toastT = 0;
function toast(msg, acts = []) {
  $('.toast')?.remove(); clearTimeout(toastT);
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>${acts.map(([n], i) => `<button data-t="${i}">${n}</button>`).join('')}`;
  el.onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { el.remove(); acts[b.dataset.t][1](); } };
  document.body.append(el); toastT = setTimeout(() => el.remove(), acts.length ? 7000 : 3000);
}
async function copy(text, msg) { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast(text); } }

// ---------- Нэмэх ----------
let A = null;
function openAdd(type = 'out') { A = { type, amt: 0, cat: '', date: todayStr(), bucket: 'home', note: '', way: 'split' }; paintAdd(); }
function often() {
  const seen = {};
  for (const t of S.tx) if (t.type === 'out' && !t.bill && t.note) { const k = t.note; seen[k] = { n: (seen[k]?.n || 0) + 1, t }; }
  return Object.values(seen).sort((a, b) => b.n - a.n).slice(0, 5).map((x) => x.t);
}
function paintAdd() {
  const out = A.type === 'out', fav = out ? often() : [];
  sheet(`<header><div class="seg" role="group" aria-label="Төрөл"><button data-type="out" aria-pressed="${out}">Зарлага</button><button data-type="in" aria-pressed="${!out}">Орлого</button></div><button class="sq" data-x aria-label="Хаах">${icon('x')}</button></header>
    <div class="amt" id="amt" aria-live="polite"></div>
    ${fav.length ? `<div class="scroll"><div class="pick" aria-label="Байнга давтагддаг">${fav.map((t) => `<button data-fav="${t.id}">${esc(t.note)} ${num(t.amount)}</button>`).join('')}</div></div>` : ''}
    <p class="tip" id="tip"></p>
    <div class="cats" style="${out ? '' : ''}" role="group" aria-label="${out ? 'Ангилал' : 'Орлогын төрөл'}">${(out ? L.OUT : L.IN).map((c) => `<button data-cat="${c.id}" aria-pressed="false">${icon(c.icon)}${c.name}</button>`).join('')}</div>
    <div class="meta"><select id="a-date" aria-label="Огноо">${dayOpts(A.date)}</select>${out ? `<select id="a-bucket" aria-label="Аль данснаас">${[['home', 'Өрхөөс'], ['goal', 'Зорилгоос'], ['safe', 'Нөөцөөс']].map(([k, n]) => `<option value="${k}" ${A.bucket === k ? 'selected' : ''}>${n}</option>`).join('')}</select>` : ''}<input id="a-note" placeholder="Тайлбар" maxlength="60" value="${esc(A.note)}" aria-label="Тайлбар" autocomplete="off" ${out ? '' : 'style="grid-column:span 2"'}></div>
    <div class="keys" aria-label="Тоо">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'].map((k) => `<button data-key="${k}" ${k === 'back' ? 'aria-label="Арилгах"' : ''}>${k === 'back' ? icon('back') : k}</button>`).join('')}</div>`);
  paintAmt();
}
function paintAmt() {
  const el = $('#amt'); if (!el) return;
  el.textContent = fmt(A.amt); el.classList.toggle('zero', !A.amt); el.style.fontSize = A.amt > 9_999_999 ? '2.5rem' : '';
  dlg.firstChild.classList.toggle('ready', A.amt > 0);
  $('#tip').textContent = A.amt ? (A.type === 'out' ? 'Ангилал дээр дарахад хадгална' : 'Төрөл дээр дарж үргэлжлүүлнэ') : A.cat ? 'Одоо дүнгээ бичээрэй' : 'Дүнгээ бичээрэй';
  dlg.querySelectorAll('[data-cat]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === A.cat));
}
function key(k) {
  const s = String(A.amt || '');
  A.amt = k === 'back' ? Number(s.slice(0, -1)) : Math.min(999_999_999, Number(s + k) > 999_999_999 ? A.amt : Number(s + k));
  paintAmt();
}
function chooseCat(id) {
  A.cat = id;
  if (!A.amt) { paintAmt(); const el = $('#amt'); el.classList.remove('nudge'); void el.offsetWidth; el.classList.add('nudge'); return; }
  if (A.type === 'in') return paintSplit();
  addOut({ amount: A.amt, cat: id, note: $('#a-note').value.trim(), date: $('#a-date').value || todayStr(), bucket: $('#a-bucket').value });
}
function addOut(t) {
  const row = { id: uid(), type: 'out', who: 'a', ...t };
  close();
  change(() => S.tx.push(row));
  toast(`${row.note || cat(row.cat).name} ${fmt(row.amount)}`, [['Засах', () => openEdit(row.id)], ['Буцаах', () => change(() => { S.tx = S.tx.filter((x) => x.id !== row.id); })]]);
}
// Орлого: хаашаа хуваагдахыг харуулаад асууна
function incomeSplit() {
  const before = L.incomes(S, L.mon(A.date)).filter((t) => Object.values(t.split).filter(Boolean).length > 1).reduce((a, t) => a + t.amount, 0);
  return A.way === 'split' ? L.splitIncome(A.amt, before, S.rule) : L.direct(A.amt, A.way);
}
function paintSplit() {
  if ($('#a-date')) { A.date = $('#a-date').value || todayStr(); A.note = $('#a-note').value.trim(); }
  const sp = incomeSplit();
  sheet(`${head(cat(A.cat).name, 'data-backadd')}
    <div class="amt" style="justify-content:flex-start">${fmt(A.amt)}</div>
    <div class="stack" style="height:26px;border-radius:13px">${L.BUCKETS.map((b) => `<i class="c-${b.id}" style="flex-grow:${sp[b.id]}"></i>`).join('')}</div>
    <div>${L.BUCKETS.map((b) => `<div class="step ${b.id === 'home' ? 'first' : ''}" style="grid-template-columns:14px minmax(0,1fr) auto"><i class="c-${b.id}" style="width:14px;height:14px;border-radius:4px"></i><span><b style="font-weight:600">${b.full}</b><br><small class="soft">${b.hint}</small></span><b class="n" style="font-size:1.12rem;${sp[b.id] ? '' : 'opacity:.35'}">${fmt(sp[b.id])}</b></div>`).join('')}</div>
    ${A.way === 'split' && S.rule.over && sp.home < Math.floor((A.amt * S.rule.pct.home) / 100) ? `<p class="soft" style="font-size:.92rem">Энэ сарын орлого ${fmt(S.rule.target)}-өөс давсан тул илүүг нь хуримтлалд хийж байна.</p>` : ''}
    <div><p class="soft" style="margin-bottom:8px;font-size:.92rem">Энэ удаад</p>${pick('way', A.way, [['split', 'Хуваарилах'], ['home', 'Бүгд өрхөд'], ['goal', 'Бүгд зорилгод'], ['safe', 'Бүгд нөөцөд']])}</div>
    <button class="go" data-savein>Хадгалах</button>`);
}
function saveIn() {
  const row = { id: uid(), type: 'in', who: 'a', amount: A.amt, cat: A.cat, note: A.note, date: A.date, split: incomeSplit(), moved: {} };
  const need = row.split.goal + row.split.safe;
  if (!need) close();
  change(() => S.tx.push(row));
  if (need) openMove(); else toast(`${cat(row.cat).name} ${fmt(row.amount)} нэмлээ`, [['Буцаах', () => change(() => { S.tx = S.tx.filter((x) => x.id !== row.id); })]]);
}

// ---------- Шилжүүлэх ----------
let moveList = [];
function openMove(keep) {
  if (!keep) moveList = L.waiting(S).map((w) => [w.t.id, w.b]);
  const rows = moveList.map(([id, b]) => ({ t: S.tx.find((x) => x.id === id), b })).filter((r) => r.t && r.t.split[r.b]);
  const left = rows.filter((r) => !r.t.moved?.[r.b]);
  sheet(`${head(left.length ? 'Хуримтлалаа шилжүүлэх' : 'Бүгд байрандаа орлоо')}
    <p class="soft">${left.length ? 'Банкны апп-аараа шилжүүлээд энд тэмдэглэнэ. Бид таны мөнгийг хөдөлгөдөггүй.' : 'Хуримтлал тань өслөө.'}</p>
    <div>${rows.map(({ t, b }, i) => `<div class="step ${i ? '' : 'first'}"><button class="tickb" data-tick="${t.id}:${b}" aria-label="${bucket(b).full} ${fmt(t.split[b])} шилжүүлсэн"><span class="tick" aria-pressed="${!!t.moved?.[b]}">${icon('check')}</span></button>
      <span><b class="n" style="font-size:1.15rem">${fmt(t.split[b])}</b><br><small class="soft">${bucket(b).full} · ${esc(t.note || cat(t.cat).name)}</small></span><button class="sq" data-copy="${t.split[b]}" aria-label="Дүнг хуулах">${icon('copy')}</button></div>`).join('')}</div>
    ${left.length ? `<button class="go" data-tickall>${left.length > 1 ? 'Бүгдийг шилжүүлсэн' : 'Шилжүүлсэн'}</button><button class="go alt" data-x>Дараа хийнэ</button>` : '<button class="go" data-x>Болсон</button>'}`);
}

// ---------- Засах ----------
function openEdit(id) {
  const t = S.tx.find((x) => x.id === id); if (!t) return;
  const out = t.type === 'out', opt = (list, v) => list.map((c) => `<option value="${c.id}" ${c.id === v ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  sheet(`${head(out ? 'Зарлага' : 'Орлого')}<form id="edit" data-id="${t.id}" style="display:grid;gap:14px">
    <label class="inbig" style="font-size:2.3rem"><input id="e-amt" inputmode="numeric" value="${num(t.amount)}" aria-label="Дүн"><span>₮</span></label>
    <label class="f">Тайлбар<input id="e-note" maxlength="60" value="${esc(t.note)}" placeholder="${cat(t.cat).name}"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><label class="f">Ангилал<select id="e-cat">${opt(out ? L.OUT : L.IN, t.cat)}</select></label><label class="f">Огноо<input id="e-date" type="date" value="${t.date}" max="${todayStr()}"></label>
    ${out ? `<label class="f">Аль данснаас<select id="e-bucket">${opt(L.BUCKETS, t.bucket)}</select></label>` : ''}${solo() ? '' : `<label class="f">Хэн<select id="e-who">${opt(S.members, t.who)}</select></label>`}</div>
    ${out ? '' : `<div><div class="stack">${L.BUCKETS.map((b) => `<i class="c-${b.id}" style="flex-grow:${t.split[b.id]}"></i>`).join('')}</div><p class="soft" style="margin-top:8px;font-size:.92rem">${L.BUCKETS.filter((b) => t.split[b.id]).map((b) => `${b.name} ${fmt(t.split[b.id])}`).join(' · ')}</p></div>`}
    <button class="go">Хадгалах</button></form>
    ${solo() ? '' : `<div class="talk">${(t.talk || []).map((c) => `<p>${av(who(c.who), 's')}<span>${esc(c.text)}</span></p>`).join('')}<form class="say2" id="talk" data-id="${t.id}"><input id="talk-in" maxlength="200" placeholder="Сэтгэгдэл бичих" aria-label="Сэтгэгдэл" autocomplete="off"><button class="go" style="width:auto;min-height:48px">Илгээх</button></form></div>`}
    <button class="link bad" data-del="${t.id}" style="justify-self:center">Устгах</button>`);
}
const digits = (v) => Math.min(999_999_999, Number(String(v).replace(/\D/g, '')) || 0);
function saveEdit(id) {
  const t = S.tx.find((x) => x.id === id), amount = digits($('#e-amt').value);
  if (!amount) { $('#e-amt').focus(); return; }
  change(() => {
    const was = t.amount;
    Object.assign(t, { amount, note: $('#e-note').value.trim(), cat: $('#e-cat').value, date: $('#e-date').value || t.date, who: $('#e-who')?.value || t.who });
    if (t.type === 'out') t.bucket = $('#e-bucket').value;
    else if (was !== amount) {
      const only = Object.keys(t.split).filter((k) => t.split[k]);
      const before = L.incomes(S, L.mon(t.date)).filter((x) => x !== t && S.tx.indexOf(x) < S.tx.indexOf(t)).reduce((a, x) => a + x.amount, 0);
      t.split = only.length === 1 ? L.direct(amount, only[0]) : L.splitIncome(amount, before, S.rule); t.moved = {};
    }
  });
  close(); toast('Хадгаллаа');
}
function del(id) {
  const i = S.tx.findIndex((x) => x.id === id), t = S.tx[i]; close();
  change(() => { S.tx.splice(i, 1); if (t.bill) { const b = S.bills.find((x) => x.id === t.bill); if (b) b.paid = b.paid.filter((m) => m !== L.mon(t.date)); } });
  toast('Устгалаа', [['Буцаах', () => change(() => { S.tx.splice(i, 0, t); if (t.bill) S.bills.find((x) => x.id === t.bill)?.paid.push(L.mon(t.date)); })]]);
}

// ---------- Зорилго ----------
const GI = [['plane', 'Аялал'], ['car', 'Машин'], ['home', 'Байр'], ['book', 'Сургалт'], ['bike', 'Хобби'], ['gift', 'Бэлэг'], ['star', 'Бусад']];
function openGoal(id) {
  const g = id === 'new' ? { id: 'new', name: '', target: 0, icon: 'plane', monthly: 300_000, saved: 0, left: 0 } : L.goals(S).find((x) => x.id === id), isNew = id === 'new';
  sheet(`${head(isNew ? 'Шинэ зорилго' : esc(g.name))}<form id="goalf" data-id="${g.id}" data-saved="${g.saved}" style="display:grid;gap:16px">
    ${isNew ? '' : `<div><p class="big">${fmt(g.saved)}</p><div class="bar" style="margin:12px 0 0"><i style="width:${g.pct}%"></i></div></div>`}
    <label class="f">Юунд<input id="g-name" maxlength="40" value="${esc(g.name)}" placeholder="Жишээ нь: Хөвсгөл явах" required></label>
    ${isNew ? `<div class="pick" role="group" aria-label="Төрөл">${GI.map(([k, n]) => `<button type="button" data-gi="${k}" aria-pressed="${g.icon === k}" aria-label="${n}" style="padding:0 13px">${icon(k)}</button>`).join('')}</div>` : ''}
    <label class="f">Хэдэн төгрөг<input id="g-target" inputmode="numeric" value="${g.target ? num(g.target) : ''}" placeholder="3,000,000" required></label>
    <label class="f"><span>Сард <b class="n" id="g-m" style="color:var(--ink)">${fmt(g.monthly)}</b> нэмбэл</span><input id="g-monthly" type="range" min="50000" max="2000000" step="50000" value="${g.monthly}"></label>
    <p class="story" id="g-when" style="margin:0">${g.target ? reach(L.monthsTo(g.left, g.monthly)) : ''}</p>
    <button class="go">${isNew ? 'Зорилго нэмэх' : 'Хадгалах'}</button></form>${isNew ? '' : `<button class="link bad" data-delgoal="${g.id}" style="justify-self:center">Зорилгыг хаах</button>`}`);
}
function forecast() {
  const m = +$('#g-monthly').value, target = digits($('#g-target').value), n = L.monthsTo(Math.max(0, target - +$('#goalf').dataset.saved), m);
  $('#g-m').textContent = fmt(m); $('#g-when').textContent = target ? reach(n) : '';
}
const reshare = () => { const s = S.goals.reduce((a, g) => a + g.share, 0) || 1; S.goals.forEach((g) => { g.share = (g.share / s) * 100; }); };

// ---------- Хуваарь, төлбөр, бусад ----------
let R = null;
/** Цонхыг дахин зурахад бичсэн зүйлийг алдахгүй */
function keepRule() {
  if ($('#r-target')) R.target = Math.max(100_000, digits($('#r-target').value));
  if ($('#r-days')) R.days = [...new Set(($('#r-days').value.match(/\d+/g) || []).map(Number).filter((d) => d >= 1 && d <= 31))].sort((a, b) => a - b);
}
function openRule() { R = structuredClone(S.rule); paintRule(); }
const pctRows = (p) => `<div class="stack" style="height:26px;border-radius:13px">${L.BUCKETS.map((b) => `<i class="c-${b.id}" style="flex-grow:${p[b.id]}"></i>`).join('')}</div>
  <div class="pcts"><div style="grid-template-columns:minmax(0,1fr) auto"><span><b style="font-weight:600">Өрхийн хэрэглээ</b><small>${bucket('home').hint}</small></span><output style="padding-right:8px">${p.home}%</output></div>
  ${['goal', 'safe'].map((k) => `<div><span><b style="font-weight:600">${bucket(k).full}</b><small>${bucket(k).hint}</small></span><button type="button" class="sq" data-pct="${k}:-5" aria-label="${bucket(k).full} бууруулах">${icon('minus')}</button><output>${p[k]}%</output><button type="button" class="sq" data-pct="${k}:5" aria-label="${bucket(k).full} нэмэх">${icon('plus')}</button></div>`).join('')}</div>`;
function paintRule() {
  sheet(`${head('Орлогын хуваарь')}<p class="soft">Орлого орох бүрд ингэж хуваана. Хуучин орлого өөрчлөгдөхгүй.</p>${pctRows(R.pct)}
    <label class="f">Орлого орох өдрүүд<input id="r-days" value="${(R.days ?? S.paydays).join(', ')}" placeholder="10, 25" inputmode="text" autocomplete="off"></label>
    <label class="row first" style="grid-template-columns:minmax(0,1fr) auto;cursor:pointer"><span><b style="white-space:normal">Их орлоготой сард илүүг хуримтлуулах</b><small>Сарын орлого доорх дүнгээс давбал</small></span><input type="checkbox" id="r-over" ${R.over ? 'checked' : ''} style="width:28px;height:28px;accent-color:var(--act)"></label>
    ${R.over ? `<label class="f">Сарын энгийн орлого<input id="r-target" inputmode="numeric" value="${num(R.target)}"></label>` : ''}
    <button class="go" data-saverule>Хадгалах</button>`);
}
function stepPct(p, k, d) { const v = Math.max(0, Math.min(100 - p[k === 'goal' ? 'safe' : 'goal'], p[k] + d)); p.home += p[k] - v; p[k] = v; }
function openBills() {
  const m = L.mon(todayStr());
  sheet(`${head('Тогтмол төлбөр')}<p class="soft">Өдрийн хэмжээг бодохдоо эдгээрийг урьдчилж хасна.</p>
    <div>${[...S.bills].sort((a, b) => a.day - b.day).map((b, i) => `<div class="step ${i ? '' : 'first'}" style="grid-template-columns:28px minmax(0,1fr) auto 44px">${icon(cat(b.cat).icon)}<span><b style="font-weight:500">${esc(b.name)}</b><br><small class="soft">Сар бүрийн ${b.day}-нд${b.paid?.includes(m) ? ' · төлсөн' : ''}</small></span><b class="n">${fmt(b.amount)}</b><button class="sq" data-delbill="${b.id}" aria-label="${esc(b.name)} хасах">${icon('x')}</button></div>`).join('') || '<p class="none">Байр, интернэт, зээл зэргээ нэмээрэй.</p>'}</div>
    <form id="billf" style="display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1.2fr) minmax(0,.8fr);gap:8px;align-items:end"><label class="f">Нэр<input id="b-name" maxlength="40" placeholder="Байр" required></label><label class="f">Дүн<input id="b-amt" inputmode="numeric" placeholder="285,000" required></label><label class="f">Өдөр<input id="b-day" inputmode="numeric" placeholder="5" required></label><button class="go" style="grid-column:1/-1">Нэмэх</button></form>`);
}
function paid(v) {
  const [id, m] = v.split(':'), b = S.bills.find((x) => x.id === id), row = { id: uid(), type: 'out', amount: b.amount, cat: b.cat, note: b.name, who: 'a', date: todayStr(), bucket: 'home', bill: b.id };
  change(() => { (b.paid ||= []).push(m); S.tx.push(row); });
  toast(`${b.name} төлсөн`, [['Буцаах', () => change(() => { S.tx = S.tx.filter((x) => x !== row && x.id !== row.id); b.paid = b.paid.filter((x) => x !== m); })]]);
}
const CSV = () => ['огноо,төрөл,дүн,ангилал,тайлбар,хэн', ...S.tx.map((t) => [t.date, t.type === 'in' ? 'орлого' : 'зарлага', t.amount, cat(t.cat).name, t.note, who(t.who).name].map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))].join('\n');

const SHEETS = {
  invite: () => { sheet(`${head('Гэр бүлийн хүн нэмэх')}<p>Энэ кодыг явуулаарай. Тэр хүн апп нээгээд кодоо бичихэд та хоёр нэг дэвтэртэй болно.</p><p class="code">ТООНО 274</p><button class="go" data-copy="Бидний санхүү апп-д намайг дагаад ороорой. Код: ТООНО 274">${icon('copy')} Урилга хуулах</button>${solo() ? '<button class="go alt" data-join>Demo-д нэмж үзэх</button>' : ''}<p class="soft" style="font-size:.92rem">Код 7 хоног, нэг хүнд хүчинтэй. Demo тул бодит хүн холбогдохгүй.</p>`); },
  plan: () => { sheet(`${head('Багц')}${plans()}<p class="soft" style="font-size:.92rem">Үнэ бол санал, эцсийнх биш. Demo-д төлбөр авахгүй.</p>`); },
  safety: () => { sheet(`${head('Мэдээлэл хаана байдаг вэ')}<p>Энэ demo-д бичсэн бүхэн зөвхөн <b>энэ хөтөчид</b> үлдэнэ. Хаашаа ч явахгүй.</p><p>Жинхэнэ апп-д таны өрхийн мэдээллийг зөвхөн таны өрхийн хүмүүс харна. Банкны нууц үг, картын дугаар хэзээ ч асуухгүй, мөнгө шилжүүлэх эрхгүй.</p><button class="go" data-x>Ойлголоо</button>`); },
};
const plans = () => `<div class="price">
  <div><h3>Үнэгүй</h3><strong>0₮</strong><ul>${['Нэг хүн, хязгааргүй гүйлгээ', 'Өнөөдрийн хэмжээ, хуваарь', '1 зорилго, 3 тогтмол төлбөр'].map(li).join('')}</ul></div>
  <div><h3>Өрх</h3><strong>9,900₮ <small style="font-size:1rem;font-weight:400;letter-spacing:0">сард, өрхөөр нь</small></strong><ul>${['6 хүртэл хүн нэг дэвтэрт', 'Хязгааргүй зорилго, төлбөр', 'Бүх сарын тайлан, хуулга', 'Гүйлгээн дээр сэтгэгдэл, мэдэгдэл'].map(li).join('')}</ul></div></div>`;
const li = (t) => `<li>${icon('check')}<span>${t}</span></li>`;

// ============================================================
// Анхны алхам: нэг дэлгэцэнд нэг асуулт, бүртгэлгүй
// ============================================================
let F = null;
function start() {
  F ||= { step: 0, mode: '', amount: 0, wait: 0, pct: { home: 60, goal: 20, safe: 20 } };
  const body = [
    () => `<h1>Хэн ашиглах вэ?</h1><div class="who">${[['solo', 'Ганцаараа', 'Зөвхөн миний мөнгө'], ['pair', 'Хосоороо', 'Хоёулаа нэг дэвтэрт бичнэ'], ['fam', 'Гэр бүлээрээ', 'Хүүхэд, эцэг эхтэйгээ']].map(([k, a, b]) => `<button data-mode0="${k}"><span><b>${a}</b><small>${b}</small></span>${icon('right')}</button>`).join('')}</div>`,
    () => `<h1>Одоо хэдэн төгрөг байна?</h1><form id="inc" style="display:grid;gap:18px"><label class="inbig"><input id="f-amt" inputmode="numeric" autocomplete="off" value="${F.amount ? num(F.amount) : ''}" placeholder="0" aria-label="Одоо байгаа мөнгө"><span>₮</span></label>${pick('quick', '', [[500_000, '500 мянга'], [1_500_000, '1.5 сая'], [2_500_000, '2.5 сая'], [4_000_000, '4 сая']])}<p class="soft">Данс, бэлнээ нийлүүлээд ойролцоогоор. Дараа нь засна.</p><button class="go">Үргэлжлүүлэх</button></form>`,
    () => `<h1>Дараагийн орлого хэзээ орох вэ?</h1><div class="who">${[[7, 'Долоо хоногийн дотор'], [14, 'Хоёр долоо хоногийн дараа'], [30, 'Сарын дараа']].map(([k, a]) => { const d = now(); d.setDate(d.getDate() + k); return `<button data-wait0="${k}"><span><b>${a}</b><small>${d.getMonth() + 1}-р сарын ${d.getDate()} орчим</small></span>${icon('right')}</button>`; }).join('')}</div>`,
    () => { const s = first(), t = L.today(s, now()); return `<h1>Ингэж хуваая</h1>${pctRows(F.pct)}<p style="font-size:1.1rem">Өрхөд <b class="n">${fmt(t.left)}</b>. ${t.daysLeft} өдөр хүргэхэд өдөрт <b class="n">${fmt(t.perDay)}</b>.</p><button class="go" data-finish>Эхлэх</button>`; },
  ][F.step]();
  $('#root').innerHTML = `<div class="start"><header class="top"><button class="sq" data-startback aria-label="Буцах" style="margin-left:-10px">${icon('left')}</button><div class="dots" aria-label="${F.step + 1}-р алхам, нийт 4">${[0, 1, 2, 3].map((i) => `<i class="${i === F.step ? 'on' : ''}"></i>`).join('')}</div><span style="width:44px"></span></header><main>${body}</main></div>`;
  if (F.step === 1) $('#f-amt').focus();
}
function first() {
  const s = blank(F.mode === 'solo' ? 'solo' : 'pair'), d = now(); d.setDate(d.getDate() + F.wait);
  s.look = S.look; s.rule = { pct: { ...F.pct }, target: 4_000_000, over: false }; s.touched = true; s.paydays = [d.getDate()];
  s.tx = [{ id: uid(), type: 'in', who: 'a', amount: F.amount, cat: 'else', note: 'Эхний үлдэгдэл', date: todayStr(), split: L.allocate(F.amount, s.rule), moved: {} }];
  return s;
}
function finish() {
  S = first(); F = null; shown = null; save(); go('today');
}

// ============================================================
// Танилцуулга
// ============================================================
let landed = false;
function landing() {
  if (!landed) {
    landed = true;
    document.querySelectorAll('[data-i]').forEach((e) => { e.outerHTML = icon(e.dataset.i); });
    document.querySelectorAll('[data-mark]').forEach((e) => { e.outerHTML = MARK; });
    $('#plans').innerHTML = plans();
    $('#pay').addEventListener('input', pay); pay();
  }
  const s = sample(now()), t = L.today(s, now()), spend = L.perDaySpend(s, t.month);
  T = toono($('#hero'), { onDay: (d) => [`${mname(t.month)}ын ${d}`, fmt(spend[d - 1]), 'зарцуулсан'] });
  T.set({ days: spend, today: t.day, pay: L.mon(t.end) === t.month ? L.day(t.end) : 0, limit: Math.max(1000, t.even), sky: skyOf(S.look.sky), text: ['Өнөөдөр', fmt(t.now), 'зарцуулж болно'] });
}
function pay() {
  const v = +$('#pay').value, a = L.allocate(v, { pct: { home: 60, goal: 20, safe: 20 }, target: 4_000_000, over: true });
  $('#pay-v').textContent = fmt(v); $('#pay-s').innerHTML = L.BUCKETS.map((b) => `<i class="c-${b.id}" style="flex-grow:${a[b.id]}"></i>`).join('');
  $('#pay-3').innerHTML = L.BUCKETS.map((b) => `<p><b>${fmt(a[b.id])}</b><span>${b.full}</span></p>`).join('');
}

// ============================================================
// Үйлдэл
// ============================================================
const ON = {
  go: (v) => { close(); go(v); },
  add: (v) => openAdd(v || 'out'),
  how: (_, b) => { const h = $('#how'); h.hidden = !h.hidden; b.setAttribute('aria-expanded', !h.hidden); },
  x: close, move: () => openMove(), edit: openEdit, paid, goal: openGoal, rule: openRule, bills: openBills, invite: SHEETS.invite, plan: SHEETS.plan, safety: SHEETS.safety,
  type: (v) => { A.type = v; A.cat = ''; A.note = $('#a-note').value; paintAdd(); }, key, cat: chooseCat,
  fav: (id) => { const t = S.tx.find((x) => x.id === id); addOut({ amount: t.amount, cat: t.cat, note: t.note, date: $('#a-date').value || todayStr(), bucket: 'home' }); },
  way: (v) => { A.way = v; paintSplit(); }, savein: saveIn, backadd: () => paintAdd(),
  tick: (v) => { const [id, b] = v.split(':'); change(() => { const t = S.tx.find((x) => x.id === id); t.moved = { ...t.moved, [b]: !t.moved?.[b] }; }); openMove(true); },
  tickall: () => { change(() => moveList.forEach(([id, b]) => { const t = S.tx.find((x) => x.id === id); if (t) t.moved = { ...t.moved, [b]: true }; })); openMove(true); },
  copy: (v) => copy(v, 'Хууллаа'), copyall: () => copy(CSV(), 'Бүх гүйлгээг CSV-ээр хууллаа'),
  del, filter: (v) => { filter = v; render(); }, mon: (v) => { const m = L.addMonth(month, +v); if (m <= L.mon(todayStr())) { month = m; render(); } }, month: (v) => { month = v; render(); },
  mode: (v) => change(() => { S.look.mode = v; }), sky: (v) => change(() => { S.look.sky = v; }), size: (v) => change(() => { S.look.size = +v; }),
  pct: (v) => { const [k, d] = v.split(':'); if (F) { stepPct(F.pct, k, +d); start(); } else { keepRule(); stepPct(R.pct, k, +d); paintRule(); } },
  saverule: () => { keepRule(); const { days, ...rule } = R; close(); change(() => { S.rule = rule; S.paydays = days; }); toast('Дараагийн орлогоос эхэлж үйлчилнэ'); },
  delbill: (id) => { change(() => { S.bills = S.bills.filter((b) => b.id !== id); }); openBills(); },
  gi: (v) => { $('#goalf').dataset.icon = v; dlg.querySelectorAll('[data-gi]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.gi === v)); },
  delgoal: (id) => { const old = structuredClone(S.goals); close(); change(() => { S.goals = S.goals.filter((g) => g.id !== id); reshare(); }); toast('Зорилгыг хаалаа', [['Буцаах', () => change(() => { S.goals = old; })]]); },
  join: () => { close(); change(() => S.members.push({ id: 'b', name: 'Хань' })); toast('Нэгдлээ. Одоо хоёулаа нэг дэвтэртэй.'); },
  name: (id) => { const m = who(id); sheet(`${head('Нэр')}<form id="namef" data-id="${id}" style="display:grid;gap:16px"><label class="f">Апп дээр харагдах нэр<input id="n-name" maxlength="24" value="${esc(m.name)}" required></label><button class="go">Хадгалах</button></form>`); },
  reset: () => { S = fresh(S.look); shown = null; save(); go('today'); toast('Жишээ өгөгдөл сэргэлээ'); },
  mode0: (v) => { F.mode = v; F.step = 1; start(); }, quick: (v) => { F.amount = +v; F.step = 2; start(); }, wait0: (v) => { F.wait = +v; F.step = 3; start(); }, finish,
  startback: () => { if (F.step) { F.step--; start(); } else { F = null; history.length > 1 ? history.back() : go(''); } },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button, a'); if (!b) return;
  for (const k in b.dataset) if (ON[k]) { ON[k](b.dataset[k], b); return; }
});
document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target, id = f.dataset.id;
  if (f.id === 'edit') saveEdit(id);
  if (f.id === 'talk') { const v = $('#talk-in').value.trim(); if (v) { change(() => { const t = S.tx.find((x) => x.id === id); (t.talk ||= []).push({ who: 'a', text: v }); }); openEdit(id); } }
  if (f.id === 'inc') { F.amount = digits($('#f-amt').value); if (F.amount >= 10_000) { F.step = 2; start(); } else $('#f-amt').focus(); }
  if (f.id === 'namef') { const v = $('#n-name').value.trim(); if (v) { close(); change(() => { who(id).name = v; }); } }
  if (f.id === 'billf') { const amount = digits($('#b-amt').value), d = Math.max(1, Math.min(31, digits($('#b-day').value))); if (amount) { change(() => S.bills.push({ id: uid(), name: $('#b-name').value.trim(), amount, day: d, cat: 'home', paid: d < now().getDate() ? [L.mon(todayStr())] : [] })); openBills(); } }
  if (f.id === 'goalf') {
    const target = digits($('#g-target').value), name = $('#g-name').value.trim(), monthly = +$('#g-monthly').value; if (!target || !name) return;
    close();
    change(() => { if (id === 'new') { S.goals.push({ id: uid(), name, target, monthly, icon: f.dataset.icon || 'plane', share: S.goals.length ? 100 / S.goals.length : 100 }); reshare(); } else Object.assign(S.goals.find((g) => g.id === id), { name, target, monthly }); });
    toast(id === 'new' ? 'Зорилго нэмлээ' : 'Хадгаллаа');
  }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (['e-amt', 'g-target', 'r-target', 'b-amt', 'f-amt'].includes(t.id)) { const v = digits(t.value); t.value = v ? num(v) : ''; }
  if (t.id === 'q') { query = t.value; $('#rows').innerHTML = listRows(); }
  if (t.id === 'g-monthly' || t.id === 'g-target') forecast();
});
document.addEventListener('change', (e) => { if (e.target.id === 'r-over') { keepRule(); R.over = e.target.checked; paintRule(); } });
// Компьютер дээр: тоогоо гараас бичнэ
dlg.addEventListener('keydown', (e) => {
  if (!A || !$('#amt') || !$('.keys') || /INPUT|SELECT/.test(e.target.tagName)) return;
  if (/^\d$/.test(e.key)) { e.preventDefault(); key(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); key('back'); }
});
addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { S = load(); render(); } });

render();
