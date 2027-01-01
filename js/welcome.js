// Анх орж ирсэн хүнд апп-ыг танилцуулах хуудас. Нэг удаа нэвтэрсэн төхөөрөмж дээр гарахгүй.
import { num, promoText } from './billing.js';
import { companyFoot } from './legal.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const KNOWN = 'sanhuu-known';
export function isKnownDevice(storage = globalThis.localStorage) {
  try { return storage.getItem(KNOWN) === '1'; } catch { return false; }
}
export function rememberDevice(storage = globalThis.localStorage) {
  try { storage.setItem(KNOWN, '1'); } catch { /* хувийн горим */ }
}

/** Танилцуулга зөвхөн нэвтрээгүй, урилгагүй, төлбөрөөс буцаж ирээгүй шинэ хүнд. */
export const welcomeAllowed = ({ mode, known, invited, returning }) => mode === 'supabase' && !known && !invited && !returning;

export function welcomePrice(b, now = Date.now()) {
  if (!b?.enabled) return '';
  const promo = promoText(b, now);
  return `${promo ? `<b>${esc(promo)}</b>` : ''}<span>Бүтэн жилдээ ${num(b.price)}₮</span>`;
}

const shot = (name, alt, eager) => `<figure class="w-shot ${name}"><img src="shots/${name}.webp" width="585" height="960" alt="${esc(alt)}"${eager ? '' : ' loading="lazy"'}></figure>`;

export function renderWelcome() {
  return `<header class="w-hero">
      <div class="w-top"><span class="w-brand"><img src="icons/coin.svg" alt="">Бидний санхүү</span><button type="button" class="w-login" data-w="login">Нэвтрэх</button></div>
      <h2>Гэр бүлийн мөнгөө хамтдаа, амархан хөтөл</h2>
      <p>Орлого, зарлага, хуримтлал нэг дор. Утсаараа хэдхэн товшоод л болно.</p>
      <button type="button" class="btn primary block" data-w="signup">Бүртгүүлэх</button>
      <p class="w-price" data-w-price></p>
      ${shot('home', 'Нүүр дэлгэц: өрхөд үлдсэн мөнгө, зарлага бичих товчнууд', true)}
    </header>
    <div class="w-body">
      <section><h3>Мөнгө хаашаа явсныг шууд харна</h3><p>Хүнс, орон сууц, хүүхэд гээд юунд хэдийг зарцуулснаа сар бүр нэг харцаар мэднэ.</p>${shot('spend', 'Зарлага ангиллаар: орон сууц, хүнс, хүүхэд')}</section>
      <section><h3>Хуримтлал зорилтдоо ойртоно</h3><p>Орлогоо хуваарилж, зорилтод хэр ойртсоноо гэр бүлээрээ хамт харна.</p>${shot('goal', 'Хуримтлалын зорилтын явц')}</section>
      <p class="w-sample">Зураг дээрх нэр, дүн жишээ.</p>
      <section><h3>Эхлэхэд амархан</h3>
        <ol class="w-steps"><li>Утасны дугаараа SMS-ээр баталгаажуулна. SMS 150₮.</li><li>Өрхөө нэрлээд, жилийн эрхээ QPay-ээр төлнө.</li><li>Гэр бүлийн хүнээ урина. Тэд төлөхгүй.</li></ol></section>
      <section><h3>Мэдээлэл тань танай өрхийнх</h3><p>Бичсэнийг тань зөвхөн өрхийн гишүүд апп дээрээ харна. Банкны данс, карттай тань холбогдохгүй.</p></section>
      <button type="button" class="btn primary block" data-w="signup">Бүртгүүлэх</button>
      <p class="w-price" data-w-price></p>
      <p class="w-fine" data-w-fine hidden>Нэг өрхөд нэг төлбөр. Автоматаар дахин суутгахгүй. Төлбөр буцаагдахгүй.</p>
      <p class="w-links"><a href="terms.html">Үйлчилгээний нөхцөл</a><a href="privacy.html">Нууцлалын бодлого</a></p>
    </div>
    <footer class="company">${companyFoot()}</footer>`;
}
