import * as L from './logic.js';
import { sample } from './sample.js';
import { icon } from './icons.js';
import { air, skyOf } from './air.js';

const { fmt, num, short, cat, mon, day } = L;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'sanhuu-v3', now = () => new Date(), today = () => L.iso(now()), cur = () => mon(today());
const uid = () => `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const digits = (v) => Math.min(9_999_999_999, Number(String(v).replace(/\D/g, '')) || 0);
const MARK = '<svg viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="8" fill="var(--act)"/><path d="M6.5 19.5l5-6 4 3.2 6-8.2" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ============================================================ Төлөв
let S = load(), view = '', M = cur(), query = '', filter = 'all', cal = false, calDay = '', stopAir = () => {};
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.v === 3 && !(s.sample && !s.touched && s.on !== today())) return s; } catch { /* хадгалалтгүй */ }
  return fresh();
}
function fresh(look) { const s = sample(now()); s.on = today(); if (look) s.look = look; return s; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* хадгалалтгүй */ } }
const change = (fn) => { fn(); S.touched = true; save(); render(); };
/** Өөрчилж, "Буцаах"-тай мэдэгдэл гаргана */
const undoable = (msg, fn, acts = []) => { const old = structuredClone(S); change(fn); toast(msg, [...acts, ['Буцаах', () => { S = old; save(); render(); }]]); };

const who = (id) => S.members.find((m) => m.id === id) || S.members[0];
const av = (m, cls = '') => `<span class="av ${m.id === 'b' ? 'b' : ''} ${cls}" aria-hidden="true">${esc(m.name.trim()[0]?.toUpperCase() || '?')}</span>`;
const solo = () => S.members.length < 2;
const accOf = (id) => S.accounts.find((a) => a.id === id);
const payable = () => S.accounts.filter((a) => a.kind === 'bank' || a.kind === 'cash');
function look() {
  const m = S.look.mode, h = document.documentElement;
  h.dataset.mode = m !== 'auto' ? m : (h.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')); h.dataset.size = S.look.size;
}
new MutationObserver(look).observe(document.documentElement, { attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', look);

const WD = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
const mname = (m) => `${+m.slice(5, 7)}-р сар`;
const wday = (s) => WD[new Date(`${s}T12:00`).getDay()];
const dname = (s) => { const d = L.gap(s, today()); return d === 0 ? 'Өнөөдөр' : d === 1 ? 'Өчигдөр' : `${+s.slice(5, 7)}-р сарын ${day(s)}, ${wday(s)}`; };
const inDays = (n) => (n < 0 ? `<span class="bad">${-n} өдөр хоцорсон</span>` : n === 0 ? 'Өнөөдөр' : n === 1 ? 'Маргааш' : (() => { const d = now(); d.setDate(d.getDate() + n); return `${d.getMonth() + 1}/${d.getDate()}-нд`; })());
const ic = (c) => `<span class="ic" style="--h:${c.hue ?? 158}">${icon(c.icon)}</span>`;
const icNo = (k) => `<span class="ic no">${icon(k)}</span>`;

// ============================================================ Чиглүүлэлт
const VIEWS = { home: vHome, budget: vBudget, list: vList, money: vMoney, report: vReport, us: vUs };
const go = (v) => { if (location.hash.slice(1) === v) render(); else location.hash = v; };
addEventListener('hashchange', () => { query = ''; M = cur(); calDay = ''; if (dlg.open) dlg.close(); $('.toast')?.remove(); render(); scrollTo(0, 0); });
function render() {
  const v = location.hash.slice(1), app = v in VIEWS || v === 'start';
  stopAir(); $('#land').hidden = app; $('#root').hidden = !app; look(); view = v;
  if (!app) return landing();
  if (v === 'start') return start();
  $('#root').innerHTML = `<div class="app">${v === 'home' ? '<canvas class="air" aria-hidden="true"></canvas>' : ''}${VIEWS[v]()}</div>
    <div class="tabs"><a class="brand" href="#">${MARK}<span>Бидний санхүү</span></a><nav aria-label="Үндсэн цэс">
      ${[['home', 'home', 'Нүүр'], ['budget', 'pie', 'Төсөв']].map(tab).join('')}<button class="add" data-add aria-label="Гүйлгээ нэмэх">${icon('plus')}</button>${[['list', 'list', 'Гүйлгээ'], ['money', 'wallet', 'Данс']].map(tab).join('')}</nav></div>`;
  if (v === 'home') { stopAir = air($('#root .air'), skyOf(S.look.sky, now().getMonth() + 1)); bindChart($('#root .chart'), S); }
}
const tab = ([v, k, n]) => `<button data-go="${v}" ${view === v || (v === 'home' && view === 'report') ? 'aria-current="page"' : ''}>${icon(k)}${n}</button>`;
const people = () => `<button class="ppl" data-go="us" aria-label="Бид ба тохиргоо">${S.members.map((m) => av(m)).join('')}</button>`;
const h1 = (t) => `<header class="top"><h1>${t}</h1>${people()}</header>`;
const monthNav = () => `<div class="mnav" style="margin-left:-12px"><button class="sq" data-mon="-1" aria-label="Өмнөх сар">${icon('left')}</button><b>${M.slice(0, 4) === cur().slice(0, 4) ? '' : `${M.slice(0, 4)} `}${mname(M)}</b><button class="sq" data-mon="1" aria-label="Дараах сар" ${M >= cur() ? 'disabled style="opacity:.25"' : ''}>${icon('right')}</button></div>`;

// ============================================================ Нүүр
function chart(s, m) {
  const r = L.month(s, m, now()), a = L.curve(s, m, r.day), b = L.curve(s, L.addMonth(m, -1)), n = Math.max(r.dim, b.length) - 1, top = Math.max(1, ...a, ...b) * 1.06;
  const x = (i) => (i / n) * 100, y = (v) => 100 - (v / top) * 100, path = (d) => d.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join('');
  return `<div class="chart" role="img" aria-label="Энэ сарын зарлага өдрөөр, өнгөрсөн сартай харьцуулсан"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${b.at(-1) ? `<path class="l1" d="${path(b)}"/>` : ''}<path class="ar" d="${path(a)}L${x(a.length - 1)} 100L0 100Z"/><path class="l2" d="${path(a)}"/></svg><u hidden></u><i style="left:${x(a.length - 1)}%;top:${y(a.at(-1))}%"></i></div>
    <div class="axis"><span>1</span><span>${Math.round(r.dim / 2)}</span><span>${r.dim}</span></div><div class="key" style="margin-top:4px"><span style="--c:var(--act)">Энэ сар</span>${b.at(-1) ? '<span style="--c:var(--prev)">Өнгөрсөн сар</span>' : ''}</div>`;
}
function spendText(s, m, d) {
  const a = L.curve(s, m, d).at(-1) || 0, pm = L.addMonth(m, -1), b = L.curve(s, pm)[Math.min(d, L.daysIn(pm)) - 1], df = a - b;
  return [a, !b ? '' : Math.abs(df) < b * 0.02 ? 'Өнгөрсөн сарын мөн үетэй ижил' : `<span class="${df > 0 ? 'bad' : 'good'}">${fmt(Math.abs(df))} ${df > 0 ? 'илүү' : 'бага'}</span> өнгөрсөн сарын мөн үеэс`];
}
const spendHead = (s) => { const t = spendText(s, cur(), now().getDate()); return `<p class="cap" data-cap>Энэ сард зарцуулсан</p><p class="huge" data-sum>${fmt(t[0])}</p><p class="delta" data-delta>${t[1]}</p>`; };
function bindChart(el, s) {
  if (!el) return; const box = el.parentElement, u = $('u', el), i = $('i', el), base = i.getAttribute('style'), dim = L.daysIn(cur()), nd = now().getDate();
  const n = Math.max(dim, L.daysIn(L.addMonth(cur(), -1))) - 1, a = L.curve(s, cur(), nd), top = Math.max(1, ...a, ...L.curve(s, L.addMonth(cur(), -1))) * 1.06;
  const put = (d, cap) => { const t = spendText(s, cur(), d); $('[data-cap]', box).textContent = cap; $('[data-sum]', box).textContent = fmt(t[0]); $('[data-delta]', box).innerHTML = t[1]; };
  const move = (e) => { const r = el.getBoundingClientRect(), d = Math.max(1, Math.min(nd, Math.round(((e.clientX - r.left) / r.width) * n) + 1)); u.hidden = false; u.style.left = i.style.left = `${((d - 1) / n) * 100}%`; i.style.top = `${100 - (a[d - 1] / top) * 100}%`; put(d, d === nd ? 'Энэ сард зарцуулсан' : `${mname(cur())}ын 1–${d}-нд`); };
  const off = () => { u.hidden = true; i.setAttribute('style', base); put(nd, 'Энэ сард зарцуулсан'); };
  el.addEventListener('pointerdown', move); el.addEventListener('pointermove', move); el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
}
const flexBar = (r) => { const p = r.flex ? (r.flexSpent / r.flex) * 100 : r.flexSpent ? 100 : 0; return `<div class="bar ${r.left < 0 ? 'no' : ''}"><i style="width:${Math.min(100, p)}%"></i>${r.cur ? `<u style="left:${r.pace * 100}%"></u>` : ''}</div>${r.cur ? `<div class="mark"><span style="left:${Math.max(9, Math.min(91, r.pace * 100))}%">өнөөдөр</span></div>` : ''}`; };
function flexSay(r) {
  if (!r.cur) return r.left < 0 ? `Төсвөөс ${fmt(-r.left)} хэтэрсэн` : `Төсвөөс ${fmt(r.left)} хэмнэсэн`;
  if (r.left < 0) return `<span class="bad">Төсвөөс хэтэрсэн.</span> Сар дуустал ${r.daysLeft} өдөр байна.`;
  return `Сар дуустал ${r.daysLeft} өдөр, өдөрт <b class="n">${fmt(r.perDay)}</b> орчим`;
}
function vHome(s = S) {
  const r = L.month(s, cur(), now()), up = L.upcoming(s, now()), w = L.worth(s), recent = [...s.tx].sort(newest).slice(0, 5), empty = !s.tx.length;
  const save_ = L.saving(s, cur()).filter((a) => a.need), missing = r.got < s.plan.income * 0.98 ? s.plan.income - r.got : 0;
  return `<header class="top"><a class="brand" href="#">${MARK}<span>Бидний санхүү</span></a>${people()}</header><div class="cols"><div>
    <section>${empty ? `<p class="cap">Энэ сард зарцуулсан</p><p class="huge">0₮</p><p class="delta soft">Анхны зарлагаа ＋ товчоор бичээрэй</p>` : spendHead(s) + chart(s, cur())}</section>
    <section class="sec"><header><h2>Уян зардал</h2><button class="link" data-go="budget">Төсөв ${icon('right')}</button></header>
      <div class="two"><b style="font-size:1.55rem;font-weight:600;letter-spacing:-.025em">${fmt(Math.abs(r.left))} <span style="font-size:1rem;font-weight:400;letter-spacing:0" class="soft">${r.left < 0 ? 'хэтэрсэн' : 'үлдсэн'}</span></b><span class="soft">${short(r.flex)}-аас</span></div>
      ${flexBar(r)}<p>${flexSay(r)}</p></section>
  </div><div>
    ${up.length || save_.length ? `<section class="sec"><header><h2>Удахгүй</h2><span class="n">${fmt(up.reduce((a, f) => a + f.amount, 0) + save_.reduce((a, f) => a + f.need, 0))}</span></header><ul>
      ${up.map((f) => `<li><div class="row">${ic(cat(f.cat))}<span><b>${esc(f.name)}</b><small>${fmt(f.amount)} · ${inDays(f.days)}</small></span><button class="do" data-pay="${f.id}:${f.m}">Төлсөн</button></div></li>`).join('')}
      ${save_.map((a) => `<li><div class="row">${icNo(a.icon || 'save')}<span><b>${esc(a.name)}</b><small>${fmt(a.need)} · хуримтлал</small></span><button class="do" data-put="${a.id}">Хийсэн</button></div></li>`).join('')}</ul></section>` : ''}
    <section class="sec"><header><h2>Дансанд</h2><span class="n">${fmt(w.cash)}</span></header><ul>${s.accounts.filter((a) => a.kind === 'bank' || a.kind === 'cash').map((a) => accRow(s, a)).join('')}</ul>${missing && !empty ? `<p class="soft" style="font-size:.94rem;margin-top:4px">Энэ сард ${fmt(missing)} орлого орох ёстой.</p>` : ''}</section>
    ${recent.length ? `<section class="sec"><header><h2>Сүүлийн гүйлгээ</h2><button class="link" data-go="list">Бүгд ${icon('right')}</button></header><ul>${recent.map((t) => txRow(t, true)).join('')}</ul></section>` : ''}
    <button class="row first" data-go="report" style="margin-top:22px">${icNo('chart')}<span><b>Тайлан</b><small>Юунд хэдийг зарцуулав, 6 сараар</small></span>${icon('right')}</button>
    ${s.sample ? '<p class="soft" style="margin-top:18px;font-size:.94rem">Зохиомол айлын жишээ. <button class="link" data-go="start">Өөрийнхөөрөө эхлэх</button></p>' : ''}
  </div></div>`;
}
const newest = (a, b) => b.date.localeCompare(a.date) || S.tx.indexOf(b) - S.tx.indexOf(a);
function txRow(t, dated) {
  const c = cat(t.cat), mv = t.type === 'move', name = mv ? `${accOf(t.acc)?.name || 'Данс'} → ${accOf(t.to)?.name || 'данс'}` : t.note || c.name;
  const sub = [dated ? dname(t.date).split(',')[0] : '', !mv && t.note && t.note !== c.name ? c.name : '', mv ? 'Шилжүүлэг' : accOf(t.acc)?.name, solo() ? '' : who(t.who).name].filter(Boolean).join(' · ');
  return `<li><button class="row" data-edit="${t.id}">${mv ? icNo('move') : ic(c)}<span><b>${esc(name)}</b><small><span>${esc(sub)}</span>${t.talk?.length ? icon('talk') : ''}</small></span><span class="n ${t.type === 'in' ? 'good' : mv ? 'soft' : ''}">${t.type === 'in' ? '+' : ''}${fmt(t.amount)}</span></button></li>`;
}
const accRow = (s, a) => { const b = L.balance(s, a); return `<li><button class="row" data-acc="${a.id}">${icNo({ bank: 'bank', cash: 'cash', save: a.icon || 'save', loan: 'bank', thing: a.icon || 'building' }[a.kind])}<span><b>${esc(a.name)}</b>${accSub(a, b)}</span><span class="n ${b < 0 ? 'bad' : ''}">${fmt(b)}</span></button></li>`; };
const until = (n) => (n === 0 ? 'Хүрсэн' : !isFinite(n) || n > 720 ? '' : (() => { const m = L.addMonth(cur(), n); return `${m.slice(0, 4)} оны ${mname(m)}д`; })());
function accSub(a, b) {
  if (a.kind === 'loan') { const n = L.loanMonths(b, a.rate, a.pay); return `<small>${n === 0 ? 'Дууссан' : isFinite(n) ? `${until(n)} дуусна` : 'Төлбөр хүүгээ хүрэхгүй байна'}</small>`; }
  if (a.kind === 'save' && a.target) return `<div class="bar thin" style="--c:var(--save)"><i style="width:${Math.min(100, (b / a.target) * 100)}%"></i></div>`;
  return '';
}

// ============================================================ Төсөв
function vBudget() {
  const r = L.month(S, M, now()), by = L.byCat(S, M, { flex: true }), lim = S.plan.limits, fx = L.fixed(S, M, now()).filter((f) => !f.skip), ys = L.yearly(S, now()), sv = L.saving(S, M);
  const ids = L.OUT.map((c) => c.id).filter((id) => lim[id] || by[id]).sort((a, b) => (lim[b] || 0) - (lim[a] || 0) || (by[b] || 0) - (by[a] || 0)), paid = fx.filter((f) => f.tx).length;
  const add = (k, l) => `<button class="link" data-${k}="new" aria-label="${l} нэмэх">${icon('plus')} Нэмэх</button>`;
  return `${h1('Төсөв')}${monthNav()}<div class="cols"><div>
    <section><p class="cap">Уян зардалд ${r.left < 0 ? 'хэтэрсэн' : 'үлдсэн'}</p><p class="huge ${r.left < 0 ? 'bad' : ''}">${fmt(Math.abs(r.left))}</p>${flexBar(r)}<p>${flexSay(r)}</p></section>
    <section class="sec"><header><h2>Уян зардал</h2><span class="n">${short(r.flexSpent)} / ${short(r.flex)}</span></header>
      ${ids.map((id) => { const c = cat(id), a = by[id] || 0, l = lim[id]; return `<button class="lim" data-limit="${id}">${ic(c)}<span><span class="two"><b>${c.name}</b><span>${l ? (a > l ? `<b class="bad">${fmt(a - l)}</b> хэтэрсэн` : `<b>${fmt(l - a)}</b> үлдсэн`) : `<b>${fmt(a)}</b>`}</span></span>${l ? `<div class="bar thin ${a > l ? 'no' : ''}" style="--c:hsl(${c.hue} 45% 46%)"><i style="width:${Math.min(100, (a / l) * 100)}%"></i></div>` : '<small class="soft">Хязгаар тавиагүй</small>'}</span></button>`; }).join('') || '<p class="none">Зарлага бичихэд ангиллаараа энд гарна.</p>'}</section>
  </div><div>
    <section class="sec"><header><h2>Тогтмол</h2>${add('fix', 'Тогтмол төлбөр')}</header><p class="soft">Сар бүр төлдөг. ${fx.length ? `${fx.length}-аас ${paid} нь төлөгдсөн.` : 'Байр, зээл, цэцэрлэг, утас.'}</p><ul>${fx.map((f) => `<li><button class="row" data-fix="${f.id}">${ic(cat(f.cat))}<span><b>${esc(f.name)}</b><small>${f.tx ? `<span class="paid">${icon('check')}Төлсөн</span>` : M === cur() ? inDays(f.days) : `Сар бүрийн ${f.day}-нд`}</small></span><span class="n">${fmt(f.tx?.amount ?? f.amount)}</span></button></li>`).join('')}</ul></section>
    <section class="sec"><header><h2>Хааяа гардаг том зардал</h2>${add('year', 'Том зардал')}</header><p class="soft">Жилд нэг удаа. Сар бүр багаар тавьбал гэнэт дарахгүй.</p><ul>${ys.map((y) => `<li><button class="row" data-year="${y.id}">${ic(cat(y.cat))}<span><b>${esc(y.name)}</b><small>${mname(y.due)}д · сард ${fmt(y.each)}</small></span><span class="n">${fmt(y.amount)}</span></button></li>`).join('')}</ul></section>
    <section class="sec"><header><h2>Хуримтлал</h2>${add('goal', 'Зорилго')}</header><ul>${sv.map((a) => `<li><button class="row" data-acc="${a.id}">${icNo(a.icon || 'save')}<span><b>${esc(a.name)}</b><small>${a.need ? `Энэ сард ${fmt(a.monthly)}` : `<span class="paid">${icon('check')}Энэ сарынхыг хийсэн</span>`}</small></span><span class="n">${fmt(a.bal)}</span></button></li>`).join('') || '<p class="soft">Юунд хуримтлуулж байна вэ?</p>'}</ul></section>
    <section class="sec"><header><h2>Сарын орлогоо яаж хуваав</h2></header>${mix(r)}<div class="eq"><button data-income><span></span><span>Сарын орлого</span><b class="n">${fmt(r.income)}</b></button>${[['c1', 'Тогтмол', r.fixed], ['c2', 'Хааяа гардаг', r.yearly], ['c3', 'Хуримтлал', r.save]].map(([c, n, v]) => `<div><i class="${c}"></i><span>${n}</span><span class="n">−${num(v)}₮</span></div>`).join('')}<div class="sum"><i class="c4"></i><span>Уян зардал</span><span class="n">${fmt(r.full)}</span></div></div>
      ${r.over ? '<p class="bad" style="margin-top:8px">Тогтмол зардал, хуримтлал орлогоос их байна. Аль нэгийг багасгах хэрэгтэй.</p>' : ''}<button class="go alt" data-income style="margin-top:14px">Орлогоо өөрчлөх</button></section>
  </div></div>`;
}
const mix = (r) => `<div class="mix" aria-hidden="true">${[['c1', r.fixed], ['c2', r.yearly], ['c3', r.save], ['c4', Math.max(0, r.full)]].filter((x) => x[1] > 0).map(([c, v]) => `<i class="${c}" style="flex:${v} 1 0"></i>`).join('')}</div>`;

// ============================================================ Гүйлгээ
const pickRow = (key, val, list) => `<div class="pick" role="group">${list.map(([k, n]) => `<button data-${key}="${k}" aria-pressed="${String(val) === String(k)}">${esc(n)}</button>`).join('')}</div>`;
function vList() {
  return `<header class="top"><h1>Гүйлгээ</h1><div style="display:flex;align-items:center"><button class="sq" data-cal aria-label="${cal ? 'Жагсаалтаар' : 'Хуанлиар'} харах">${icon(cal ? 'list' : 'grid')}</button>${people()}</div></header><div class="narrow">
    ${cal ? '' : `<div class="find">${icon('search')}<input id="q" type="search" placeholder="Нэр, дүн, ангиллаар хайх" value="${esc(query)}" aria-label="Гүйлгээ хайх"></div><div class="scroll">${pickRow('filter', filter, [['all', 'Бүгд'], ['out', 'Зарлага'], ['in', 'Орлого'], ['move', 'Шилжүүлэг'], ...(solo() ? [] : S.members.map((m) => [m.id, m.name]))])}</div>`}
    <div id="rows">${cal ? calendar() : listRows()}</div></div>`;
}
function listRows() {
  const q = query.trim().toLowerCase(), qn = q.replace(/\D/g, '');
  const rows = S.tx.filter((t) => (q ? `${t.note} ${cat(t.cat).name} ${who(t.who).name} ${accOf(t.acc)?.name}`.toLowerCase().includes(q) || (qn.length > 1 && String(t.amount).includes(qn)) : mon(t.date) === M) && (filter === 'all' || t.type === filter || t.who === filter)).sort(newest).slice(0, 250);
  const i = rows.filter((t) => t.type === 'in').reduce((a, t) => a + t.amount, 0), o = rows.filter((t) => t.type === 'out').reduce((a, t) => a + t.amount, 0);
  const head = q ? (rows.length ? `<p class="soft" style="padding-top:14px">${rows.length} гүйлгээ, бүх сараас</p>` : '') : `<div class="two" style="align-items:center;margin-top:6px">${monthNav()}<span style="font-size:.94rem;white-space:nowrap"><span class="good">+${short(i)}</span>&ensp;−${short(o)}</span></div>`;
  if (!rows.length) return `${head}<p class="none">${q ? `“${esc(query)}” олдсонгүй` : 'Гүйлгээ алга.'}</p>`;
  return head + [...new Set(rows.map((r) => r.date))].map((d) => dayBlock(d, rows.filter((r) => r.date === d))).join('');
}
const dayBlock = (d, r) => { const o = r.filter((x) => x.type === 'out').reduce((a, x) => a + x.amount, 0); return `<div class="dayh"><span>${dname(d)}</span><span>${o ? fmt(o) : ''}</span></div><ul>${r.map((x) => txRow(x)).join('')}</ul>`; };
const k = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '')}с` : `${Math.max(1, Math.round(n / 1e3))}м`);
function calendar() {
  const dim = L.daysIn(M), off = (new Date(`${M}-01T12:00`).getDay() + 6) % 7, tot = (d, ty) => S.tx.filter((t) => t.date === d && t.type === ty).reduce((a, t) => a + t.amount, 0);
  if (mon(calDay || '0000-00') !== M) calDay = M === cur() ? today() : L.on(M, 1);
  const rows = S.tx.filter((t) => t.date === calDay).sort(newest);
  return `${monthNav()}<div class="calm">${['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'].map((x) => `<b>${x}</b>`).join('')}${'<i></i>'.repeat(off)}${Array.from({ length: dim }, (_, i) => { const d = L.on(M, i + 1), o = tot(d, 'out'), n = tot(d, 'in'); return `<button data-calday="${d}" class="${d === today() ? 'now' : ''}" aria-pressed="${d === calDay}" aria-label="${i + 1}: зарлага ${fmt(o)}, орлого ${fmt(n)}"><span>${i + 1}</span>${n ? `<em class="good" style="font-style:normal">+${k(n)}</em>` : ''}${o ? `<em style="font-style:normal">${k(o)}</em>` : ''}</button>`; }).join('')}</div>
    <p class="soft" style="font-size:.86rem;margin-top:6px">м = мянга, с = сая</p>${rows.length ? dayBlock(calDay, rows) : `<div class="dayh"><span>${dname(calDay)}</span></div><p class="soft" style="padding:12px 0">Гүйлгээ алга.</p>`}`;
}

