// Byl.mn-ээр жилийн төлбөр авах логик. Сүлжээ, сан index.ts-ээс ирнэ. Тест mock дамжуулна.
//
// Дүрэм:
//  · Хөтөчийн «төлсөн» гэдэгт итгэхгүй. Эрхийг гарын үсэгтэй webhook, эсвэл Byl-ийн API хариу л нээнэ.
//  · Test горимд ямар ч үнэ 100₮-өөр төлөгддөг. Тиймээс туршилтын төлбөр хэзээ ч эрх нээхгүй.
//  · Хэрэглэгчийн нэр, утас, имэйл Byl руу явахгүй.

const bearer = (header) => /^Bearer\s+(\S+)$/i.exec(String(header || ''))?.[1] || '';

export const BYL_API = 'https://byl.mn/api/v1';
export const REUSE_MS = 24 * 60 * 60 * 1000; // нээлттэй төлбөрийн хуудсыг дахин ашиглана
export const RENEW_MS = 31 * 24 * 60 * 60 * 1000; // дуусахаас хэдийд сунгаж болох
export const CHECK_GAP_MS = 3000;
const TIMEOUT_MS = 10_000;

export const MSG = {
  auth: 'Нэвтрээгүй байна',
  noHousehold: 'Өрх сонгогдоогүй байна',
  off: 'Төлбөр авч эхлээгүй байна',
  notReady: 'Төлбөрийн үйлчилгээ хараахан холбогдоогүй байна',
  early: 'Эрх тань хүчинтэй байна. Дуусахаас нэг сарын өмнөөс сунгана.',
  byl: 'Төлбөрийн үйлчилгээ хариу өгсөнгүй. Түр хүлээгээд дахин оролдоно уу.',
  failed: 'Алдаа гарлаа. Дахин оролдоно уу.',
};

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', ...cors },
});

/** Byl-Signature: түүхий body-ийн HMAC-SHA256, hex. crypto.subtle.verify тогтмол хугацаанд харьцуулна. */
export async function validSignature(raw, signature, secret) {
  if (!secret || !/^[0-9a-f]{64}$/i.test(signature || '')) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(signature.match(/../g), (h) => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', key, bytes, enc.encode(raw));
}

/** Төлсний дараа буцах хаяг: дуудсан сайт өөрөө. https биш бол буцах хаяггүй. */
export function returnUrl(origin) {
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' ? `${url.origin}/?paid=1` : undefined;
  } catch {
    return undefined;
  }
}

