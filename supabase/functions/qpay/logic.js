// НООРОГ: Byl.mn-ээр солигдоно. Байршуулахгүй, туршаагүй.
// QPay-ээр жилийн төлбөр авах логик. Сүлжээ, сан index.ts-ээс ирнэ. Тест mock дамжуулна.
//
// Дүрэм: хөтөч ч, callback ч «төлсөн» гэж хэлсэн үгэнд итгэхгүй. Зөвхөн QPay-ийн
// payment/check хариунд дүн нь хүрсэн PAID мөр байвал эрх нээнэ.
import { bearer } from '../delete-account/logic.js';

export const QPAY_URL = 'https://merchant.qpay.mn';
export const REUSE_MS = 24 * 60 * 60 * 1000; // нээлттэй нэхэмжлэлийг дахин ашиглана
export const RENEW_MS = 31 * 24 * 60 * 60 * 1000; // дуусахаас хэдийд сунгаж болох
export const CHECK_GAP_MS = 3000; // QPay-г хэт олон дуудахгүй
const TOKEN_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 12_000;

export const MSG = {
  auth: 'Нэвтрээгүй байна',
  noHousehold: 'Өрх сонгогдоогүй байна',
  off: 'Төлбөр авах хараахан эхлээгүй байна',
  notReady: 'QPay хараахан холбогдоогүй байна',
  early: 'Эрх тань хүчинтэй байна. Дуусахаас нэг сарын өмнөөс сунгана.',
  qpay: 'QPay хариу өгсөнгүй. Түр хүлээгээд дахин оролдоно уу.',
  failed: 'Алдаа гарлаа. Дахин оролдоно уу.',
};

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Cache-Control': 'no-store',
};
const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', ...cors },
});
const text = (status, body) => new Response(body, { status, headers: { 'content-type': 'text/plain', ...cors } });

/** QPay-ийн хариунаас бодитоор төлсөн төгрөгийг нийлүүлнэ. */
export function paidTotal(check) {
  return (Array.isArray(check?.rows) ? check.rows : [])
    .filter((r) => r?.payment_status === 'PAID' && (r.payment_currency ?? 'MNT') === 'MNT')
    .reduce((sum, r) => sum + (Number(r.payment_amount) || 0), 0);
}

/** id-г замд хийнэ: QPay ард нь ?qpay_payment_id=… залгасан ч эвдрэхгүй. */
export const callbackFor = (publicUrl, id) => `${publicUrl.replace(/\/$/, '')}/functions/v1/qpay/callback/${id}`;

export function callbackId(pathname) {
  return /\/callback\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(pathname)?.[1].toLowerCase() ?? '';
}

