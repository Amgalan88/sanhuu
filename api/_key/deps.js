// Түлхүүрийн серверийн холболт. Хөтөч рүү очихгүй.
//
// Vercel → Settings → Environment Variables (репо, чатад хэзээ ч бичихгүй):
//   DATA_KEY                   Ерөнхий түлхүүр, 32-оос дээш тэмдэгт. АЛДВАЛ БҮХ ӨРХИЙН МЭДЭЭЛЭЛ БУЦАЖ ИРЭХГҮЙ.
//                              Солихгүй, устгахгүй. Хуулбарыг нь Vercel-ээс гадна аюулгүй газар хадгална.
//   SUPABASE_SERVICE_ROLE_KEY  Supabase → Settings → API Keys → Secret key
import { SUPABASE_URL } from '../../js/config.js';
import { createRest, createUserFromJwt } from '../_byl/deps.js';

const missing = (err) => /PGRST205|42P01/.test(err?.message || '');

export function createDb({ url, key, fetchImpl }) {
  const rest = createRest({ url, key, fetchImpl });
  const q = encodeURIComponent;
  return {
    ready: Boolean(url && key),
    householdOf: async (userId) => (await rest(`household_members?select=household_id&user_id=eq.${q(userId)}&limit=1`))[0]?.household_id ?? null,
    /** undefined: хүснэгт байхгүй (миграци ороогүй) */
    wrappedKey: async (hid) => {
      try {
        return (await rest(`household_keys?select=wrapped&household_id=eq.${q(hid)}`))[0]?.wrapped ?? null;
      } catch (err) {
        if (missing(err)) return undefined;
        throw err;
      }
    },
    sampleKey: async () => (await rest('household_keys?select=household_id,wrapped&order=created_at&limit=1'))[0] ?? null,
    // Хоёр утас зэрэг асуувал эхнийх нь үлдэнэ
    saveKey: (hid, wrapped) => rest('household_keys?on_conflict=household_id', {
      method: 'POST', body: JSON.stringify({ household_id: hid, wrapped }), headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
    }),
    unsealed: (table, hid, fields, limit) => rest(`${table}?select=${['id', 'household_id', ...fields].join(',')}&household_id=eq.${q(hid)}&enc=is.null&order=id&limit=${limit}`),
    sealRows: (table, hid, rows) => rest('rpc/seal_rows', { method: 'POST', body: JSON.stringify({ p_table: table, p_household: hid, p_rows: rows }) }),
  };
}

export function createDeps(env = process.env, fetchImpl = fetch) {
  const get = (name) => String(env[name] ?? '').trim();
  return {
    db: createDb({ url: SUPABASE_URL, key: get('SUPABASE_SERVICE_ROLE_KEY'), fetchImpl }),
    master: get('DATA_KEY'),
    userFromJwt: createUserFromJwt(fetchImpl),
  };
}
