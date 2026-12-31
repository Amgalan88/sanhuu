// НООРОГ: Byl.mn-ээр солигдоно. Байршуулахгүй, туршаагүй.
// qpay — өрхийн жилийн төлбөрийн нэхэмжлэл үүсгэж, төлсөн эсэхийг QPay-ээс шалгана.
//
// Нууц (Edge Function secrets, репод хэзээ ч бичихгүй):
//   QPAY_USERNAME, QPAY_PASSWORD, QPAY_INVOICE_CODE — QPay мерчант гэрээгээр ирнэ.
//   QPAY_URL — заавал биш. Туршилтад https://merchant-sandbox.qpay.mn
//
// verify_jwt = false: QPay-ийн callback JWT-гүй ирнэ. invoice/check дээр JWT-г энд шалгана.
// Deploy: npx supabase functions deploy qpay --no-verify-jwt --project-ref <ref>
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createQpay, handleQpay } from './logic.js';

const env = (name: string) => Deno.env.get(name) ?? '';
const publicUrl = env('SUPABASE_URL');
const admin = createClient(publicUrl, env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const qpay = createQpay({
  fetchImpl: fetch,
  username: env('QPAY_USERNAME'),
  password: env('QPAY_PASSWORD'),
  invoiceCode: env('QPAY_INVOICE_CODE'),
  baseUrl: env('QPAY_URL') || undefined,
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
  pending: (householdId: string) => must(
    admin.from('payments').select('*').eq('household_id', householdId).eq('status', 'pending')
      .order('created_at', { ascending: false }).limit(3),
  ),
  get: (id: string) => (id ? must(admin.from('payments').select('*').eq('id', id).maybeSingle()) : null),
  insert: (row: Record<string, unknown>) => must(admin.from('payments').insert(row)),
  touch: (id: string, at: string) => must(admin.from('payments').update({ checked_at: at }).eq('id', id)),
  confirm: (id: string, amount: number) => must(admin.rpc('billing_confirm', { p_payment_id: id, p_amount: amount })),
};

Deno.serve((req) => handleQpay(req, {
  db,
  qpay,
  publicUrl,
  now: () => Date.now(),
  randomId: () => crypto.randomUUID(),
  userFromJwt: async (token: string) => {
    const { data, error } = await admin.auth.getUser(token);
    if (error) throw error;
    return data.user;
  },
}));
