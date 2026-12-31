// byl — өрхийн жилийн төлбөрийг Byl.mn-ээр авна.
//
// Нууц (Edge Function secrets, репод хэзээ ч бичихгүй):
//   BYL_PROJECT_ID      Byl → Тохиргоо
//   BYL_TOKEN           Byl → Тохиргоо → API токен
//   BYL_WEBHOOK_SECRET  Byl → Тохиргоо → Webhook → endpoint → Signing secret
//   BYL_LIVE            Test горимд false (эсвэл байхгүй). Live болсны дараа true.
//
// Webhook хаяг: https://<ref>.supabase.co/functions/v1/byl/webhook
// verify_jwt = false: webhook JWT-гүй ирнэ (гарын үсгээр шалгана). pay/check дээр JWT-г энд шалгана.
// Deploy: npx supabase functions deploy byl --no-verify-jwt --project-ref <ref>
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createByl, handleByl } from './logic.js';

const env = (name: string) => (Deno.env.get(name) ?? '').trim();
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const byl = createByl({
  fetchImpl: fetch,
  projectId: env('BYL_PROJECT_ID'),
  token: env('BYL_TOKEN'),
  live: env('BYL_LIVE').toLowerCase() === 'true',
});

// deno-lint-ignore no-explicit-any
async function must(query: PromiseLike<{ data: any; error: unknown }>) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

const db = {
  info: () => must(admin.rpc('billing_info')),
  householdOf: async (userId: string) => (await must(
    admin.from('household_members').select('household_id').eq('user_id', userId).maybeSingle(),
  ))?.household_id ?? null,
  paidUntil: async (householdId: string) => (await must(
    admin.from('household_subscriptions').select('paid_until').eq('household_id', householdId).maybeSingle(),
  ))?.paid_until ?? null,
  pending: (householdId: string, live: boolean) => must(
    admin.from('payments').select('*').eq('household_id', householdId).eq('live', live).eq('status', 'pending')
      .order('created_at', { ascending: false }).limit(3),
  ),
  paidSince: async (householdId: string, live: boolean, since: string) => (await must(
    admin.from('payments').select('id').eq('household_id', householdId).eq('live', live).gte('paid_at', since).limit(1),
  )).length > 0,
  byCheckout: (checkoutId: number) => must(
    admin.from('payments').select('id').eq('checkout_id', checkoutId).maybeSingle(),
  ),
  insert: (row: Record<string, unknown>) => must(admin.from('payments').insert(row)),
  touch: (id: string, at: string) => must(admin.from('payments').update({ checked_at: at }).eq('id', id)),
  confirm: (id: string, amount: number | null) => must(
    admin.rpc('billing_confirm', { p_payment_id: id, p_amount: amount }),
  ),
};

Deno.serve((req) => handleByl(req, {
  db,
  byl,
  webhookSecret: env('BYL_WEBHOOK_SECRET'),
  now: () => Date.now(),
  randomId: () => crypto.randomUUID(),
  userFromJwt: async (token: string) => {
    const { data, error } = await admin.auth.getUser(token);
    if (error) throw error;
    return data.user;
  },
}));
