// Өрхийн өөрөө нэмсэн данс, зарлагын төрөл, орлогын төрлийн цэвэр логик: icon сонголт, түлхүүр, шалгалт.

import { ACCOUNTS, EXPENSE_CATEGORIES, INCOME_SOURCES, ruleFor, cleanRules } from './finance.js';

export const MAX_ACCOUNTS = 5; // нэмэлт данс: үүнээс олон бол хуваарилалт, зоосны овоо уншигдахгүй
export const MAX_TYPES = 16;

export const ITEM_ICONS = {
  account: ['🐷', '🧒', '🎓', '🏡', '🚗', '✈️', '💍', '🎂', '👶', '🐶', '🏖️', '🎁', '💻', '📱', '🏥', '🛠️', '🐎', '⛺', '🎄', '📚', '💎', '🏦', '🌱', '❤️', '🎮', '🎵', '🍼', '🧳'],
  category: ['☕', '🍽️', '👕', '💇', '🎬', '🎮', '🏋️', '📚', '🎁', '🐶', '⛽', '🚌', '✈️', '🏦', '🧾', '🛠️', '🧴', '👶', '🎓', '⚽', '🎵', '🌸', '🍼', '🦷', '🙏', '🍰', '💍', '🐎'],
  source: ['💼', '🎁', '🧑‍💻', '💵', '💰', '🏢', '🛒', '🚕', '📈', '🏠', '👩‍🏫', '🩺', '🎨', '🌾', '🐑', '🏆', '👵', '🧒', '🔧', '📷', '🍞', '✂️', '🚚', '🏦', '🎓', '🐄', '🎤', '🖥️'],
};

export const ITEM_TEXT = {
  account: { add: 'Шинэ данс', edit: 'Данс засах', hint: 'Жишээ: Машины хуримтлал', log: 'Данс' },
  category: { add: 'Шинэ зарлагын төрөл', edit: 'Зарлагын төрөл засах', hint: 'Жишээ: Кофе', log: 'Зарлагын төрөл' },
  source: { add: 'Шинэ орлогын төрөл', edit: 'Орлогын төрөл', hint: 'Жишээ: Түрээс', log: 'Орлогын төрөл' },
};

const listOf = (kind) => ({ account: ACCOUNTS, category: EXPENSE_CATEGORIES, source: INCOME_SOURCES })[kind];

/** c_ + 8 тэмдэгт. Давхцах магадлал бараг тэг, давхцвал серверийн primary key татгалзана. */
export function newItemKey() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return `c_${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => abc[b % 36]).join('')}`;
}

export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);

/** Хадгалах боломжгүй бол шалтгаан, болж байвал null */
export function itemError(kind, { key, name }) {
  const clean = cleanName(name);
  if (!clean) return 'Нэрээ бичнэ үү';
  const active = listOf(kind).filter((x) => !x.archived);
  if (active.some((x) => x.key !== key && x.name.toLowerCase() === clean.toLowerCase())) return 'Ийм нэртэй аль хэдийн байна';
  if (!listOf(kind).some((x) => x.key === key)) return roomError(kind);
  return null;
}

/** Шинээр нэмэх зай байгаа эсэх */
export function roomError(kind) {
  const max = kind === 'account' ? MAX_ACCOUNTS : MAX_TYPES;
  const own = listOf(kind).filter((x) => x.custom && !x.archived).length;
  return own >= max ? `Нэмэлт ${kind === 'account' ? 'данс' : 'төрөл'} ${max} хүртэл байна` : null;
}

/** Мөнгөтэй эсвэл хуваарилалтад орсон дансыг хасуулахгүй: дүн алга болсон мэт харагдана. */
export function archiveAccountError(key, { balance, rules, month }) {
  if (balance) return balance > 0 ? 'Энэ дансанд мөнгө байна. Эхлээд үлдэгдлийг 0 болгоно уу.' : 'Энэ данс хасах үлдэгдэлтэй байна.';
  if (ruleFor(month, rules)[key] || cleanRules(rules).some((r) => r.from > month && r[key])) {
    return 'Орлогын хуваарилалтад орсон байна. Эхлээд хувийг нь 0 болгоно уу.';
  }
  const src = INCOME_SOURCES.find((s) => !s.archived && s.alloc?.[key]);
  return src ? `“${src.name}” орлогын хувьд орсон байна. Эхлээд тэндээс хасна уу.` : null;
}
