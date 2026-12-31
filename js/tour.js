// Анхны заавар: дэлгэцийн нэг хэсгийг тодруулж, юунд хэрэглэхийг богино хэлнэ.
// Хүссэн үедээ алгасна, дараа нь Бусад → Заавар үзэх.

const SEEN = 'sanhuu-tour';
export function tourSeen(storage = globalThis.localStorage) {
  try { return storage.getItem(SEEN) === '1'; } catch { return true; } // тэмдэглэж чадахгүй бол нээх бүрд гаргахгүй
}
export function markTourSeen(storage = globalThis.localStorage) {
  try { storage.setItem(SEEN, '1'); } catch { /* хувийн горим */ }
}

/** trim: тодруулах хэсгийн доод хоосон зайг хасна. Харагдахгүй байгаа хэсгийн алхам өөрөө алгасагдана (жишээ нь гүйлгээгүй өрхөд үлдэгдэл). */
export const STEPS = [
  { view: 'home', on: ['#overview'], trim: 44, title: 'Өрхөд үлдсэн мөнгө', text: 'Энэ сард хэд үлдсэн, өдөрт хэдийг зарцуулж болохыг эндээс харна.' },
  { view: 'home', on: ['#quick .kind', '#quick .amount-wrap'], title: 'Орлого, зарлагаа нэмэх', text: 'Зарлага эсвэл Орлогыг сонгоод дүнгээ бичнэ. Дараа нь төрлөө сонгоод хадгална.' },
  { view: 'home', on: ['#home-empty', '#tasks'], title: 'Орлого өөрөө хуваагдана', text: 'Орлого нэмэхэд апп аль дансанд хэдийг шилжүүлэхийг бодож өгнө.' },
  { view: 'more', on: ['[data-tour="rules"]'], title: 'Хуваарилалтаа тохируулах', text: 'Сарын зорилтоо тавьж, данс нэмж, хувийг нь өөрчилж болно.' },
  { view: 'more', on: ['#invite'], title: 'Гэр бүлээ урих', text: 'Линк илгээхэд нэг өрхөд нэгдэж, хамтдаа хөтөлнө. Нэмэлт төлбөргүй.' },
  { view: 'more', on: ['[data-tour="look"]', '[data-tour="music"]'], title: 'Өөртөө тааруулах', text: 'Өнгө, арын дэвсгэр, хөгжмөө сонгоно. Зааврыг дахин үзэх бол энэ хуудасны доод талын «Заавар үзэх»-ийг дарна.' },
];

const PAD = 8;
const GAP = 14;

/**
 * Тайлбарын байрлал: тодруулсан хэсгийн доор, багтахгүй бол дээр, аль нь ч болохгүй бол доод ирмэгт.
 * @param {{top:number,bottom:number}} spot
 * @param {number} height тайлбарын өндөр
 * @param {number} screen дэлгэцийн өндөр
 */
export function bubbleTop(spot, height, screen) {
  if (spot.bottom + GAP + height <= screen - GAP) return spot.bottom + GAP;
  if (spot.top - GAP - height >= GAP) return spot.top - GAP - height;
  return Math.max(GAP, screen - height - GAP);
}

const targets = (step) => step.on.map((s) => document.querySelector(s)).filter((el) => el && el.getClientRects().length);
function box(els, trim = 0) {
  const r = els.map((el) => el.getBoundingClientRect());
  return {
    top: Math.min(...r.map((x) => x.top)), bottom: Math.max(...r.map((x) => x.bottom)) - trim,
    left: Math.min(...r.map((x) => x.left)), right: Math.max(...r.map((x) => x.right)),
  };
}

let live = null;

/** @param {{setView:(v:string)=>void, onClose?:()=>void}} o */
export function startTour({ setView, onClose }) {
  if (live) return;
  // Аль алхам харагдахыг цэс бүрийг нээж байж мэднэ
  const steps = STEPS.filter((s) => { setView(s.view); return targets(s).length; });
  if (!steps.length) { onClose?.(); return; }

  const el = document.createElement('dialog');
  el.className = 'tour';
  el.setAttribute('aria-labelledby', 'tour-title');
  el.setAttribute('aria-describedby', 'tour-text');
  el.innerHTML = `<div class="tour-spot" aria-hidden="true"></div>
    <div class="tour-tip" tabindex="-1">
      <div aria-live="polite"><h2 id="tour-title"></h2><p id="tour-text"></p></div>
      <div class="tour-foot">
        <button type="button" class="tour-skip">Алгасах</button>
        <span class="tour-count num"></span>
        <button type="button" class="btn primary tour-next"></button>
      </div>
    </div>`;
  document.body.appendChild(el);
  const part = (s) => el.querySelector(s);
  let at = 0;

  const place = () => {
    const els = targets(steps[at]);
    if (!els.length) return;
    const r = box(els, steps[at].trim);
    const spot = { top: r.top - PAD, bottom: r.bottom + PAD, left: Math.max(6, r.left - PAD), right: Math.min(innerWidth - 6, r.right + PAD) };
    Object.assign(part('.tour-spot').style, {
      top: `${spot.top}px`, left: `${spot.left}px`, width: `${spot.right - spot.left}px`, height: `${spot.bottom - spot.top}px`,
    });
    const tip = part('.tour-tip');
    tip.style.top = `${bubbleTop(spot, tip.offsetHeight, innerHeight)}px`;
  };
  const show = () => {
    const step = steps[at];
    const last = at === steps.length - 1;
    setView(step.view);
    part('#tour-title').textContent = step.title;
    part('#tour-text').textContent = step.text;
    part('.tour-count').textContent = `${at + 1}/${steps.length}`;
    part('.tour-next').textContent = last ? 'Эхлэх' : 'Дараах';
    part('.tour-skip').style.visibility = last ? 'hidden' : '';
    // Тодруулсан хэсэг, доорх тайлбар хоёр зэрэг багтахаар гүйлгэнэ
    const r = box(targets(step), step.trim);
    const room = innerHeight - part('.tour-tip').offsetHeight - (r.bottom - r.top) - PAD - GAP * 2;
    scrollTo({ top: Math.max(0, scrollY + r.top - Math.max(PAD + 6, Math.min(room, innerHeight * 0.3))), behavior: 'instant' });
    place();
  };

  live = el;
  el.addEventListener('close', () => {
    live = null;
    removeEventListener('resize', place);
    removeEventListener('scroll', place);
    el.remove();
    markTourSeen();
    onClose?.();
  }, { once: true });
  part('.tour-skip').addEventListener('click', () => el.close());
  part('.tour-next').addEventListener('click', () => {
    if (at === steps.length - 1) { el.close(); return; }
    at += 1;
    show();
  });
  addEventListener('resize', place);
  addEventListener('scroll', place, { passive: true });
  el.showModal();
  show();
  part('.tour-tip').focus({ preventScroll: true });
}
