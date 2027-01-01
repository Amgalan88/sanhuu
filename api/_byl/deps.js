// Vercel дээрх төлбөрийн серверийн холболт: Byl.mn болон Supabase. Хөтөч рүү очихгүй.
//
// Vercel → Settings → Environment Variables (репо, чатад хэзээ ч бичихгүй):
//   BYL_PROJECT_ID             Byl → Тохиргоо
//   BYL_TOKEN                  Byl → Тохиргоо → API токен
//   BYL_WEBHOOK_SECRET         Byl → Тохиргоо → Webhook → Signing secret
//   BYL_LIVE                   Test горимд false (эсвэл байхгүй). Live болсны дараа true.
//   SUPABASE_SERVICE_ROLE_KEY  Supabase → Settings → API Keys → Secret key
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../js/config.js';
import { createByl } from './logic.js';

/** Supabase REST, service role түлхүүрээр. api/_key ч мөн ашиглана. */
export function createRest({ url, key, fetchImpl }) {
  return async function rest(path, init = {}) {
    const res = await fetchImpl(`${url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`supabase ${res.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  };
}

export const createUserFromJwt = (fetchImpl) => async (token) => {
  const res = await fetchImpl(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  return res.ok ? res.json() : null;
};

export function createDb({ url, key, fetchImpl }) {
  const rest = createRest({ url, key, fetchImpl });
  const q = encodeURIComponent;
  const send = (method, path, body) => rest(path, { method, body: JSON.stringify(body), headers: { prefer: 'return=minimal' } });
  return {
    ready: Boolean(url && key),
    info: () => rest('rpc/billing_info', { method: 'POST', body: '{}' }),
    householdOf: async (userId) => (await rest(`household_members?select=household_id&user_id=eq.${q(userId)}&limit=1`))[0]?.household_id ?? null,
    paidUntil: async (hid) => (await rest(`household_subscriptions?select=paid_until&household_id=eq.${q(hid)}`))[0]?.paid_until ?? null,
    pending: (hid, live) => rest(`payments?select=*&household_id=eq.${q(hid)}&live=is.${live === true}&status=eq.pending&order=created_at.desc&limit=3`),
    paidSince: async (hid, live, since) => (await rest(`payments?select=id&household_id=eq.${q(hid)}&live=is.${live === true}&paid_at=gte.${q(since)}&limit=1`)).length > 0,
    byCheckout: async (id) => (await rest(`payments?select=id&checkout_id=eq.${q(id)}`))[0] ?? null,
    insert: (row) => send('POST', 'payments', row),
    touch: (id, at) => send('PATCH', `payments?id=eq.${q(id)}`, { checked_at: at }),
    confirm: (id, amount) => rest('rpc/billing_confirm', { method: 'POST', body: JSON.stringify({ p_payment_id: id, p_amount: amount }) }),
  };
}

export function createDeps(env = process.env, fetchImpl = fetch) {
  const get = (name) => String(env[name] ?? '').trim();
  return {
    db: createDb({ url: SUPABASE_URL, key: get('SUPABASE_SERVICE_ROLE_KEY'), fetchImpl }),
    byl: createByl({
      fetchImpl, projectId: get('BYL_PROJECT_ID'), token: get('BYL_TOKEN'), live: get('BYL_LIVE').toLowerCase() === 'true',
    }),
    webhookSecret: get('BYL_WEBHOOK_SECRET'),
    now: () => Date.now(),
    randomId: () => crypto.randomUUID(),
    userFromJwt: createUserFromJwt(fetchImpl),
  };
}