// ============================================================ Данс
function vMoney() {
  const w = L.worth(S), ms = [5, 4, 3, 2, 1, 0].map((i) => L.addMonth(cur(), -i)), v = ms.map((m) => L.worth(S, `${m}-31`).net), lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1, df = v[5] - v[0];
  const pts = v.map((n, i) => `${i ? 'L' : 'M'}${i * 20} ${(88 - ((n - lo) / sp) * 74).toFixed(1)}`).join('');
  const grp = (t, kinds, total, note) => { const a = S.accounts.filter((x) => kinds.includes(x.kind)); return a.length ? `<section class="sec"><header><h2>${t}</h2><span class="n">${fmt(total)}</span></header>${note ? `<p class="soft">${note}</p>` : ''}<ul>${a.map((x) => accRow(S, x)).join('')}</ul></section>` : ''; };
  return `${h1('Данс')}<div class="cols"><div><section><p class="cap">Цэвэр хөрөнгө</p><p class="huge">${fmt(w.net)}</p><p class="delta">${df ? `6 сард <span class="${df > 0 ? 'good' : 'bad'}">${df > 0 ? '+' : '−'}${num(df)}₮</span>` : ''}</p>
    ${df ? `<div class="chart" style="height:110px;cursor:default" role="img" aria-label="Цэвэр хөрөнгө 6 сараар"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="ar" d="${pts}L100 100L0 100Z"/><path class="l2" d="${pts}"/></svg></div><div class="axis">${ms.map((m) => `<span>${+m.slice(5)}-р</span>`).join('')}</div>` : ''}
    <p class="soft" style="margin-top:10px;font-size:.94rem">Байгаа бүхнээс өрөө хассан дүн.</p></section>${grp('Дансанд, бэлнээр', ['bank', 'cash'], w.cash)}${grp('Хуримтлал', ['save'], w.save)}</div>
    <div>${grp('Зээл', ['loan'], w.debt)}${grp('Хөрөнгө', ['thing'], w.things, 'Байр, машины таны тавьсан үнэ.')}<button class="go alt" data-acc="new" style="margin-top:30px">${icon('plus')} Данс, зээл нэмэх</button></div></div>`;
}

