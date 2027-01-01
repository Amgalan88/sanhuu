// Өрхийн мэдээллийг түгжих, тайлах (AES-256-GCM). Хөтөч, сервер хоёр нэг кодыг хэрэглэнэ.
// Түгжсэн мөрд энгийн баганууд хоосон, бүх утга `enc` баганад: v1.<iv + шифр, base64>.
// Мөрийн хаяг (өрх, хүснэгт, id) шифрт холбогдсон тул өөр мөр рүү зөөвөл тайлагдахгүй.

export const SEALED = {
  incomes: ['amount', 'source', 'note', 'alloc'],
  expenses: ['amount', 'category', 'account', 'note'],
  transfers: ['amount'], // account ил: нэг хуваарилалтыг хоёр удаа тэмдэглэхээс сан хамгаална
  messages: ['body'],
  audit_log: ['text'],
  achievements: ['title', 'emoji', 'note'],
};

const VERSION = 'v1.';
const IV = 12;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
export const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const importKey = (bytes) => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function encrypt(key, text, address) {
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(address) }, key, enc.encode(text)));
  const out = new Uint8Array(IV + body.length);
  out.set(iv);
  out.set(body, IV);
  return VERSION + toBase64(out);
}

export async function decrypt(key, sealed, address) {
  if (!String(sealed).startsWith(VERSION)) throw new Error('unknown seal version');
  const bytes = fromBase64(sealed.slice(VERSION.length));
  const body = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, IV), additionalData: enc.encode(address) }, key, bytes.subarray(IV),
  );
  return dec.decode(body);
}

const addressOf = (table, row) => `${row.household_id}:${table}:${row.id}`;

/** Санд бичих мөр: нууц баганууд хоосон, утга нь enc дотор. */
export async function sealRow(key, table, row) {
  const secret = {};
  const open = { ...row };
  for (const f of SEALED[table]) {
    if (row[f] !== undefined && row[f] !== null) secret[f] = row[f];
    open[f] = null;
  }
  open.enc = await encrypt(key, JSON.stringify(secret), addressOf(table, row));
  return open;
}

/** Сангаас ирсэн мөр → энгийн мөр. Түгжээгүй хуучин мөр хэвээр. */
export async function openRow(key, table, row) {
  const { enc: sealed, ...rest } = row;
  if (!sealed) return rest;
  if (!key) throw new Error('no key');
  const secret = JSON.parse(await decrypt(key, sealed, addressOf(table, row)));
  for (const f of SEALED[table]) rest[f] = secret[f] ?? null;
  return rest;
}
