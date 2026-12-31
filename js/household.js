// Өрхийн нэр, урилгын код, нэвтрэлтийн хаалга. Цэвэр функц — DOM, сүлжээгүй.

const PERSON_MAX = 40;
const HOUSEHOLD_MAX = 80;
export const INVITE_CODE_LENGTH = 8;

export function authGate({ recovery = false, needsHousehold = false, needsPayment = false, me = null } = {}) {
  if (recovery) return 'recovery';
  if (needsHousehold) return 'household';
  if (me && needsPayment) return 'payment';
  if (me) return 'app';
  return 'login';
}

export function personNameError(name) {
  const text = String(name ?? '').trim();
  if (text.length < 1 || text.length > PERSON_MAX) return `Нэр 1–${PERSON_MAX} тэмдэгт байна`;
  return '';
}

export function householdNameError(name) {
  const text = String(name ?? '').trim();
  if (text.length < 1 || text.length > HOUSEHOLD_MAX) return `Өрхийн нэр 1–${HOUSEHOLD_MAX} тэмдэгт байна`;
  return '';
}

/** Зайг, зураасыг авч том үсэг болгоно. Буруу тэмдэгтийг үлдээнэ — шалгалт илрүүлнэ. */
export function normalizeInviteCode(code) {
  return String(code ?? '').toUpperCase().replace(/[\s-]/g, '');
}

export function inviteCodeError(code) {
  const text = normalizeInviteCode(code);
  if (!/^[A-Z2-9]{8}$/.test(text)) return 'Урилгын код 8 тэмдэгт байна';
  return '';
}

export function rpcMessage(error) {
  const raw = String(error?.message || error?.details || 'Алдаа гарлаа');
  return raw.replace(/^.*ERROR:\s*/i, '').trim() || 'Алдаа гарлаа';
}

// ---------- Урилга ----------
// Линк: <апп>/#invite=КОД. Код hash дотор тул серверийн лог, Referer-т орохгүй.
const PENDING_KEY = 'invite-pending';
const sentKey = (householdId) => `invite-sent:${householdId}`;
const disk = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export function inviteFromHash(hash) {
  const code = new URLSearchParams(String(hash ?? '').replace(/^#/, '')).get('invite');
  return code && !inviteCodeError(code) ? normalizeInviteCode(code) : null;
}

export function inviteText(code, appUrl, householdName = '') {
  const to = householdName ? `«${householdName}» өрхийн` : 'манай өрхийн';
  return `Бидний санхүү апп дээр ${to} дансанд нэгдээрэй.\n${appUrl}#invite=${code}\nКод: ${code} (7 хоног хүчинтэй)`;
}

/** Урилгаар ирсэн хүний код: SMS баталгаа хийгээд буцаж иртэл алдагдахгүй */
export function pendingInvite(store = disk()) {
  const code = store?.getItem(PENDING_KEY);
  return code && !inviteCodeError(code) ? code : null;
}
export function setPendingInvite(code, store = disk()) {
  try {
    if (code) store?.setItem(PENDING_KEY, code);
    else store?.removeItem(PENDING_KEY);
  } catch { /* хувийн горим */ }
}

/** Явуулсан урилга аппыг дахин нээхэд үлдэнэ. Хугацаа дуусах, эсвэл шинэ гишүүн орж ирэхэд арилна. */
export function saveSentInvite(householdId, invite, members, store = disk()) {
  if (!invite?.code) return;
  const expires_at = invite.expires_at || new Date(Date.now() + 7 * 864e5).toISOString();
  try { store?.setItem(sentKey(householdId), JSON.stringify({ code: invite.code, expires_at, members })); } catch { /* хувийн горим */ }
}
export function loadSentInvite(householdId, members, store = disk(), now = Date.now()) {
  try {
    const row = JSON.parse(store?.getItem(sentKey(householdId)) || 'null');
    if (!row) return null;
    if (!inviteCodeError(row.code) && Date.parse(row.expires_at) > now && members <= row.members) return row;
    store.removeItem(sentKey(householdId));
  } catch { /* эвдэрсэн бичлэг */ }
  return null;
}