// ============================================================ Тайлан
function vReport() {
  const r = L.month(S, M, now()), up = r.cur ? r.day : 31, a = L.byCat(S, M, { upTo: up }), pm = L.addMonth(M, -1), b = L.byCat(S, pm, { upTo: up }), rows = Object.entries(a).sort((x, y) => y[1] - x[1]), max = Math.max(1, ...rows.map((x) => x[1]));
  const six = [5, 4, 3, 2, 1, 0].map((i) => { const m = L.addMonth(cur(), -i); return { m, i: L.income(S, m), o: L.spends(S, m).reduce((n, t) => n + t.amount, 0) }; }), sm = Math.max(1, ...six.flatMap((x) => [x.i, x.o])), net = r.got - r.spent;
  return `<header class="top"><h1 style="display:flex;align-items:center"><button class="sq" data-go="home" aria-label="Буцах" style="margin-left:-12px">${icon('left')}</button>Тайлан</h1>${people()}</header>${monthNav()}<div class="cols"><section><p class="cap">Орлогоос зарлагаа хасвал</p><p class="huge ${net < 0 ? 'bad' : ''}">${net > 0 ? '+' : ''}${fmt(net)}</p><p class="soft">${fmt(r.got)} орж, ${fmt(r.spent)} гарсан</p>
    <div class="six">${six.map((x) => `<button data-month="${x.m}" aria-pressed="${x.m === M}" aria-label="${mname(x.m)}: орлого ${fmt(x.i)}, зарлага ${fmt(x.o)}"><div><i style="height:${(x.i / sm) * 100}%"></i><i style="height:${(x.o / sm) * 100}%"></i></div>${+x.m.slice(5)}-р</button>`).join('')}</div><div class="key" style="margin-top:12px"><span style="--c:var(--act)">Орлого</span><span style="--c:var(--fix)">Зарлага</span></div></section>
    <section class="sec"><header><h2>Юунд зарцуулав</h2><span class="n">${fmt(r.spent)}</span></header>${rows.map(([id, v]) => { const c = cat(id), d = v - (b[id] || 0); return `<div class="lim" style="cursor:default">${ic(c)}<span><span class="two"><b>${c.name}</b><span><b>${fmt(v)}</b></span></span><div class="bar thin" style="--c:hsl(${c.hue} 45% 46%)"><i style="width:${(v / max) * 100}%"></i></div>${b[id] && Math.abs(d) >= 1000 ? `<small class="soft">${mname(pm)}ынхаас ${short(Math.abs(d))} ${d > 0 ? 'их' : 'бага'}</small>` : ''}</span></div>`; }).join('') || '<p class="none">Зарлага алга.</p>'}</section></div>`;
}

