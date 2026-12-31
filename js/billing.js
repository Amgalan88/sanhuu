// Жилийн төлбөрийн төлөв, дэлгэцийн HTML. Цэвэр функц — сүлжээгүй.
// Эрхийг сервер (billing_status, /api/byl) шийднэ. Энэ файл зөвхөн харуулна.

const DAY = 86_400_000;
export const SOON_DAYS = 31; // нөхцөлд 30 хоногийн өмнө мэдэгдэнэ гэж амласан
export const num = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+$)/g, ',');

export const BILLING_OFF = Object.freeze({ enabled: false, price: 9999, active: true, paidUntil: null });

export function normalizeBilling(row) {
  if (row?.enabled !== true) return { ...BILLING_OFF, price: Number(row?.price) || BILLING_OFF.price };
  return {
    enabled: true, price: Number(row.price) || BILLING_OFF.price, active: row.active === true, paidUntil: row.paid_until || null,
  };
}

/** off · ok · soon (сар хүрэхгүй үлдсэн) · expired · unpaid (хэзээ ч төлөөгүй) */
export function billingState(b, now = Date.now()) {
  if (!b?.enabled) return 'off';
  if (!b.active) return b.paidUntil ? 'expired' : 'unpaid';
  return b.paidUntil && Date.parse(b.paidUntil) - now < SOON_DAYS * DAY ? 'soon' : 'ok';
}

export const canRenew = (b, now = Date.now()) => Boolean(b?.enabled && (!b.active || Date.parse(b.paidUntil) - now < SOON_DAYS * DAY));

export function untilLabel(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()} оны ${d.getMonth() + 1}-р сарын ${d.getDate()}`;
}

/** Зөвхөн Byl-ийн төлбөрийн хуудас руу шилжинэ. */
export function safePayUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'byl.mn' ? u.href : '';
  } catch {
    return '';
  }
}

// Эзний зарласан хямдрал. until өнгөрмөгц бичиг бүх газраас өөрөө алга болно.
export const PROMO = Object.freeze({ text: 'Шинэ жилийн хямдрал −50%', until: '2027-02-01T00:00:00+08:00' });
export const promoText = (b, now = Date.now()) => (b?.enabled && now < Date.parse(PROMO.until) ? PROMO.text : '');
/** Нэвтрэх дэлгэцийн ганц мөр: зөвхөн хямдралын үеэр. */
export const promoLine = (b, now = Date.now()) => (promoText(b, now) ? `Шинэ жил −50% · 1 жил ${num(b.price)}₮` : '');

export const priceLine = (b, now = Date.now()) => (b?.enabled
  ? `${promoText(b, now) ? `${PROMO.text}. ` : ''}Нэг өрх жилд ${num(b.price)}₮. Урилгаар нэгдсэн хүн төлөхгүй.` : '');

export function noticeText(b, now = Date.now()) {
  const state = billingState(b, now);
  if (state === 'expired') return 'Жилийн эрх дууссан. Бүртгэлээ харж болно, шинээр нэмэхийн тулд сунгана.';
  if (state === 'soon') return `Эрх тань ${untilLabel(b.paidUntil)} хүртэл. Цааш 1 жил ${num(b.price)}₮.`;
  return '';
}

export function renderPay(b, { test = false } = {}) {
  const state = billingState(b);
  const lead = test
    ? 'Туршилтын төлбөр. Үнэ хэд ч байсан 100₮ авна, эрх нээгдэхгүй.'
    : {
      expired: 'Жилийн эрх дууссан байна. Бүртгэл тань бүрэн хадгалаатай.',
      unpaid: 'Төлмөгц өрхийн бүртгэл тань нээгдэнэ.',
    }[state] || `Одоогийн эрх ${untilLabel(b.paidUntil)} хүртэл. Түүн дээр 1 жил нэмэгдэнэ.`;
  return `
    <div class="pay">
      ${promoText(b) ? `<p class="promo">${PROMO.text}</p>` : ''}
      <p class="pay-price"><b>${num(b.price)}₮</b><span>1 жил</span></p>
      <p class="pay-lead">${lead}</p>
      <p class="pay-lead">Нэг өрхөд нэг төлбөр. Урилгаар нэгдсэн хүн төлөхгүй. Автоматаар дахин суутгахгүй. Төлбөр буцаагдахгүй.</p>
      <button type="button" class="btn primary block" id="pay-go">Төлөх</button>
      <button type="button" class="btn block" id="pay-check">Төлсөн, шалгах</button>
      <p class="auth-wait" id="pay-note" role="status"></p>
      <div class="pay-links">
        ${test || state !== 'unpaid' ? '<button type="button" class="linkish" id="pay-skip">Бүртгэл рүүгээ орох</button>' : ''}
        <button type="button" class="linkish" id="pay-logout">Гарах</button>
        ${test || state !== 'unpaid' ? '' : '<button type="button" class="linkish danger" id="pay-delete">Данс устгах</button>'}
      </div>
    </div>`;
}