export function createByl({ fetchImpl, projectId, token, live }) {
  const base = `${BYL_API}/projects/${encodeURIComponent(projectId || '')}`;
  async function call(path, init = {}) {
    const res = await fetchImpl(base + path, {
      ...init,
      headers: { authorization: `Bearer ${token}`, accept: 'application/json', 'content-type': 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.data) throw new Error(`byl ${res.status} ${String(body?.message || body?.error || '').slice(0, 200)}`);
    return body.data;
  }
  return {
    ready: Boolean(projectId && token),
    projectId: String(projectId || ''),
    live: live === true,
    createCheckout: ({ id, amount, successUrl }) => call('/checkouts', {
      method: 'POST',
      body: JSON.stringify({
        client_reference_id: id,
        success_url: successUrl,
        email_collection: false,
        items: [{ price_data: { unit_amount: amount, product_data: { name: 'Бидний санхүү, 1 жилийн эрх' } }, quantity: 1 }],
      }),
    }),
    getCheckout: (checkoutId) => call(`/checkouts/${encodeURIComponent(checkoutId)}`),
  };
}

/** Нэг нэхэмжлэлийг Byl-ээс асууна. Төлсөн бол бүртгэнэ. */
async function refresh(row, { db, byl, now }) {
  await db.touch(row.id, new Date(now()).toISOString());
  const checkout = await byl.getCheckout(row.checkout_id);
  if (checkout.status === 'complete') await db.confirm(row.id, Number(checkout.amount_total) || null);
  return checkout.status;
}

async function summary(householdId, { db, now }, extra) {
  const until = await db.paidUntil(householdId);
  return json(200, { active: Boolean(until && Date.parse(until) > now()), paidUntil: until || null, ...extra });
}

/** Төлбөрийн хуудас нээнэ. Өмнө нь төлсөн бол дахин төлүүлэхгүй. */
async function pay(user, req, deps) {
  const { db, byl, now, randomId } = deps;
  const householdId = await db.householdOf(user.id);
  if (!householdId) return json(409, { error: MSG.noHousehold });
  const info = await db.info();
  if (!byl.ready || (info?.enabled && !byl.live)) return json(503, { error: MSG.notReady });
  if (!info?.enabled && byl.live) return json(409, { error: MSG.off });
  const test = !byl.live;

  let open = null;
  try {
    for (const row of await db.pending(householdId, byl.live)) {
      const status = await refresh(row, deps);
      if (status === 'complete') return summary(householdId, deps, { paid: true, test });
      if (status === 'pending') return summary(householdId, deps, { paid: false, waiting: true, test });
      if (!open && status === 'open' && row.amount === info.price && now() - Date.parse(row.created_at) < REUSE_MS) open = row;
    }
  } catch (err) {
    console.warn('byl check', err);
    return json(502, { error: MSG.byl });
  }
  const until = await db.paidUntil(householdId);
  if (!test && until && Date.parse(until) - now() > RENEW_MS) return json(409, { error: MSG.early });
  if (open) return json(200, { url: open.url, test });

  const id = randomId();
  let checkout;
  try {
    checkout = await byl.createCheckout({ id, amount: info.price, successUrl: returnUrl(req.headers.get('origin')) });
    if (!checkout.id || !checkout.url) throw new Error('byl checkout: no id');
  } catch (err) {
    console.warn('byl checkout', err);
    return json(502, { error: MSG.byl });
  }
  // Хадгалагдаагүй бол хаягийг хэнд ч өгөхгүй: төлсөн мөнгө эзэнгүй үлдэхгүй
  await db.insert({
    id, household_id: householdId, user_id: user.id, amount: info.price, live: byl.live, checkout_id: checkout.id, url: checkout.url,
  });
  return json(200, { url: checkout.url, test });
}

/** Буцаж ирэхэд, эсвэл «Төлсөн, шалгах» дарахад. Webhook хоцорсон ч эрх нээгдэнэ. */
async function check(user, deps) {
  const { db, byl, now } = deps;
  const householdId = await db.householdOf(user.id);
  if (!householdId) return json(409, { error: MSG.noHousehold });
  if (!byl.ready) return json(503, { error: MSG.notReady });
  let paid = false;
  let waiting = false;
  let failed = false;
  for (const row of await db.pending(householdId, byl.live)) {
    if (row.checked_at && now() - Date.parse(row.checked_at) < CHECK_GAP_MS) continue;
    try {
      const status = await refresh(row, deps);
      if (status === 'complete') paid = true;
      if (status === 'pending') waiting = true;
    } catch (err) {
      console.warn('byl check', err);
      failed = true;
    }
  }
  if (failed && !paid) return json(502, { error: MSG.byl });
  if (!paid) paid = await db.paidSince(householdId, byl.live, new Date(now() - 60 * 60 * 1000).toISOString());
  return summary(householdId, deps, { paid, waiting, test: !byl.live });
}

async function webhook(req, deps) {
  const raw = await req.text();
  if (!await validSignature(raw, req.headers.get('byl-signature'), deps.webhookSecret)) return json(401, { error: 'signature' });
  let event = null;
  try { event = JSON.parse(raw); } catch { return json(400, { error: 'json' }); }
  const object = event?.data?.object;
  // Багийн бүх төсөл нэг түлхүүрээр гарын үсэг зурдаг тул төслийг тулгана
  if (event?.type === 'checkout.completed' && String(event.project_id) === deps.byl.projectId && object?.id) {
    const row = await deps.db.byCheckout(object.id);
    if (row) await deps.db.confirm(row.id, Number(object.amount_total) || null);
  }
  return json(200, { ok: true });
}

export async function handleByl(req, deps) {
  try {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return json(405, { error: 'Зөвхөн POST' });
    if (/\/webhook\/?$/.test(new URL(req.url).pathname)) return await webhook(req, deps);
    const token = bearer(req.headers.get('authorization'));
    const user = token ? await deps.userFromJwt(token).catch(() => null) : null;
    if (!user?.id) return json(401, { error: MSG.auth });
    const body = await req.json().catch(() => ({}));
    if (body?.action === 'pay') return await pay(user, req, deps);
    if (body?.action === 'check') return await check(user, deps);
    return json(400, { error: MSG.failed });
  } catch (err) {
    console.warn('byl', err);
    return json(500, { error: MSG.failed }); // webhook бол Byl дахин илгээнэ
  }
}