// ============================================================ Бид
function vUs() {
  const row = (attr, k_, t, val = '') => `<li><button class="row" ${attr}>${icon(k_)}<b>${t}</b><span class="val">${val}${icon('right')}</span></button></li>`;
  return `<header class="top"><h1>Бид</h1><button class="sq" data-go="home" aria-label="Хаах">${icon('x')}</button></header><div class="narrow set">
    <ul>${S.members.map((m) => `<li><button class="row" data-name="${m.id}" style="grid-template-columns:34px minmax(0,1fr) auto">${av(m)}<b>${esc(m.name)}</b><span class="val">${icon('edit')}</span></button></li>`).join('')}${row('data-invite', 'user', solo() ? 'Хань, гэр бүлээ урих' : 'Гэр бүлийн хүн урих')}</ul>
    <section class="sec"><h2>Харагдах байдал</h2><div class="look"><div><p>Өнгө</p>${pickRow('mode', S.look.mode, [['auto', 'Утсаараа'], ['light', 'Гэрэл'], ['dark', 'Харанхуй'], ['warm', 'Нүдэнд ээлтэй']])}</div><div><p>Нүүрний дэвсгэр</p>${pickRow('sky', S.look.sky, [['season', 'Улирлаар'], ['snow', 'Цас'], ['rain', 'Бороо'], ['sun', 'Нар'], ['leaf', 'Навч'], ['none', 'Үгүй']])}</div><div><p>Үсэг</p>${pickRow('size', S.look.size, [[0, 'Энгийн'], [1, 'Том'], [2, 'Маш том']])}</div></div></section>
    <section class="sec"><h2>Эрх, мэдээлэл</h2><ul>${row('data-plan', 'star', 'Багц', solo() ? 'Үнэгүй' : 'Өрх')}${row('data-csv', 'export', 'Бүх гүйлгээг хуулах', 'CSV')}${row('data-safety', 'lock', 'Мэдээлэл хаана байдаг вэ')}</ul></section>
    <section class="sec"><h2>Demo</h2><ul>${row('data-go="start"', 'edit', 'Өөрийн тоогоор эхлэх')}${row('data-reset', 'undo', 'Жишээ айлыг сэргээх')}${row('data-go=""', 'home', 'Танилцуулга хуудас')}</ul></section></div>`;
}

