// Өрхийн түлхүүр. Өрх бүр өөрийн санамсаргүй түлхүүртэй, сан дотор тэр нь DATA_KEY-ээр боогдсон байна.
// Сангийн хуулбар дангаараа юу ч тайлахгүй; DATA_KEY дангаараа ч мөн адил.
//
// Дүрэм:
//  · Түлхүүрийг зөвхөн тухайн өрхийн гишүүнд өгнө. Өрхийн id-г клиентээс авахгүй.
//  · DATA_KEY алга, эсвэл солигдсон бол шинэ түлхүүр зохиохгүй, алдаа өгнө. Тэгэхгүй бол хуучин мэдээлэл нь гээгдэнэ.
//  · Түлхүүр, тайлсан утгыг лог руу бичихгүй.
import { SEALED, decrypt, encrypt, fromBase64, importKey, openRow, sealRow, toBase64 } from '../../js/seal.js';

const bearer = (header) => /^Bearer\s+(\S+)$/i.exec(String(header || ''))?.[1] || '';
const MIN_MASTER = 32;
const BATCH = 400;
const MAX_BATCHES = 50;

export const MSG = {
  auth: 'Нэвтрээгүй байна',
  noHousehold: 'Өрх сонгогдоогүй байна',
  key: 'Мэдээллийн түгжээг нээж чадсангүй. Түр хүлээгээд дахин оролдоно уу.',
  failed: 'Алдаа гарлаа. Дахин оролдоно уу.',
};

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

const masterKey = async (secret) => importKey(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`sanhuu-data-key:${secret}`))));
const wrapAddress = (hid) => `${hid}:household_key`;

/** → { off } эсвэл { key: Uint8Array }. Түлхүүр алдагдсан бол throw. */
export async function householdKey(hid, { db, master }) {
  const wrapped = await db.wrappedKey(hid);
  if (wrapped === undefined) return { off: true };
  if (master.length < MIN_MASTER) {
    if (!master && wrapped === null && !await db.sampleKey()) return { off: true };
    throw new Error('DATA_KEY missing or too short');
  }
  const mk = await masterKey(master);
  if (wrapped === null) {
    // Солигдсон DATA_KEY-ээр шинэ өрхийн түлхүүр боохгүй: өмнөх нэгийг тайлж шалгана
    const sample = await db.sampleKey();
    if (sample) await decrypt(mk, sample.wrapped, wrapAddress(sample.household_id));
    const fresh = crypto.getRandomValues(new Uint8Array(32));
    await db.saveKey(hid, await encrypt(mk, toBase64(fresh), wrapAddress(hid)));
  }
  const stored = wrapped ?? await db.wrappedKey(hid);
  if (!stored) throw new Error('household key was not saved');
  return { key: fromBase64(await decrypt(mk, stored, wrapAddress(hid))) };
}

/** Түгжихээс өмнөх мөрүүд. Түгжсэн хувилбараа тайлж, эхтэй нь тулгасны дараа л солино. */
export async function sealOld(hid, keyBytes, { db }) {
  const key = await importKey(keyBytes);
  let total = 0;
  for (const [table, fields] of Object.entries(SEALED)) {
    for (let n = 0; n < MAX_BATCHES; n += 1) {
      const rows = await db.unsealed(table, hid, fields, BATCH);
      if (!rows.length) break;
      const sealed = await Promise.all(rows.map(async (row) => {
        const out = await sealRow(key, table, row);
        const back = await openRow(key, table, out);
        if (fields.some((f) => JSON.stringify(back[f] ?? null) !== JSON.stringify(row[f] ?? null))) throw new Error(`seal check failed: ${table}`);
        return { id: row.id, enc: out.enc };
      }));
      const done = Number(await db.sealRows(table, hid, sealed)) || 0;
      total += done;
      if (!done || rows.length < BATCH) break;
    }
  }
  return total;
}

/** Апп дуудна: { action: 'key' | 'seal' }, хэрэглэгчийн JWT-тэй. */
export async function handleKey(req, deps) {
  try {
    const token = bearer(req.headers.get('authorization'));
    const user = token ? await deps.userFromJwt(token).catch(() => null) : null;
    if (!user?.id) return json(401, { error: MSG.auth });
    if (!deps.db.ready) return json(503, { error: MSG.key });
    const body = await req.json().catch(() => ({}));
    const hid = await deps.db.householdOf(user.id);
    if (!hid) return json(409, { error: MSG.noHousehold });
    let result;
    try {
      result = await householdKey(hid, deps);
    } catch (err) {
      console.error('household key', err?.message || err?.name);
      return json(503, { error: MSG.key });
    }
    if (result.off) return json(200, { off: true });
    if (body?.action === 'seal') return json(200, { sealed: await sealOld(hid, result.key, deps) });
    return json(200, { key: toBase64(result.key) });
  } catch (err) {
    console.error('key', err?.message);
    return json(500, { error: MSG.failed });
  }
}