export function createQpay({ fetchImpl, username, password, invoiceCode, baseUrl = QPAY_URL, now = Date.now }) {
  const base = `${baseUrl.replace(/\/$/, '')}/v2`;
  let token = '';
  let tokenAt = 0;
  const call = (path, headers, body) => fetchImpl(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  async function auth() {
    if (token && now() - tokenAt < TOKEN_MS) return token;
    const res = await call('/auth/token', { authorization: `Basic ${btoa(`${username}:${password}`)}` });
    if (!res.ok) throw new Error(`qpay auth ${res.status}`);
    token = (await res.json()).access_token || '';
    if (!token) throw new Error('qpay auth: no token');
    tokenAt = now();
    return token;
  }
  async function post(path, body) {
    let res = await call(path, { authorization: `Bearer ${await auth()}` }, body);
    if (res.status === 401) {
      token = '';
      res = await call(path, { authorization: `Bearer ${await auth()}` }, body);
    }
    if (!res.ok) throw new Error(`qpay ${path} ${res.status}`);
    return res.json();
  }
  return {
    ready: Boolean(username && password && invoiceCode),
    // Хэрэглэгчийн нэр, утас QPay руу явахгүй
    async createInvoice({ id, amount, callbackUrl }) {
      const inv = await post('/invoice', {
        invoice_code: invoiceCode,
        sender_invoice_no: id,
        invoice_receiver_code: 'terminal',
        invoice_description: 'Бидний санхүү, 1 жилийн эрх',
        amount,
        callback_url: callbackUrl,
      });
      if (!inv?.invoice_id) throw new Error('qpay invoice: no id');
      return inv;
    },
    checkInvoice: (invoiceId) => post('/payment/check', {
      object_type: 'INVOICE',
      object_id: invoiceId,
      offset: { page_number: 1, page_limit: 100 },
    }),
  };
}

const publicInvoice = (row) => ({
  amount: row.amount,
  qrImage: row.invoice?.qr_image || '',
  urls: Array.isArray(row.invoice?.urls) ? row.invoice.urls : [],
});

/** QPay-ээс асууж, төлсөн бол эрх нээнэ. */
async function settle(row, { db, qpay, now }) {
  if (row.status === 'paid') return true;
  await db.touch(row.id, new Date(now()).toISOString());
  const total = paidTotal(await qpay.checkInvoice(row.invoice_id));
  if (total < row.amount) return false;
  await db.confirm(row.id, total);
  return true;
}

async function invoice(user, deps) {
  const { db, qpay, now, randomId, publicUrl } = deps;
  const householdId = await db.householdOf(user.id);
  if (!householdId) return json(409, { error: MSG.noHousehold });
  const info = await db.info();
  if (!info?.enabled) return json(409, { error: MSG.off });
  if (!qpay.ready) return json(503, { error: MSG.notReady });
  const until = await db.paidUntil(householdId);
  if (until && Date.parse(until) - now() > RENEW_MS) return json(409, { error: MSG.early });

  const open = (await db.pending(householdId)).find((r) => r.amount === info.price && now() - Date.parse(r.created_at) < REUSE_MS);
  if (open) return json(200, publicInvoice(open));

  const id = randomId();
  let inv;
  try {
    inv = await qpay.createInvoice({ id, amount: info.price, callbackUrl: callbackFor(publicUrl, id) });
  } catch (err) {
    console.warn('qpay invoice', err);
    return json(502, { error: MSG.qpay });
  }
  const row = {
    id,
    household_id: householdId,
    user_id: user.id,
    amount: info.price,
    invoice_id: inv.invoice_id,
    invoice: { qr_image: inv.qr_image || '', urls: (inv.urls || []).map((u) => ({ name: u.name, description: u.description, link: u.link })) },
  };
  await db.insert(row); // хадгалагдаагүй бол QR-ыг хэнд ч харуулахгүй
  return json(200, publicInvoice(row));
}

async function check(user, deps) {
  const { db, qpay, now } = deps;
  const householdId = await db.householdOf(user.id);
  if (!householdId) return json(409, { error: MSG.noHousehold });
  if (!qpay.ready) return json(503, { error: MSG.notReady });
  let paid = false;
  for (const row of await db.pending(householdId)) {
    if (row.checked_at && now() - Date.parse(row.checked_at) < CHECK_GAP_MS) continue;
    try {
      if (await settle(row, deps)) paid = true;
    } catch (err) {
      console.warn('qpay check', err);
      if (!paid) return json(502, { error: MSG.qpay });
    }
  }
  const until = await db.paidUntil(householdId);
  return json(200, { paid, active: Boolean(until && Date.parse(until) > now()), paidUntil: until || null });
}

export async function handleQpay(req, deps) {
  const url = new URL(req.url);
  try {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (/\/callback(\/|$)/.test(url.pathname)) {
      if (req.method !== 'GET' && req.method !== 'POST') return text(405, 'method');
      const row = await deps.db.get(callbackId(url.pathname));
      if (!row) return text(404, 'not found');
      await settle(row, deps);
      return text(200, 'SUCCESS');
    }
    if (req.method !== 'POST') return json(405, { error: 'Зөвхөн POST' });
    const token = bearer(req.headers.get('authorization'));
    const user = token ? await deps.userFromJwt(token).catch(() => null) : null;
    if (!user?.id) return json(401, { error: MSG.auth });
    const body = await req.json().catch(() => ({}));
    if (body?.action === 'invoice') return await invoice(user, deps);
    if (body?.action === 'check') return await check(user, deps);
    return json(400, { error: MSG.failed });
  } catch (err) {
    console.warn('qpay', err);
    return json(500, { error: MSG.failed });
  }
}