// ============================================================ Цонх
const dlg = $('#dlg');
function sheet(html) { dlg.innerHTML = `<div class="sheet">${html}</div>`; if (!dlg.open) dlg.showModal(); dlg.firstChild.scrollTop = 0; }
const head = (t, back) => `<header>${back ? `<button class="sq" ${back} aria-label="Буцах" style="margin-left:-12px">${icon('left')}</button>` : ''}<h2 style="font-size:1.25rem;flex:1">${t}</h2><button class="sq" data-x aria-label="Хаах">${icon('x')}</button></header>`;
const close = () => dlg.open && dlg.close();
dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
dlg.addEventListener('close', () => { A = null; onSave = null; });
let toastT = 0;
function toast(msg, acts = []) {
  $('.toast')?.remove(); clearTimeout(toastT);
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>${acts.map(([n], i) => `<button data-t="${i}">${n}</button>`).join('')}`;
  el.onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { el.remove(); acts[b.dataset.t][1](); } };
  document.body.append(el); toastT = setTimeout(() => el.remove(), acts.length ? 5000 : 2500);
}
async function copy(text, msg) { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('Хуулж чадсангүй'); } }

/** Нэг ерөнхий маягт: [түлхүүр, нэр, төрөл, утга, сонголтууд|жишээ] */
let onSave = null;
const opts = (list, v) => list.map(([id, n]) => `<option value="${esc(id)}" ${String(id) === String(v) ? 'selected' : ''}>${esc(n)}</option>`).join('');
function form(title, fields, fn, { note = '', del = '', after = '', btn = 'Хадгалах' } = {}) {
  sheet(`${head(title)}${note ? `<p class="soft">${note}</p>` : ''}<form id="gen" style="display:grid;gap:14px">${fields.map(([id, label, type, v, x]) => (type === 'select' ? `<label class="f">${label}<select name="${id}">${opts(x, v)}</select></label>`
    : type === 'money' ? `<label class="f">${label}<input name="${id}" data-money inputmode="numeric" autocomplete="off" value="${v || v === 0 ? num(v) : ''}" placeholder="${x || '0'}"></label>`
      : `<label class="f">${label}<input name="${id}" ${type === 'num' ? 'inputmode="decimal"' : type === 'date' ? `type="date" max="${today()}"` : 'maxlength="60"'} autocomplete="off" value="${esc(v ?? '')}" placeholder="${x || ''}"></label>`)).join('')}<button class="go">${btn}</button></form>${after}${del ? `<button class="link bad" ${del} style="justify-self:center">Устгах</button>` : ''}`);
  onSave = fn;
}
const cats = (list) => list.map((c) => [c.id, c.name]), accs = () => payable().map((a) => [a.id, a.name]);
const clampDay = (v) => Math.max(1, Math.min(31, digits(v) || 1));

// ---------- Нэмэх ----------
let A = null;
function openAdd(type = 'out', pre = {}) { A = { type, amt: 0, cat: '', date: today(), acc: lastAcc(type), to: S.accounts.find((a) => a.kind === 'save')?.id || payable()[1]?.id || '', note: '', ...pre }; paintAdd(); }
const lastAcc = (type) => { const t = [...S.tx].reverse().find((x) => x.type === type && x.who === 'a' && !x.fixed && payable().some((a) => a.id === x.acc)); return t?.acc || payable()[0]?.id || ''; };
function often() { const seen = {}; for (const t of S.tx) if (L.isFlex(t) && t.note) seen[t.note] = { n: (seen[t.note]?.n || 0) + 1, t }; return Object.values(seen).filter((x) => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 6).map((x) => x.t); }
const dayOpts = (v) => { const a = Array.from({ length: 21 }, (_, i) => { const d = now(); d.setDate(d.getDate() - i); const s = L.iso(d); return [s, i < 2 ? dname(s) : `${wday(s)} ${d.getMonth() + 1}/${d.getDate()}`]; }); return opts(a.some((x) => x[0] === v) ? a : [[v, v], ...a], v); };
function paintAdd() {
  const ty = A.type, fav = ty === 'out' ? often() : [], money = [...payable(), ...S.accounts.filter((a) => a.kind === 'save')].map((a) => [a.id, a.name]);
  sheet(`<header><div class="seg" role="group" aria-label="Төрөл">${[['out', 'Зарлага'], ['in', 'Орлого'], ['move', 'Шилжүүлэг']].map(([v, n]) => `<button data-type="${v}" aria-pressed="${ty === v}">${n}</button>`).join('')}</div><button class="sq" data-x aria-label="Хаах">${icon('x')}</button></header>
    <div class="amt" id="amt" aria-live="polite"></div>
    ${fav.length || ty !== 'move' ? `<div class="scroll"><div class="pick"><button data-paste>${icon('paste')}</button>${fav.map((t) => `<button data-fav="${t.id}">${esc(t.note)} ${num(t.amount)}</button>`).join('')}</div></div>` : ''}
    ${ty === 'move' ? `<div class="half"><label class="f">Хаанаас<select id="a-acc">${opts(money, A.acc)}</select></label><label class="f">Хаашаа<select id="a-to">${opts(money, A.to)}</select></label></div>`
      : `<p class="tip" id="tip"></p><div class="cats" role="group" aria-label="Ангилал">${(ty === 'out' ? L.OUT : L.IN).map((c) => `<button data-cat="${c.id}" aria-pressed="false">${icon(c.icon)}${c.name}</button>`).join('')}</div>
    <div class="meta"><select id="a-date" aria-label="Огноо">${dayOpts(A.date)}</select><select id="a-acc" aria-label="Данс">${opts(accs(), A.acc)}</select><input id="a-note" placeholder="Тайлбар" maxlength="60" value="${esc(A.note)}" aria-label="Тайлбар" autocomplete="off"></div>`}
    <div class="keys" aria-label="Тоо">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'].map((x) => `<button data-key="${x}" ${x === 'back' ? 'aria-label="Арилгах"' : ''}>${x === 'back' ? icon('back') : x}</button>`).join('')}</div>${ty === 'move' ? '<button class="go" data-domove>Шилжүүлэг хадгалах</button>' : ''}`);
  const p = $('[data-paste]', dlg); if (p) p.append('Банкны мэдэгдлээс'), p.style.cssText = 'display:flex;align-items:center;gap:8px'; paintAmt();
}
function keep() { if ($('#a-note')) A.note = $('#a-note').value.trim(); if ($('#a-date')) A.date = $('#a-date').value; if ($('#a-acc')) A.acc = $('#a-acc').value; if ($('#a-to')) A.to = $('#a-to').value; }
function paintAmt() {
  const el = $('#amt'); if (!el) return; el.textContent = fmt(A.amt); el.classList.toggle('zero', !A.amt); el.style.fontSize = A.amt > 9_999_999 ? '2.5rem' : ''; dlg.firstChild.classList.toggle('ready', A.amt > 0);
  if ($('#tip')) $('#tip').textContent = A.amt ? 'Ангилал дээр дарахад хадгална' : A.cat ? 'Одоо дүнгээ бичээрэй' : 'Дүнгээ бичээрэй';
  dlg.querySelectorAll('[data-cat]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === A.cat));
}
function key(x) { const s = String(A.amt || ''), n = Number(x === 'back' ? s.slice(0, -1) : s + x); if (n <= 999_999_999) A.amt = n; paintAmt(); }
const nudge = () => { const el = $('#amt'); el.classList.remove('nudge'); void el.offsetWidth; el.classList.add('nudge'); };
function addTx(t) {
  const row = { id: uid(), who: 'a', note: '', ...t }; close();
  const left = L.isFlex(row) && mon(row.date) === cur() ? L.month(S, cur(), now()).left - row.amount : null;
  undoable(left === null ? `${row.note || cat(row.cat).name} ${fmt(row.amount)}` : `${row.note || cat(row.cat).name} ${num(row.amount)}. ${left < 0 ? `Төсвөөс ${short(-left)} хэтэрлээ` : `${short(left)} үлдлээ`}`, () => S.tx.push(row), [['Засах', () => openEdit(row.id)]]);
}
function chooseCat(id) { A.cat = id; if (!A.amt) { paintAmt(); return nudge(); } keep(); addTx({ type: A.type, amount: A.amt, cat: id, note: A.note, date: A.date, acc: A.acc }); }
function doMove() { keep(); if (!A.amt) return nudge(); if (A.acc === A.to) return toast('Хоёр өөр данс сонгоорой'); addTx({ type: 'move', cat: 'move', amount: A.amt, acc: A.acc, to: A.to, date: today() }); }
function openPaste() {
  const keepA = { ...A };
  sheet(`${head('Банкны мэдэгдлээс', 'data-backadd')}<p class="soft">Мэдэгдэл эсвэл SMS-ээ хуулаад энд тавь. Дүн, төрлийг нь өөрөө олно.</p><label class="f">Мэдэгдэл<textarea id="p-text" placeholder="Зарлага 42,500.00 MNT. Утга: NOMIN. Үлдэгдэл: 1,284,300.00"></textarea></label><p id="p-out" class="n" style="min-height:1.6em;white-space:normal"></p><button class="go" data-usepaste disabled>Үргэлжлүүлэх</button><p class="soft" style="font-size:.92rem">Туршилтын боломж. Бичвэр энэ утаснаас гарахгүй.</p>`); A = keepA;
}
function readPaste() { const r = L.parseBank($('#p-text').value); $('#p-out').textContent = r ? `${r.type === 'in' ? 'Орлого' : 'Зарлага'} ${fmt(r.amount)}${r.note ? `, ${r.note}` : ''}` : $('#p-text').value.trim() ? 'Дүн олдсонгүй' : ''; $('[data-usepaste]').disabled = !r; return r; }

// ---------- Гүйлгээ засах ----------
function openEdit(id) {
  const t = S.tx.find((x) => x.id === id); if (!t) return; const mv = t.type === 'move', money = [...payable(), ...S.accounts.filter((a) => a.kind === 'save')].map((a) => [a.id, a.name]);
  const talk = solo() ? '' : `<div class="talk">${(t.talk || []).map((c) => `<p>${av(who(c.who), 's')}<span>${esc(c.text)}</span></p>`).join('')}<form class="say2" id="talk" data-id="${id}"><input id="talk-in" maxlength="200" placeholder="${esc(S.members[1].name)}-д бичих" aria-label="Сэтгэгдэл" autocomplete="off"><button class="go" style="width:auto;min-height:48px">Илгээх</button></form></div>`;
  form({ out: 'Зарлага', in: 'Орлого', move: 'Шилжүүлэг' }[t.type], [['amount', 'Дүн', 'money', t.amount], ...(mv ? [] : [['note', 'Тайлбар', 'text', t.note, cat(t.cat).name], ['cat', 'Ангилал', 'select', t.cat, cats(t.type === 'out' ? L.OUT : L.IN)]]), ['acc', mv ? 'Хаанаас' : 'Данс', 'select', t.acc, mv ? money : accs()], ...(mv ? [['to', 'Хаашаа', 'select', t.to, money]] : []), ['date', 'Огноо', 'date', t.date], ...(solo() ? [] : [['who', 'Хэн', 'select', t.who, S.members.map((m) => [m.id, m.name])]])],
    (v) => { const amount = digits(v.amount); if (!amount) return 'Дүнгээ бичээрэй'; undoable('Хадгаллаа', () => Object.assign(S.tx.find((x) => x.id === id), { ...v, amount, date: v.date || t.date })); }, { after: talk, del: `data-del="${id}"` });
}

// ---------- Төсвийн цонхнууд ----------
function openLimit(id) {
  const c = cat(id), rows = L.flexSpends(S, M).filter((t) => t.cat === id).sort(newest), av3 = L.average(S, cur(), id);
  form(c.name, [['v', 'Сарын хязгаар', 'money', S.plan.limits[id]]], (v) => { const n = digits(v.v); undoable('Хязгаар хадгаллаа', () => { if (n) S.plan.limits[id] = n; else delete S.plan.limits[id]; }); },
    { note: av3 ? `Сүүлийн 3 сард дунджаар ${fmt(av3)} зарцуулсан.` : '', after: rows.length ? `<ul>${rows.map((t) => txRow(t, true)).join('')}</ul>` : '' });
}
const loans = () => [['', 'Зээл биш'], ...S.accounts.filter((a) => a.kind === 'loan').map((a) => [a.id, a.name])];
function openFix(id) {
  const n = id === 'new', f = n ? { name: '', amount: 0, day: '', cat: 'home', acc: payable()[0]?.id, loan: '' } : S.plan.fixed.find((x) => x.id === id), tx = !n && S.tx.find((t) => t.fixed === id && mon(t.date) === M);
  form(n ? 'Тогтмол төлбөр' : esc(f.name), [['name', 'Нэр', 'text', f.name, 'Түрээс'], ['amount', 'Сард', 'money', f.amount], ['day', 'Сарын хэдэнд', 'num', f.day, '5'], ['cat', 'Ангилал', 'select', f.cat, cats(L.OUT)], ['acc', 'Аль данснаас', 'select', f.acc, accs()], ...(loans().length > 1 ? [['loan', 'Аль зээл', 'select', f.loan || '', loans()]] : [])],
    (v) => { const x = { ...v, name: v.name.trim(), amount: digits(v.amount), day: clampDay(v.day) }; if (!x.name || !x.amount) return 'Нэр, дүнгээ бичээрэй'; if (!x.loan) delete x.loan; undoable('Хадгаллаа', () => { if (n) S.plan.fixed.push({ id: uid(), ...x }); else { const o = S.plan.fixed.find((y) => y.id === id); if (!x.loan) delete o.loan; Object.assign(o, x); } }); },
    { del: n ? '' : `data-delfix="${id}"`, after: !n && !tx && M === cur() ? `<button class="go alt" data-pay="${id}:${M}">Энэ сарынхыг төлсөн</button>` : '' });
}
function openYear(id) {
  const n = id === 'new', y = n ? { name: '', amount: 0, month: 2, cat: 'gift' } : S.plan.yearly.find((x) => x.id === id);
  form(n ? 'Хааяа гардаг зардал' : esc(y.name), [['name', 'Нэр', 'text', y.name, 'Цагаан сар'], ['amount', 'Нийт хэдэн төгрөг', 'money', y.amount], ['month', 'Хэдэн сард', 'select', y.month, Array.from({ length: 12 }, (_, i) => [i + 1, `${i + 1}-р сар`])], ['cat', 'Ангилал', 'select', y.cat, cats(L.OUT)]],
    (v) => { const x = { ...v, name: v.name.trim(), amount: digits(v.amount), month: +v.month }; if (!x.name || !x.amount) return 'Нэр, дүнгээ бичээрэй'; undoable(`Сард ${fmt(x.amount / 12)} тавина`, () => { if (n) S.plan.yearly.push({ id: uid(), ...x }); else Object.assign(S.plan.yearly.find((z) => z.id === id), x); }); },
    { note: '12-т хувааж, сар бүрийн уян зардлаас урьдчилж хасна.', del: n ? '' : `data-delyear="${id}"`, after: n ? '' : `<button class="go alt" data-payyear="${id}">Одоо төлсөн</button>` });
}
const openIncome = () => form('Сарын орлого', [['v', 'Өрхөд сард нийт орж ирдэг', 'money', S.plan.income]], (v) => { const n = digits(v.v); if (!n) return 'Дүнгээ бичээрэй'; undoable('Төсвөө дахин бодлоо', () => { S.plan.income = n; }); }, { note: 'Гарт авдаг дүнгээр. Тогтмол биш бол багаар нь авбал найдвартай.' });

// ---------- Данс ----------
const KINDS = [['bank', 'Банкны данс'], ['cash', 'Бэлэн мөнгө'], ['save', 'Хуримтлал, зорилго'], ['loan', 'Зээл'], ['thing', 'Байр, машин']];
function openAcc(id, kind) {
  if (id === 'new' && !kind) return sheet(`${head('Юу нэмэх вэ?')}<ul>${KINDS.map(([v, n]) => `<li><button class="row" data-newacc="${v}">${icNo({ bank: 'bank', cash: 'cash', save: 'save', loan: 'bank', thing: 'building' }[v])}<b>${n}</b>${icon('right')}</button></li>`).join('')}</ul>`);
  const n = id === 'new', a = n ? { kind, name: '' } : accOf(id), b = n ? 0 : L.balance(S, a), K = a.kind, rows = n ? [] : S.tx.filter((t) => t.acc === id || t.to === id || t.loan === id).sort(newest).slice(0, 8);
  const eta = K === 'save' && a.target ? until(L.monthsTo(a.target - b, a.monthly)) : '';
  form(n ? KINDS.find((x) => x[0] === K)[1] : esc(a.name), [['name', 'Нэр', 'text', a.name, { bank: 'Хаан банк', cash: 'Хэтэвч', save: 'Хөвсгөл явах', loan: 'Машины лизинг', thing: 'Байр' }[K]], ['bal', { loan: 'Үлдсэн өр', thing: 'Үнэ' }[K] || 'Одоо хэд байна', 'money', n ? '' : Math.max(0, b)],
    ...(K === 'save' ? [['target', 'Зорьсон дүн', 'money', a.target], ['monthly', 'Сар бүр нэмэх', 'money', a.monthly]] : K === 'loan' ? [['rate', 'Жилийн хүү, %', 'num', a.rate, '18'], ['pay', 'Сарын төлбөр', 'money', a.pay], ...(n ? [['day', 'Сарын хэдэнд төлдөг', 'num', '', '10']] : [])] : [])],
  (v) => {
    const name = v.name.trim(), bal = digits(v.bal); if (!name) return 'Нэрээ бичээрэй';
    const x = { name, ...(K === 'save' ? { target: digits(v.target), monthly: digits(v.monthly) } : K === 'loan' ? { rate: Math.max(0, Math.min(400, parseFloat(String(v.rate).replace(',', '.')) || 0)), pay: digits(v.pay) } : {}) };
    undoable('Хадгаллаа', () => {
      if (n) { const nid = uid(); S.accounts.push({ id: nid, kind: K, open: bal, ...x }); if (K === 'loan' && x.pay) S.plan.fixed.push({ id: uid(), name, amount: x.pay, day: clampDay(v.day), cat: 'loan', loan: nid, acc: payable()[0]?.id }); return; }
      const o = accOf(id); Object.assign(o, x); if (bal !== Math.max(0, Math.round(b))) { if (K === 'loan') { for (const t of S.tx) if (t.loan === id) delete t.loan; o.open = bal; } else o.open += bal - b; }
      if (K === 'loan') for (const f of S.plan.fixed) if (f.loan === id && x.pay) f.amount = x.pay;
    });
  }, { note: K === 'loan' && !n ? `${fmt(b)} үлдсэн. ${until(L.loanMonths(b, a.rate, a.pay)) ? `Энэ хурдаараа ${until(L.loanMonths(b, a.rate, a.pay))} дуусна.` : ''}` : eta ? `${Math.floor((b / a.target) * 100)}%. Энэ хурдаараа ${eta} хүрнэ.` : K === 'loan' ? 'Сарын төлбөр нь тогтмол зардалд автоматаар орно.' : '',
    after: rows.length ? `<ul>${rows.map((t) => txRow(t, true)).join('')}</ul>` : '', del: n || (payable().length < 2 && payable()[0]?.id === id) ? '' : `data-delacc="${id}"` });
}

// ---------- Бусад ----------
const li = (t) => `<li>${icon('check')}<span>${t}</span></li>`;
const plans = () => `<div class="price"><div><h3>Үнэгүй</h3><strong>0₮</strong><ul>${['Нэг хүн, хязгааргүй гүйлгээ', 'Төсөв, тогтмол төлбөр, зээл', '2 данс, 1 зорилго'].map(li).join('')}</ul></div><div><h3>Өрх</h3><strong>9,900₮ <small style="font-size:1rem;font-weight:400;letter-spacing:0">сард, өрхөөр</small></strong><ul>${['Гэр бүлээрээ нэг төсөв', 'Хязгааргүй данс, зээл, зорилго', 'Бүх сарын тайлан, хуулга', 'Төлбөр ойртоход хоёуланд нь сануулна'].map(li).join('')}</ul></div></div>`;
const CSV = () => ['огноо,төрөл,дүн,ангилал,тайлбар,данс,хэн', ...S.tx.map((t) => [t.date, { in: 'орлого', out: 'зарлага', move: 'шилжүүлэг' }[t.type], t.amount, cat(t.cat).name, t.note, accOf(t.acc)?.name, who(t.who).name].map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))].join('\n');

// ============================================================ Эхлэх: бүртгэлгүй 3 асуулт
const START = [['rent', 'Түрээс, байрны зээл', 'home'], ['loan', 'Бусад зээл, лизинг', 'loan'], ['hoa', 'СӨХ, дулаан, цахилгаан', 'home'], ['kid', 'Цэцэрлэг, сургууль', 'kids'], ['net', 'Утас, интернэт', 'phone']];
let F = null;
function start() {
  F ||= { step: 0, mode: '', income: 0, fix: {} };
  const s = F.step === 3 ? first() : null, r = s && L.month(s, cur(), now());
  $('#root').innerHTML = `<div class="start"><header class="top"><button class="sq" data-startback aria-label="Буцах" style="margin-left:-10px">${icon('left')}</button><div class="dots" aria-label="${F.step + 1}-р алхам, нийт 4">${[0, 1, 2, 3].map((i) => `<i class="${i === F.step ? 'on' : ''}"></i>`).join('')}</div><span style="width:44px"></span></header><main>${[
    () => `<h1>Хэн ашиглах вэ?</h1><div class="who">${[['solo', 'Ганцаараа', 'Зөвхөн миний мөнгө'], ['pair', 'Гэр бүлээрээ', 'Нэг төсөв, хүн бүр утаснаасаа']].map(([v, a, b]) => `<button data-mode0="${v}"><span><b>${a}</b><small>${b}</small></span>${icon('right')}</button>`).join('')}</div>`,
    () => `<h1>Сард нийт хэдэн төгрөг орж ирдэг вэ?</h1><form id="inc" style="display:grid;gap:18px"><label class="inbig"><input id="f-amt" data-money inputmode="numeric" autocomplete="off" value="${F.income ? num(F.income) : ''}" placeholder="0" aria-label="Сарын орлого"><span>₮</span></label>${pickRow('quick', '', [[1_500_000, '1.5 сая'], [2_500_000, '2.5 сая'], [3_500_000, '3.5 сая'], [5_000_000, '5 сая']])}<p class="soft">${F.mode === 'solo' ? 'Гарт авдаг дүнгээр.' : 'Гэр бүлийнхээ гарт авдаг бүх орлогыг нийлүүлээд.'} Ойролцоогоор болно.</p><button class="go">Үргэлжлүүлэх</button></form>`,
    () => `<h1>Сар бүр заавал юу төлдөг вэ?</h1><form id="fixes" style="display:grid;gap:18px"><div>${START.map(([id, n, c]) => `<label class="fx"><span>${ic(cat(c))}${n}</span><input name="${id}" data-money inputmode="numeric" autocomplete="off" placeholder="0" value="${F.fix[id] ? num(F.fix[id]) : ''}"></label>`).join('')}</div><button class="go">Төсвөө харах</button></form>`,
    () => (r.over ? `<h1>Тогтмол төлбөр орлогоос их байна</h1><p style="font-size:1.1rem">Сард ${fmt(F.income)} орж, ${fmt(r.fixed)} нь заавал төлөх төлбөрт явна. Тоогоо шалгаарай.</p><button class="go" data-startback>Буцаж засах</button>`
      : `<div><p class="cap">Сард чөлөөтэй зарцуулах мөнгө</p><h1 style="font-size:clamp(2.6rem,12vw,3.4rem);white-space:nowrap">${fmt(r.full)}</h1></div>${mix(r)}<p style="font-size:1.1rem">Энэ сар дуустал ${r.daysLeft} өдөр үлдсэн. Өдөрт <b class="n">${fmt(r.perDay)}</b> орчим.</p><p class="soft">Цагаан сар, хуримтлалаа дараа нь “Төсөв” дотор нэмнэ.</p><button class="go" data-finish>Эхлэх</button>`),
  ][F.step]()}</main></div>`;
}
function first() {
  const s = L.blank(); s.look = S.look; s.touched = true; s.start = today(); s.plan.income = F.income; if (F.mode !== 'solo') s.members.push({ id: 'b', name: 'Хань' });
  s.plan.fixed = START.filter(([id]) => F.fix[id]).map(([id, name, c], i) => ({ id: `f${i}`, name, amount: F.fix[id], day: 5 + i * 5, cat: c, acc: 'main' })); return s;
}

// ============================================================ Танилцуулга
let landed = false;
function landing() {
  if (!landed) { landed = true; document.querySelectorAll('[data-i]').forEach((e) => { e.outerHTML = icon(e.dataset.i); }); document.querySelectorAll('[data-mark]').forEach((e) => { e.outerHTML = MARK; }); $('#plans').innerHTML = plans(); for (const e of ['#c-in', '#c-fix']) $(e).addEventListener('input', calc); calc(); }
  const s = sample(now()), old = S; S = s; $('#phone').innerHTML = `<div class="app">${vHome(s)}</div>`; S = old;
}
function calc() {
  const i = +$('#c-in').value, x = +$('#c-fix').value, y = 125_000, v = Math.round((i * 0.1) / 1000) * 1000, left = i - x - y - v; $('#c-in-v').textContent = fmt(i); $('#c-fix-v').textContent = fmt(x); $('#c-out').textContent = fmt(left);
  $('#c-mix').innerHTML = mix({ fixed: x, yearly: y, save: v, full: left }); $('#c-day').textContent = left > 0 ? `Өдөрт ${fmt(Math.floor(left / 3000) * 100)} орчим. Цагаан сард сард 125,000₮, хуримтлалд орлогын 10%-ийг аль хэдийн хассан.` : 'Тогтмол төлбөр хэт их байна. Энд л асуудал нь харагдана.';
}

// ============================================================ Үйлдэл
const ON = {
  go: (v) => { close(); go(v); }, x: close, add: (v) => openAdd(v || 'out'), type: (v) => { keep(); A.type = v; A.cat = ''; A.acc = lastAcc(v); paintAdd(); }, key, cat: chooseCat, domove: doMove, edit: openEdit,
  fav: (id) => { keep(); const t = S.tx.find((x) => x.id === id); addTx({ type: 'out', amount: t.amount, cat: t.cat, note: t.note, date: A.date, acc: A.acc }); },
  paste: () => { keep(); openPaste(); }, backadd: () => paintAdd(), usepaste: () => { const r = readPaste(); if (r) openAdd(r.type, { amt: r.amount, note: r.note.slice(0, 60), cat: r.cat }); },
  pay: (v) => { const [id, m] = v.split(':'), f = S.plan.fixed.find((x) => x.id === id), date = L.on(m, f.day) < today() && m < cur() ? L.on(m, f.day) : m > cur() ? L.on(m, 1) : today(); close(); undoable(`${f.name} төлсөн`, () => S.tx.push({ id: uid(), type: 'out', who: 'a', cat: f.cat, note: f.name, amount: f.amount, acc: f.acc || payable()[0]?.id, date, fixed: f.id, ...(f.loan ? { loan: f.loan } : {}) })); },
  payyear: (id) => { const y = S.plan.yearly.find((x) => x.id === id); close(); undoable(`${y.name} төлсөн`, () => S.tx.push({ id: uid(), type: 'out', who: 'a', cat: y.cat, note: y.name, amount: y.amount, acc: payable()[0]?.id, date: today(), yearly: id })); },
  put: (id) => { const a = L.saving(S, cur()).find((x) => x.id === id); undoable(`${a.name} +${num(a.need)}`, () => S.tx.push({ id: uid(), type: 'move', cat: 'move', who: 'a', note: '', amount: a.need, acc: payable()[0]?.id, to: id, date: today() })); },
  limit: openLimit, fix: openFix, year: openYear, income: openIncome, goal: () => openAcc('new', 'save'), acc: (id) => openAcc(id), newacc: (v) => openAcc('new', v),
  del: (id) => { close(); undoable('Устгалаа', () => { S.tx = S.tx.filter((x) => x.id !== id); }); }, delfix: (id) => { close(); undoable('Хаслаа', () => { S.plan.fixed = S.plan.fixed.filter((x) => x.id !== id); }); }, delyear: (id) => { close(); undoable('Хаслаа', () => { S.plan.yearly = S.plan.yearly.filter((x) => x.id !== id); }); },
  delacc: (id) => { close(); undoable('Данс хаслаа', () => { S.accounts = S.accounts.filter((a) => a.id !== id); S.plan.fixed = S.plan.fixed.filter((f) => f.loan !== id); for (const f of S.plan.fixed) if (f.acc === id) f.acc = payable()[0]?.id; }); },
  mon: (v) => { const m = L.addMonth(M, +v); if (m <= cur()) { M = m; render(); } }, month: (v) => { M = v; render(); }, filter: (v) => { filter = v; render(); }, cal: () => { cal = !cal; query = ''; render(); }, calday: (v) => { calDay = v; $('#rows').innerHTML = calendar(); },
  mode: (v) => change(() => { S.look.mode = v; }), sky: (v) => change(() => { S.look.sky = v; }), size: (v) => change(() => { S.look.size = +v; }),
  name: (id) => form('Нэр', [['name', 'Апп дээр харагдах нэр', 'text', who(id).name]], (v) => { const n = v.name.trim(); if (!n) return 'Нэрээ бичээрэй'; change(() => { who(id).name = n; }); }),
  invite: () => sheet(`${head('Гэр бүлээ урих')}<p>Линкээ явуулна. Тэр хүн дараад нэрээ бичихэд нэг төсөвтэй болно.</p><p class="code" style="font-size:1.1rem;letter-spacing:0">sanhuu.app/u/K7M4</p><button class="go" data-copy="Манай өрхийн төсөвт нэгдээрэй: sanhuu.app/u/K7M4">${icon('copy')} Урилга хуулах</button>${solo() ? '<button class="go alt" data-join>Demo-д нэмж үзэх</button>' : ''}<p class="soft" style="font-size:.92rem">Demo тул энэ линк ажиллахгүй, яаж харагдахыг л үзүүлж байна.</p>`),
  join: () => { close(); change(() => S.members.push({ id: 'b', name: 'Хань' })); toast('Нэгдлээ. Одоо нэг төсөвтэй.'); }, plan: () => sheet(`${head('Багц')}${plans()}<p class="soft" style="font-size:.92rem">Үнэ бол санал, эцсийнх биш.</p>`),
  safety: () => sheet(`${head('Мэдээлэл хаана байдаг вэ')}<p>Энэ demo-д бичсэн бүхэн зөвхөн <b>энэ хөтөчид</b> үлдэнэ.</p><p>Жинхэнэ апп-д өрхийн мэдээллийг зөвхөн тухайн өрхийн хүмүүс харна. Банкны нууц үг, картын дугаар асуухгүй, мөнгө шилжүүлэх эрхгүй.</p><button class="go" data-x>Ойлголоо</button>`),
  copy: (v) => copy(v, 'Хууллаа'), csv: () => copy(CSV(), 'CSV-ээр хууллаа'), reset: () => { S = fresh(S.look); save(); go('home'); toast('Жишээ айл сэргэлээ'); },
  mode0: (v) => { F.mode = v; F.step = 1; start(); }, quick: (v) => { F.income = +v; F.step = 2; start(); }, finish: () => { S = first(); F = null; save(); go('home'); },
  startback: () => { if (F?.step) { F.step--; start(); } else { F = null; go(''); } },
};
document.addEventListener('click', (e) => { const b = e.target.closest('button, a'); if (!b || b.closest('[inert]')) return; for (const x in b.dataset) if (ON[x]) { ON[x](b.dataset[x], b); return; } });
document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f));
  if (f.id === 'gen' && onSave) { const fn = onSave, err = fn(v); if (err) toast(err); else close(); }
  if (f.id === 'talk') { const text = $('#talk-in').value.trim(); if (text) { change(() => { (S.tx.find((x) => x.id === f.dataset.id).talk ||= []).push({ who: 'a', text }); }); openEdit(f.dataset.id); } }
  if (f.id === 'inc') { F.income = digits($('#f-amt').value); if (F.income >= 50_000) { F.step = 2; start(); } else $('#f-amt').focus(); }
  if (f.id === 'fixes') { for (const x in v) F.fix[x] = digits(v[x]); F.step = 3; start(); }
});
document.addEventListener('input', (e) => {
  const t = e.target; if ('money' in t.dataset) { const v = digits(t.value); t.value = v || t.value.trim() === '0' ? num(v) : ''; }
  if (t.id === 'q') { query = t.value; $('#rows').innerHTML = listRows(); } if (t.id === 'p-text') readPaste();
});
document.addEventListener('keydown', (e) => { if (!A || e.ctrlKey || e.metaKey || !$('.keys') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (/^\d$/.test(e.key)) { e.preventDefault(); key(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); key('back'); } });
addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { S = load(); render(); } });
render();
