import {
  TARGET, ACCOUNTS, SAVING_KEYS, EXPENSE_CATEGORIES, INCOME_SOURCES, categoryOf, sourceOf, expenseAccount,
  buildLedger, emptyMonth, monthKey, addMonths, monthLabel, todayISO, spendLevel,
  fmt, fmtNum, fmtShort, fmtSigned, incomeSplits, MINUS, parseAmount, describe,
  applyIncomeTypes, cleanAlloc, splitByPct, allocLabel, DEFAULT_SOURCES, accountKey, MERGED_INTO, ruleFor, cleanRules,
  directAlloc, directAccount, dailyAllowance, applyCustomItems, activeOf, isCustomKey,
} from './finance.js';
import { ITEM_ICONS, ITEM_TEXT, newItemKey, cleanName, itemError, roomError, archiveAccountError } from './items.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { SupabaseStore, LocalStore, uuid } from './store.js';
import { sampleTween, retargetTween } from './anim.js';
import { categoryStyle } from './category-colors.js';
import {
  optimisticAdd, commitAdd, rollbackAdd, optimisticDelete, commitDelete, rollbackDelete,
  reconcileTx, txRollbackMessage,
} from './tx-optimistic.js';
import { createCoins3D } from './coins3d.js';
import { confetti } from './confetti.js';
import { celebrate, pick } from './celebrate.js';
import { achievementImages } from './image.js';
import { cropAvatar } from './cropper.js';
import { BACKDROPS, initBackdrop, setBackdrop, backdropPref, activeScene, refreshBackdrop, motionEnabled, motionPrefOff, setMotionEnabled } from './backdrop.js';
import { registerSW, pushState, enablePush, disablePush } from './push.js';
import {
  MOODS, initMusic, ensureMusic, pauseMusic, musicOn, musicPlaying, musicVolume, musicMoodPref, currentMood, currentSong,
  onMusicChange, setMusicOn, nextSong, setMusicMood, setMusicVolume, musicUnavailable, reloadMusic,
} from './music.js';
import { customLink, setCustomLink, parseYouTube } from './youtube.js';
import { cleanBody, unreadCount, readCursor, clockTime, dayHeading } from './chat.js';
import {
  authGate, householdNameError, personNameError, inviteCodeError,
  inviteFromHash, inviteText, saveSentInvite, loadSentInvite, pendingInvite, setPendingInvite,
} from './household.js';
import { billingState, canRenew, noticeText, priceLine, promoLine, renderPay, safePayUrl, untilLabel } from './billing.js';
import { LEGAL } from './legal-config.js';
import { fillCompanyFoot } from './legal.js';
import { CONSENT_REQUIRED, consentCheckboxHtml, signupAllowed } from './consent.js';
import { downloadFile, exportFile } from './export.js';
import { canConfirmDelete, renderDataSettings } from './account.js';
import { fabHidden } from './fab.js';
import { isKnownDevice, rememberDevice, renderWelcome, welcomeAllowed, welcomePrice } from './welcome.js';
import { startTour, tourSeen } from './tour.js';
import { icon, paintIcons } from './icons.js';
import {
  clearChallenge, detectSmsDevice, formatCountdown, loadChallenge, normalizeMnPhone, passwordError,
  renderAuthTabs, renderPhoneLogin, renderPhonePassword, renderPhoneStart, renderPhoneVerify, renderStepBar,
  saveChallenge, shouldPoll,
} from './phone-auth.js';

// ============================================================
// Туслах
// ============================================================
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
const signed = (n) => (n > 0 ? `+${fmt(n)}` : fmt(n));
let ACC = Object.fromEntries(ACCOUNTS.map((a) => [a.key, a])); // нэмсэн данстай хамт applyTypes шинэчилнэ

const EXPENSE_CHIPS = [5_000, 10_000, 20_000, 50_000, 100_000];
const INCOME_CHIPS = [50_000, 100_000, 500_000, 1_000_000];
const INCOME_CHEERS = [
  'Гайхалтай! Орлого орлоо 🎉', 'Өрх чинь супер баг! 💪', 'Мөрөөдөл рүүгээ нэг алхам ойртлоо ✨',
  'Хөдөлмөрийн үр шим! 🌟', 'Бахархаж байна! 🥰', 'Хуримтлал өсөж байна! 📈',
];
const EXPENSE_CHEERS = [
  'Баярлалаа! 🙌', 'Хөтөлж байгаа нь өөрөө амжилт 👏', 'Ухаалаг зарцуулалт 🧠',
  'Сайн байна, үргэлжлүүлээрэй 🌿', 'Мөнгөө мэддэг гэр бүл 💪',
];
const ACH_EMOJIS = ['🏆', '🎉', '🏠', '✈️', '🎯', '💍', '👶', '🚗', '🎓', '💪', '❤️', '🌟', '🏦', '🛡️', '🎂', '🌱'];
const SAVED_MILESTONES = [1e6, 3e6, 5e6, 10e6, 20e6, 30e6, 50e6, 100e6];
const LIST = { income: 'incomes', expense: 'expenses', achievement: 'achievements' };
const THEMES = ['light', 'dark', 'comfort'];

const ACTION = {
  add: ['нэмсэн', 'нэмлээ'], delete: ['устгасан', 'устгалаа'], undo: ['буцаасан', 'буцаалаа'],
  restore: ['сэргээсэн', 'сэргээлээ'], done: ['байршуулсан', 'байршууллаа'], edit: ['өөрчилсөн', 'өөрчиллөө'],
};

const S = {
  store: null,
  me: null,
  incomes: [],
  expenses: [],
  audit: [],
  ledger: [],
  month: monthKey(todayISO()),
  view: 'home',
  filter: 'all',
  auditLimit: 30,
  // acc: зарлагыг аль данснаас гаргах; орлогод 'split' (хуваарилах) эсвэл аль дансанд шууд оруулах
  q: { kind: 'expense', amount: 0, cat: null, acc: 'household' },
  saving: false,
  coins: null,
  coinMode: 'total',
  achievements: [],
  achievementsMissing: false,
  invite: null,           // явуулсан, хараахан ашиглагдаагүй урилга { code, expires_at }
  incomeTypes: [],        // орлогын төрлийн тохиргоо { key, name, emoji, alloc, updated_by, updated_at }
  incomeTypesMissing: false,
  items: [],              // өрхийн нэмсэн данс, зарлагын төрөл { kind, key, name, emoji, archived }
  itemsMissing: false,
  itemEdit: null,         // нэмж/засаж буй данс, зарлагын төрөл (цонх)
  typeEdit: null,         // засаж буй төрөл (цонх)
  ach: { emoji: '🏆', blob: null },
  transfers: [],          // байршуулсан хуваарилалт { income_id, account, amount }
  transfersMissing: false,
  splits: {},             // орлого бүрийн хуваарилалт: { [income.id]: { household, … } }
  taskIncome: null,       // шилжүүлэх цонхонд нээлттэй орлого
  allCats: false,         // задаргаанд бүх ангиллыг харуулах
  busy: new Set(),        // илгээж буй даалгавар (давхар дарахаас сэргийлнэ)
  fresh: null,            // дөнгөж бүртгэсэн орлого (даалгаврыг тодруулна)
  txPending: [],          // optimistic нэмэлт/устгалт (түр id → жинхэнэ id)
  messages: [],
  messagesMissing: false,
  chatRead: null,         // ISO — энэ хэрэглэгч хүртэл уншсан
  chatSending: false,
  ready: false,
};

const adminOf = (id) => S.store.admins.find((a) => a.user_id === id) || { emoji: '🙂', name: 'Тодорхойгүй' };
// Зорилт өрхийн мөрөөс. Багана хараахан байхгүй бол шинэ өрхийн анхны утга (одоогийн өрхтэй адил 4 сая).
function goalTarget() {
  const n = Math.trunc(Number(S.store?.household?.monthly_target));
  return Number.isInteger(n) && n >= 100_000 ? n : TARGET;
}
const goalShort = () => fmtShort(goalTarget());
const goalName = () => `${goalShort()}ын зорилт`;
const canManageHousehold = () => S.me?.role === 'owner' || S.me?.role === 'admin';
const noTransactions = () => !S.incomes?.length && !S.expenses?.length;
function ledgerOf(incomes, expenses, toMonth) {
  return buildLedger(incomes, expenses, { toMonth, target: goalTarget(), rules: allocRules() });
}
const allocRules = () => S.store?.household?.alloc_rules || [];
const splitsOf = (incomes) => incomeSplits(incomes, goalTarget(), allocRules());
// Профайл зураг байвал зураг, үгүй бол эможи
const av = (a, cls = '') => (a.avatar_url
  ? `<img class="av ${cls}" src="${esc(a.avatar_url)}" alt="">`
  : `<span class="av av-e ${cls}" aria-hidden="true">${a.emoji}</span>`);
const rowOf = (m) => S.ledger.find((r) => r.month === m) || emptyMonth(m);
const currentMonth = () => monthKey(todayISO());
let phoneTimers = [];
function clearPhoneTimers() {
  for (const t of phoneTimers) clearInterval(t);
  phoneTimers = [];
}

// ============================================================
// Эхлэл
// ============================================================
let payReturn = '';
paintIcons();
fillCompanyFoot();
boot();

async function boot() {
  const invited = inviteFromHash(location.hash);
  if (invited) {
    setPendingInvite(invited);
    history.replaceState(null, '', location.pathname + location.search); // код хаягийн мөрөнд үлдэхгүй
  }
  const query = new URLSearchParams(location.search);
  if (query.has('paid') || query.has('tolbor')) { // Byl-ээс буцаж ирсэн, эсвэл эзний туршилт
    payReturn = query.has('paid') ? 'paid' : 'test';
    history.replaceState(null, '', location.pathname + location.hash);
  }
  applyTheme(getTheme());
  initBackdrop(); // цас · бороо · нар · навч
  syncThemeColor();
  initMusic(); // нээмэгц хөгжим эхэлнэ (хөтөч хүлээлгэвэл анхны хүрэлтээр)
  onMusicChange(renderMusic);
  registerSW(); // push мэдэгдэл, апп болгон суулгах
  S.store = SUPABASE_URL && SUPABASE_ANON_KEY ? new SupabaseStore(SUPABASE_URL, SUPABASE_ANON_KEY) : new LocalStore();
  if (S.store.mode === 'supabase') S.store.onRecovery = () => showLogin('', 'recovery');
  try {
    S.me = await S.store.init();
  } catch (e) {
    return showLogin(e.message);
  }
  openGate();
}

function openGate() {
  const gate = authGate({
    recovery: S.store.recovery,
    needsHousehold: S.store.needsHousehold,
    needsPayment: Boolean(payReturn) || !S.store.billing.active,
    me: S.me,
  });
  if (gate === 'recovery') return showLogin('', 'recovery');
  if (gate === 'household') return showHousehold();
  if (gate === 'payment') return showPayment();
  if (gate === 'app') return enterApp();
  const store = phoneChallengeStore();
  const waiting = S.store.mode === 'supabase' && store ? loadChallenge(store) : null;
  if (waiting) { // SMS илгээгээд буцаж ирсэн: зогссон алхмаас нь үргэлжлүүлнэ
    showLogin();
    return showPhoneFlow(waiting.purpose);
  }
  if (welcomeAllowed({ mode: S.store.mode, known: isKnownDevice(), invited: Boolean(pendingInvite()), returning: Boolean(payReturn) })) return showWelcome();
  return showLogin();
}

async function showWelcome() {
  $('#boot')?.remove();
  const root = $('#welcome');
  root.innerHTML = renderWelcome();
  root.hidden = false;
  root.addEventListener('click', (e) => {
    const to = e.target.closest('[data-w]')?.dataset.w;
    if (!to) return;
    rememberDevice(); // SMS илгээгээд буцаж ирэхэд танилцуулга дахин саад болохгүй
    showLogin();
    if (to === 'signup') showPhoneFlow('signup');
    window.scrollTo(0, 0);
  });
  const price = welcomePrice(await S.store.billingInfo?.());
  if (!price) return;
  root.querySelectorAll('[data-w-price]').forEach((el) => { el.innerHTML = price; });
  root.querySelector('[data-w-fine]')?.removeAttribute('hidden');
}

function closeWelcome() {
  const root = $('#welcome');
  root.hidden = true;
  root.replaceChildren();
}

function showLogin(error = '', mode = '') {
  closeWelcome();
  clearPhoneTimers();
  pauseMusic();
  delete document.body.dataset.view;
  $('#boot')?.remove();
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-error').textContent = error;
  const sub = $('#login-sub');
  if (sub) sub.textContent = pendingInvite() ? 'Таныг өрхөд урьсан байна. Нэвтрэх эсвэл бүртгүүлээд нэгдэнэ.' : 'Гэр бүлийн нийтийн данс';
  const body = $('#login-body');

  if (mode === 'recovery' || S.store.recovery) {
    body.innerHTML = `
      <form id="new-password-form" novalidate>
        <p class="note" style="margin-top:0">Шинэ нууц үгээ оруулна уу.</p>
        <label for="new-password">Шинэ нууц үг</label>
        <input class="field" id="new-password" type="password" autocomplete="new-password" minlength="6" required>
        <label for="new-password2">Нууц үг давтах</label>
        <input class="field" id="new-password2" type="password" autocomplete="new-password" minlength="6" required>
        <button class="btn primary block" style="margin-top:8px;min-height:54px" type="submit">Нууц үг шинэчлэх</button>
      </form>`;
    $('#new-password-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const a = $('#new-password').value;
      const b = $('#new-password2').value;
      $('#login-error').textContent = '';
      if (a.length < 6) { $('#login-error').textContent = 'Нууц үг хамгийн багадаа 6 тэмдэгт байна.'; return; }
      if (a !== b) { $('#login-error').textContent = 'Нууц үг таарахгүй байна.'; return; }
      const btn = e.submitter;
      btn.disabled = true;
      btn.textContent = 'Түр хүлээнэ үү…';
      try {
        await S.store.updatePassword(a);
        S.store.recovery = false;
        history.replaceState(null, '', location.pathname + location.search);
        S.me = await S.store.resume();
        if (S.me || S.store.needsHousehold) openGate();
        else showLogin('Нууц үг шинэчлэгдлээ. Шинэ нууц үгээрээ нэвтэрнэ үү.');
      } catch (err) {
        $('#login-error').textContent = err.message;
        btn.disabled = false;
        btn.textContent = 'Нууц үг шинэчлэх';
      }
    });
    return;
  }

  if (S.store.mode === 'demo') {
    body.innerHTML = `
      <p class="note">Энэ хөтөч дээр хоосон өрхөөр үргэлжилнэ. Өгөгдөл зөвхөн энэ төхөөрөмжид үлдэнэ.</p>
      <button type="button" class="btn primary block" id="local-continue" style="min-height:54px">Үргэлжлүүлэх</button>`;
    $('#local-continue').addEventListener('click', async () => {
      S.me = await S.store.signIn({ userId: S.store.admins[0]?.user_id });
      enterApp();
    });
    return;
  }

  if (mode === 'email') return mountEmailLogin();
  return mountPhoneLogin();
}

function authChrome(sub) {
  closeWelcome();
  pauseMusic();
  clearPhoneTimers();
  delete document.body.dataset.view;
  $('#boot')?.remove();
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-error').textContent = '';
  const el = $('#login-sub');
  if (el && sub) el.textContent = sub;
  document.documentElement.dataset.smsDevice = detectSmsDevice(navigator.userAgent);
}

function bindAuthTabs() {
  $('#tab-phone')?.addEventListener('click', () => {
    authChrome('Гэр бүлийн нийтийн данс');
    mountPhoneLogin();
  });
  $('#tab-email')?.addEventListener('click', () => {
    authChrome('Гэр бүлийн нийтийн данс');
    mountEmailLogin();
  });
}

function mountPhoneLogin() {
  $('#login-body').innerHTML = renderPhoneLogin();
  bindAuthTabs();
  $('#forgot').addEventListener('click', () => showPhoneFlow('reset'));
  $('#show-signup').addEventListener('click', () => showPhoneFlow('signup'));
  showPromo();
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const phone = $('#phone').value;
    const parsed = normalizeMnPhone(phone);
    $('#login-error').textContent = parsed.ok ? '' : parsed.error;
    if (!parsed.ok) return;
    const btn = e.submitter || $('#login-form button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Түр хүлээнэ үү…';
    try {
      S.me = await S.store.signIn({ phone, password: $('#password').value });
      openGate();
    } catch (err) {
      $('#login-error').textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Нэвтрэх';
    }
  });
}

function mountEmailLogin() {
  $('#login-body').innerHTML = `
    ${renderAuthTabs('email')}
    <form id="login-form" novalidate>
      <label for="email">Имэйл</label>
      <input class="field" id="email" type="email" autocomplete="username" inputmode="email" required>
      <label for="password">Нууц үг</label>
      <input class="field" id="password" type="password" autocomplete="current-password" required>
      <button type="button" class="linkish" id="forgot">Нууц үг мартсан</button>
      <button class="btn primary block" style="margin-top:8px;min-height:54px" type="submit">Нэвтрэх</button>
      <button type="button" class="linkish" id="show-signup">Утасаар бүртгүүлэх</button>
      <button type="button" class="linkish" id="show-email-signup">Имэйлээр бүртгүүлэх</button>
    </form>
    <form id="reset-form" hidden novalidate>
      <p class="note" style="margin-top:0">Имэйл хаягаа оруулна уу. Нууц үг сэргээх холбоос очно.</p>
      <label for="reset-email">Имэйл</label>
      <input class="field" id="reset-email" type="email" autocomplete="username" inputmode="email" required>
      <button class="btn primary block" style="margin-top:8px;min-height:54px" type="submit">Холбоос илгээх</button>
      <button type="button" class="linkish" id="reset-back">Нэвтрэх рүү буцах</button>
      <p id="reset-note" class="login-note"></p>
    </form>`;
  bindAuthTabs();
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || $('#login-form button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Түр хүлээнэ үү…';
    $('#login-error').textContent = '';
    try {
      S.me = await S.store.signIn({ email: $('#email').value.trim(), password: $('#password').value });
      openGate();
    } catch (err) {
      $('#login-error').textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Нэвтрэх';
    }
  });
  $('#forgot').addEventListener('click', () => {
    $('#login-form').hidden = true;
    $('#reset-form').hidden = false;
    $('#reset-email').value = $('#email').value.trim();
    $('#login-error').textContent = '';
    $('#reset-email').focus();
  });
  $('#reset-back').addEventListener('click', () => {
    $('#reset-form').hidden = true;
    $('#login-form').hidden = false;
    $('#email').value = $('#reset-email').value.trim();
    $('#login-error').textContent = '';
  });
  $('#reset-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#reset-email').value.trim();
    const note = $('#reset-note');
    note.textContent = '';
    $('#login-error').textContent = '';
    if (!email.includes('@')) {
      $('#login-error').textContent = 'Имэйл хаягаа зөв оруулна уу.';
      $('#reset-email').focus();
      return;
    }
    const btn = e.submitter;
    btn.disabled = true;
    btn.textContent = 'Илгээж байна…';
    try {
      await S.store.resetPassword(email);
      note.textContent = 'Хэрэв энэ имэйл бүртгэлтэй бол нууц үг сэргээх холбоос очно. Имэйлээ шалгана уу.';
    } catch (err) {
      $('#login-error').textContent = err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Холбоос илгээх';
    }
  });
  $('#show-signup').addEventListener('click', () => showPhoneFlow('signup'));
  $('#show-email-signup').addEventListener('click', () => showSignup());
}

function phoneChallengeStore() {
  try {
    return localStorage; // Facebook-ийн хөтөч SMS апп руу гарахад хуудсыг хааж болно
  } catch {
    return null;
  }
}

function showPhoneFlow(purpose) {
  authChrome(purpose === 'reset' ? 'Нууц үг сэргээх' : '1 · Утасны дугаар');
  const store = phoneChallengeStore();
  const saved = store ? loadChallenge(store, purpose) : null;
  if (saved) {
    mountPhoneVerify(saved, purpose);
    return;
  }
  mountPhoneStart(purpose);
}

function mountPhoneStart(purpose) {
  $('#login-body').innerHTML = renderPhoneStart({ purpose });
  $('#phone-back').addEventListener('click', () => showLogin());
  if (purpose === 'signup') showPrice($('#phone-start .note'));
  $('#phone-start').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (purpose === 'signup' && !signupAllowed($('#consent')?.checked)) {
      $('#login-error').textContent = CONSENT_REQUIRED;
      return;
    }
    const parsed = normalizeMnPhone($('#phone').value);
    $('#login-error').textContent = parsed.ok ? '' : parsed.error;
    if (!parsed.ok) return;
    const btn = e.submitter;
    btn.disabled = true;
    btn.textContent = 'Түр хүлээнэ үү…';
    try {
      const data = await S.store.phoneAuth({ action: 'start', phone: parsed.national, purpose });
      const store = phoneChallengeStore();
      if (store) saveChallenge(store, data.challenge);
      mountPhoneVerify(data.challenge, purpose);
    } catch (err) {
      $('#login-error').textContent = err.message;
      btn.disabled = false;
      btn.textContent = purpose === 'reset' ? 'Код авах' : 'Үргэлжлүүлэх';
    }
  });
}

function mountPhoneVerify(challenge, purpose) {
  authChrome(purpose === 'reset' ? 'Нууц үг сэргээх' : '2 · Баталгаа');
  let current = challenge;
  let status = 'pending';
  let lastPollAt = null;
  const stale = new Date(challenge.expiresAt).getTime() <= Date.now();
  const paint = () => {
    $('#login-body').innerHTML = renderPhoneVerify(current, {
      device: detectSmsDevice(navigator.userAgent),
      now: Date.now(),
      step: purpose === 'signup' ? 2 : 0,
    });
    $('#phone-back').addEventListener('click', () => {
      clearPhoneTimers();
      const store = phoneChallengeStore();
      if (store) clearChallenge(store);
      showLogin();
    });
    $('#sms-retry').addEventListener('click', () => {
      clearPhoneTimers();
      const store = phoneChallengeStore();
      if (store) clearChallenge(store);
      mountPhoneStart(purpose);
    });
  };
  paint();
  const tick = () => {
    const count = $('#sms-count');
    if (!count) return;
    const left = new Date(current.expiresAt).getTime() - Date.now();
    count.textContent = formatCountdown(left);
    if (left <= 0 && status === 'pending') { // сервер эцсийн хариуг өгнө: SMS аль хэдийн ирсэн байж болно
      const wait = $('#sms-wait');
      if (wait) wait.textContent = 'Хугацаа дууссан. Хуучин код хүчингүй. Шинэ код авна уу.';
    }
  };
  phoneTimers.push(setInterval(tick, 1000));
  const poll = async () => {
    const now = Date.now();
    if (!shouldPoll({ status, lastPollAt, now })) return;
    lastPollAt = now;
    try {
      const data = await S.store.phoneAuth({ action: 'status', challengeId: current.challengeId });
      status = data.status;
      if (data.challenge) {
        current = data.challenge;
        const store = phoneChallengeStore();
        if (store) saveChallenge(store, current);
      }
      if (status === 'verified') {
        clearPhoneTimers();
        mountPhonePassword(purpose, current.challengeId);
        return;
      }
      if (status === 'expired' || status === 'rejected' || status === 'consumed') {
        const store = phoneChallengeStore();
        if (store) clearChallenge(store);
        if (stale) {
          clearPhoneTimers();
          mountPhoneStart(purpose);
          return;
        }
        $('#sms-wait').textContent = data.error || 'Дахин код авна уу.';
      }
    } catch (err) {
      $('#login-error').textContent = err.message;
    }
  };
  poll();
  phoneTimers.push(setInterval(poll, 1000));
}

function mountPhonePassword(purpose, challengeId) {
  authChrome(purpose === 'reset' ? 'Шинэ нууц үг' : '2 · Баталгаа');
  $('#login-body').innerHTML = renderPhonePassword({ purpose });
  const forget = () => {
    const store = phoneChallengeStore();
    if (store) clearChallenge(store);
  };
  $('#phone-back').addEventListener('click', () => { forget(); showLogin(); });
  $('#phone-password').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (purpose === 'signup' && !signupAllowed($('#consent')?.checked)) {
      $('#login-error').textContent = CONSENT_REQUIRED;
      return;
    }
    const password = $('#new-password').value;
    const again = $('#new-password2').value;
    $('#login-error').textContent = passwordError(password) || (password !== again ? 'Нууц үг таарахгүй байна.' : '');
    if ($('#login-error').textContent) return;
    const btn = e.submitter;
    btn.disabled = true;
    btn.textContent = 'Түр хүлээнэ үү…';
    try {
      const done = await S.store.phoneAuth({ action: 'complete', challengeId, password });
      forget();
      S.me = await S.store.signIn({ phone: done.phone, password });
      if (purpose === 'signup') {
        try {
          await S.store.acceptConsent?.({ version: LEGAL.policyVersion, acceptedAt: new Date().toISOString() });
        } catch (err) {
          console.warn(err);
        }
      }
      openGate();
    } catch (err) {
      $('#login-error').textContent = err.message;
      btn.disabled = false;
      btn.textContent = purpose === 'reset' ? 'Нууц үг шинэчлэх' : 'Бүртгүүлэх';
    }
  });
}

function showSignup() {
  pauseMusic();
  $('#boot')?.remove();
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-error').textContent = '';
  const sub = $('#login-sub');
  if (sub) sub.textContent = 'Шинэ бүртгэл';
  $('#login-body').innerHTML = `
    <form id="signup-form" novalidate>
      <p class="note" style="margin-top:0">Имэйл бүртгэл хаалттай байж болно. Утасны дугаараар бүртгүүлбэл шуудан шаардлагагүй.</p>
      <label for="signup-email">Имэйл</label>
      <input class="field" id="signup-email" type="email" autocomplete="username" inputmode="email" required>
      <label for="signup-password">Нууц үг</label>
      <input class="field" id="signup-password" type="password" autocomplete="new-password" minlength="6" required>
      <label for="signup-password2">Нууц үг давтах</label>
      <input class="field" id="signup-password2" type="password" autocomplete="new-password" minlength="6" required>
      ${consentCheckboxHtml()}
      <button class="btn primary block" style="margin-top:8px;min-height:54px" type="submit">Бүртгүүлэх</button>
      <button type="button" class="linkish" id="signup-phone">Утасаар бүртгүүлэх</button>
      <button type="button" class="linkish" id="signup-back">Нэвтрэх рүү буцах</button>
    </form>`;
  $('#signup-phone').addEventListener('click', () => showPhoneFlow('signup'));
  $('#signup-back').addEventListener('click', () => showLogin());
  $('#signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#signup-email').value.trim();
    const password = $('#signup-password').value;
    const again = $('#signup-password2').value;
    $('#login-error').textContent = '';
    if (!signupAllowed($('#consent')?.checked)) { $('#login-error').textContent = CONSENT_REQUIRED; return; }
    if (!email.includes('@')) { $('#login-error').textContent = 'Имэйл хаягаа зөв оруулна уу.'; return; }
    if (password.length < 6) { $('#login-error').textContent = 'Нууц үг хамгийн багадаа 6 тэмдэгт байна.'; return; }
    if (password !== again) { $('#login-error').textContent = 'Нууц үг таарахгүй байна.'; return; }
    const btn = e.submitter;
    btn.disabled = true;
    btn.textContent = 'Түр хүлээнэ үү…';
    try {
      S.me = await S.store.signUp({
        email,
        password,
        consent: { version: LEGAL.policyVersion, acceptedAt: new Date().toISOString() },
      });
      if (S.store.pendingConfirmation) {
        showLogin();
        $('#login-error').textContent = 'Бүртгэл үүслээ. Имэйлээ баталгаажуулаад нэвтэрнэ үү.';
        return;
      }
      openGate();
    } catch (err) {
      $('#login-error').textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Бүртгүүлэх';
    }
  });
}

function showHousehold() {
  clearPhoneTimers();
  pauseMusic();
  delete document.body.dataset.view;
  $('#boot')?.remove();
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-error').textContent = '';
  const sub = $('#login-sub');
  if (sub) sub.textContent = '3 · Өрх';
  const code = pendingInvite();
  $('#login-body').innerHTML = `
    ${renderStepBar(3)}
    <div class="seg" id="household-mode" role="group" aria-label="Өрх үүсгэх эсвэл нэгдэх">
      <button type="button" data-hh-mode="new">Шинэ өрх</button>
      <button type="button" data-hh-mode="join">Урилгатай</button>
    </div>
    <form id="household-form" novalidate>
      <p class="note">Сүүлийн алхам. Гэр бүлийн хүн тань энэ аппыг ашигладаг бол шинээр үүсгэлгүй, урилгаар нь нэгдээрэй.</p>
      <label for="household-name">Өрхийн нэр</label>
      <input class="field" id="household-name" name="household" maxlength="80" required placeholder="Жишээ: Бидний гэр">
      <label for="person-name">Таны нэр</label>
      <input class="field" id="person-name" name="person" autocomplete="name" maxlength="40" required placeholder="Жишээ: Сараа">
      <button class="btn primary block" style="margin-top:8px;min-height:54px" type="submit">Өрх үүсгэх</button>
    </form>
    <form id="join-form" novalidate>
      <p class="note">${code ? 'Урилгын код бэлэн байна. Нэрээ бичээд нэгдээрэй.' : 'Гэр бүлийн хүн тань аппын Бусад хэсгээс код явуулна.'}</p>
      <label for="join-name">Таны нэр</label>
      <input class="field" id="join-name" name="person" autocomplete="name" maxlength="40" required placeholder="Жишээ: Сараа">
      <label for="invite-code-input">Урилгын код</label>
      <input class="field" id="invite-code-input" name="code" autocapitalize="characters" autocomplete="off" maxlength="12" placeholder="8 тэмдэгт" value="${esc(code || '')}" required>
      <button class="btn primary block" style="margin-top:8px;min-height:54px" type="submit">Өрхөд нэгдэх</button>
    </form>
    <button type="button" class="linkish" id="household-logout">Гарах</button>`;

  const setMode = (mode) => {
    $('#household-form').hidden = mode !== 'new';
    $('#join-form').hidden = mode !== 'join';
    $$('#household-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.hhMode === mode)));
    $('#login-error').textContent = '';
  };
  $('#household-mode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-hh-mode]');
    if (b) setMode(b.dataset.hhMode);
  });
  setMode(code ? 'join' : 'new');

  showPrice($('#household-form .note'));
  $('#household-logout').addEventListener('click', async () => {
    await S.store.signOut();
    S.me = null;
    showLogin();
  });

  $('#household-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const displayName = $('#person-name').value;
    const name = $('#household-name').value;
    $('#login-error').textContent = personNameError(displayName) || householdNameError(name);
    if ($('#login-error').textContent) return;
    const btn = e.submitter;
    btn.disabled = true;
    btn.textContent = 'Үүсгэж байна…';
    try {
      S.me = await S.store.createHousehold({ name, displayName });
      openGate();
    } catch (err) {
      $('#login-error').textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Өрх үүсгэх';
    }
  });

  $('#join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const displayName = $('#join-name').value;
    const code = $('#invite-code-input').value;
    $('#login-error').textContent = personNameError(displayName) || inviteCodeError(code);
    if ($('#login-error').textContent) return;
    const btn = e.submitter;
    btn.disabled = true;
    btn.textContent = 'Нэгдэж байна…';
    try {
      S.me = await S.store.joinHousehold({ code, displayName });
      setPendingInvite(null);
      openGate();
    } catch (err) {
      $('#login-error').textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Өрхөд нэгдэх';
    }
  });
}

/** Төлбөр асаалттай бол үнийг бүртгүүлэхээс өмнө хэлнэ. */
async function showPromo() {
  const button = $('#show-signup');
  const line = promoLine(await S.store.billingInfo?.());
  if (line && button?.isConnected) button.insertAdjacentHTML('afterend', `<p class="promo">${esc(line)}</p>`);
}

async function showPrice(after) {
  const line = priceLine(await S.store.billingInfo?.());
  if (line && after?.isConnected) after.insertAdjacentHTML('afterend', `<p class="note" data-yearly>${esc(line)}</p>`);
}

function showPayment() {
  authChrome('Жилийн эрх');
  const returned = payReturn === 'paid';
  const test = !S.store.billing.enabled; // асаагаагүй үед зөвхөн 100₮-ийн туршилт
  payReturn = '';
  $('#login-body').innerHTML = renderPay(S.store.billing, { test });
  const note = $('#pay-note');
  const alive = () => note.isConnected;
  const say = (text) => { if (alive()) note.textContent = text; };
  const fail = (err) => { say(''); if (alive()) $('#login-error').textContent = err.message; };
  const before = Date.parse(S.store.billing.paidUntil) || 0;
  const opened = (active, until) => active && Date.parse(until) > before; // сунгасан, эсвэл анх нээгдсэн
  const thanks = (until) => `Баярлалаа! Эрх ${untilLabel(until)} хүртэл.`;
  let busy = false;

  const enter = async (message) => {
    await S.store.loadBilling();
    if (!alive()) return;
    clearPhoneTimers();
    enterApp();
    if (message) toast(message, { ms: 6000 });
  };
  const check = async (quiet) => {
    if (busy || !alive()) return;
    busy = true;
    $('#login-error').textContent = '';
    if (!quiet) say('Төлбөрийг шалгаж байна…');
    try {
      const res = await S.store.billingCall('check');
      if (res.test && res.paid) say('Туршилтын төлбөр амжилттай орлоо. Холболт ажиллаж байна.');
      else if (res.active && (res.paid || opened(res.active, res.paidUntil))) await enter(thanks(res.paidUntil));
      else if (res.waiting) say('Шилжүүлгийг тань баталгаажуулж байна. Батлагдмагц нээгдэнэ.');
      else say(quiet ? '' : 'Төлбөр хараахан орж ирээгүй байна. Дөнгөж төлсөн бол хэдэн секундын дараа дахин шалгаарай.');
    } catch (err) {
      if (quiet) say(''); else fail(err);
    } finally {
      busy = false;
    }
  };

  $('#pay-go').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Нээж байна…';
    $('#login-error').textContent = '';
    try {
      const res = await S.store.billingCall('pay');
      if (!alive()) return;
      if (res.url) {
        const url = safePayUrl(res.url);
        if (!url) throw new Error('Төлбөрийн хаяг буруу байна');
        location.assign(url);
        // Суулгасан апп дээр төлбөр тусдаа цонхонд нээгдэнэ: энд хүлээж байгаад өөрөө нээнэ
        phoneTimers.push(setInterval(async () => {
          if (document.hidden || busy || test || !alive()) return;
          const b = await S.store.loadBilling();
          if (opened(b.active, b.paidUntil) && !busy) enter(thanks(b.paidUntil));
        }, 5000));
      } else if (res.test && res.paid) say('Туршилтын төлбөр амжилттай орлоо. Холболт ажиллаж байна.');
      else if (res.paid && res.active) await enter(thanks(res.paidUntil));
      else if (res.waiting) say('Шилжүүлгийг тань баталгаажуулж байна. Батлагдмагц нээгдэнэ.');
    } catch (err) {
      fail(err);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Төлөх';
    }
  });
  $('#pay-check').addEventListener('click', () => check(false));
  $('#pay-skip')?.addEventListener('click', () => { clearPhoneTimers(); enterApp(); });
  $('#pay-logout').addEventListener('click', async () => {
    await S.store.signOut();
    S.me = null;
    S.ready = false;
    showLogin();
  });
  $('#pay-delete')?.addEventListener('click', (e) => {
    e.currentTarget.closest('.pay-links').outerHTML = renderDataSettings();
    $('#login-body .legal-links').remove();
    $('#delete-account-form').hidden = false;
    wireDeleteAccount();
    $('#delete-confirm').focus();
  });
  const onShow = () => {
    if (!alive()) return document.removeEventListener('visibilitychange', onShow);
    if (!document.hidden) check(true);
  };
  document.addEventListener('visibilitychange', onShow);
  if (returned) check(false);
}

let started = false;
async function enterApp() {
  closeWelcome();
  rememberDevice();
  $('#boot')?.remove();
  $('#login').hidden = true;
  $('#app').hidden = false;
  renderWho();
  renderMusic();
  ensureMusic();

  if (!started) {
    started = true;
    buildQuick();
    wireGlobal();
    wireAchievements();
    wireIncomeTypes();
    wireItems();
    setView(location.hash.slice(1) || 'home', false);
    startTicker();
  } else {
    setView('home', false);
  }
  if (!S.store.channel) S.store.subscribe(onRemote); // төлбөрийн дэлгэцээс буцахад давхар бүртгэхгүй
  if (pendingInvite()) {
    setPendingInvite(null);
    toast('Та аль хэдийн өрхтэй тул урилгыг ашиглаагүй.', { kind: 'info', ms: 6000 });
  }
  await firstLoad();
}

// Сүлжээ, түлхүүр түр унасан бол өөрөө дахин оролдоно: хоосон дүнтэй дэлгэц дээр гацахгүй
async function firstLoad(wait = 4000) {
  const store = S.store;
  const me = S.me?.user_id;
  try {
    await reload();
    setTimeout(firstTour, 900);
  } catch (e) {
    toast(`⚠️ Өгөгдөл ачаалж чадсангүй: ${e.message}`, { kind: 'err', ms: 6000 });
    setTimeout(() => {
      if (S.store === store && S.me?.user_id === me && me && !S.ready) firstLoad(Math.min(wait * 2, 60_000));
    }, wait);
  }
}

// Заавар анх нэг удаа өөрөө гарна. Хүн юм хийж эхэлсэн бол саад болохгүй, дараагийн нээлтэд гарна.
function firstTour() {
  const busy = $('#app').hidden || S.view !== 'home' || document.body.classList.contains('entry')
    || document.querySelector('dialog[open], .celebrate');
  if (!tourSeen() && !busy) openTour('home');
}
function openTour(back) {
  startTour({ setView: (v) => setView(v, false), onClose: () => setView(back) });
}

// ============================================================
// Өгөгдөл
// ============================================================
function renderWho() {
  $('#who').innerHTML = `${av(S.me, 'sm')} <span>${esc(S.me.name)}</span>`;
}

async function reload() {
  const data = await S.store.loadAll();
  const merged = reconcileTx(txState(), { incomes: data.incomes, expenses: data.expenses });
  Object.assign(S, data);
  S.incomes = merged.incomes;
  S.expenses = merged.expenses;
  S.txPending = merged.pending;
  applyTypes();
  S.me = S.store.me || S.me; // профайл зураг шинэчлэгдсэн байж болно
  renderWho();
  recompute();
  renderAll();
  S.ready = true;
  if (S.view === 'chat') markChatRead();
}

let reloadTimer = 0;
function scheduleReload(ms = 300) {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => reload().catch((e) => console.warn(e)), ms);
}

// Харуулах дансууд: хассан данс зөвхөн тухайн сард дүнтэй бол үлдэнэ
const shownAccounts = (r) => ACCOUNTS.filter((a) => !a.archived || r.balances[a.key] || r.alloc[a.key] || r.withdrawn[a.key]);
const toLow = (a) => (a.custom ? a.to : a.to.toLowerCase());

// Орлогын төрлийн нэр, хуваарилалтыг хэрэглэнэ; өөрчлөгдсөн бол хурдан бүртгэлийн товчнуудыг шинэчилнэ
let typesSig = '';
function applyTypes() {
  applyCustomItems(S.items); // эхэлж: орлогын төрлийн хувь нэмсэн дансыг мэддэг байх ёстой
  applyIncomeTypes(S.incomeTypes);
  ACC = Object.fromEntries(ACCOUNTS.map((a) => [a.key, a]));
  for (const a of ACCOUNTS) if (a.custom) document.documentElement.style.setProperty(`--acc-${a.key}`, `var(--acc-x${a.tone})`);
  const sig = JSON.stringify([ACCOUNTS, EXPENSE_CATEGORIES, INCOME_SOURCES]);
  if (sig !== typesSig) { typesSig = sig; renderQuickControls(); updateQuick(); }
}

function recompute() {
  const cur = currentMonth();
  S.ledger = ledgerOf(S.incomes, S.expenses, S.month > cur ? S.month : cur);
  S.splits = splitsOf(S.incomes);
}

function txState() {
  return { incomes: S.incomes, expenses: S.expenses, pending: S.txPending || [] };
}

function applyTx(state) {
  S.incomes = state.incomes;
  S.expenses = state.expenses;
  S.txPending = state.pending || [];
  recompute();
  renderAll();
}

function onRemote(ev) {
  if (ev.type === 'chat') return onChatInsert(ev.row);
  if (ev.type === 'chat-read') return onChatRead(ev.at);
  if (ev.type === 'audit' && ev.row && ev.row.user_id !== S.me?.user_id) {
    const a = adminOf(ev.row.user_id);
    const verb = ACTION[ev.row.action]?.[1] || '';
    toast(`${a.emoji} ${a.name}: ${ev.row.text} ${verb}`, { kind: 'info', ms: 4500 });
  }
  scheduleReload();
}

// ============================================================
// Хурдан бүртгэл
// ============================================================
function buildQuick() {
  const amount = $('#amount');
  $('#date').value = todayISO();

  $$('.kind button').forEach((b) => b.addEventListener('click', () => {
    if (S.q.kind !== b.dataset.kind) resetQuick(b.dataset.kind);
  }));
  $('#entry-close').addEventListener('click', () => {
    $('#note').value = '';
    $('#date').value = todayISO();
    updateExtraLabel();
    resetQuick('expense');
  });

  amount.addEventListener('input', () => {
    const pos = amount.selectionStart ?? amount.value.length;
    const digitsBefore = amount.value.slice(0, pos).replace(/\D/g, '').length;
    S.q.amount = parseAmount(amount.value);
    amount.value = S.q.amount ? fmtNum(S.q.amount) : '';
    let i = 0;
    for (let d = 0; i < amount.value.length && d < digitsBefore; i++) if (/\d/.test(amount.value[i])) d++;
    amount.setSelectionRange(i, i);
    updateQuick();
  });

  $('#chips').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    S.q.amount = b.dataset.add === 'reset' ? 0 : Math.min(999_999_999, S.q.amount + Number(b.dataset.add));
    amount.value = S.q.amount ? fmtNum(S.q.amount) : '';
    updateQuick();
  });

  $('#cats').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.newItem) { openNewItem(b.dataset.newItem, true); return; }
    S.q.cat = b.dataset.cat;
    updateQuick();
  });

  $('#accs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    S.q.acc = b.dataset.acc;
    updateQuick();
  });

  $('#date').addEventListener('change', () => { updateQuick(); updateExtraLabel(); });
  $('#tx-form').addEventListener('submit', (e) => { e.preventDefault(); save(); });
  const txSheet = $('#tx-sheet');
  txSheet.addEventListener('click', (ev) => {
    if (ev.target === txSheet || ev.target.closest('[data-close]')) closeTxSheet();
  });
  txSheet.addEventListener('close', () => {
    placeQuick('home');
    updateFab();
  });
  $('#extra-toggle').addEventListener('click', () => {
    const ex = $('#quick .extra');
    ex.hidden = !ex.hidden;
    if (!ex.hidden) $('#date').focus();
  });

  renderQuickControls();
  updateQuick();
  updateExtraLabel();
}

/** Маягтыг хоослоод тухайн төрлөөс эхэлнэ */
function resetQuick(kind) {
  S.q = { kind, amount: 0, cat: kind === 'income' ? 'salary' : null, acc: kind === 'income' ? 'split' : 'household' };
  $('#amount').value = '';
  renderQuickControls();
  updateQuick();
}

/** Нүүр дээр бичиж эхлэхэд маягт бүтэн дэлгэц болно: "Хадгалах" хүртэл бүгд нэг дор багтана */
function syncEntry() {
  const on = S.view === 'home' && !$('#tx-sheet').open && $('#quick').classList.contains('open');
  if (document.body.classList.contains('entry') === on) return;
  document.body.classList.toggle('entry', on);
  scrollTo(0, 0);
}

function updateExtraLabel() {
  const d = $('#date').value;
  $('#extra-toggle').innerHTML = `${icon('calendar')}${!d || d === todayISO() ? 'Өнөөдөр' : `${+d.slice(5, 7)}/${+d.slice(8, 10)}`}`;
}

function renderQuickControls() {
  const isExp = S.q.kind === 'expense';
  $$('.kind button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === S.q.kind)));
  $('#chips').innerHTML = isExp
    ? EXPENSE_CHIPS.map((n) => `<button type="button" class="chip neg" data-add="${n}">${MINUS}${fmtNum(n)}</button>`).join('')
      + '<button type="button" class="chip reset" data-add="reset" aria-label="Тэглэх">↺</button>'
    : INCOME_CHIPS.map((n) => `<button type="button" class="chip pos" data-add="${n}">+${fmtNum(n)}</button>`).join('')
      + '<button type="button" class="chip reset" data-add="reset" aria-label="Тэглэх">↺</button>';
  const list = activeOf(isExp ? EXPENSE_CATEGORIES : INCOME_SOURCES);
  const theme = getTheme();
  $('#cats').innerHTML = list.map((c) => `
    <button type="button" class="cat" data-cat="${c.key}" aria-pressed="false"${isExp ? ` style="${categoryStyle(c.key, theme)}"` : ''}>
      <span class="e">${c.emoji}</span>${esc(c.short || c.name)}
    </button>`).join('') + newItemTile(isExp ? 'category' : 'source', list.length % 4 === 0);
  // Зарлагыг аль данснаас гаргах: өрх (үндсэн), 🎯 зорилтот эсвэл 🛡️ эрсдэлийн сан.
  // Орлогыг: 📐 хуваарилах (үндсэн) эсвэл аль нэг дансанд шууд.
  const accBtn = (key, label, color) => `<button type="button" class="acc" data-acc="${key}" style="--c:${color}" aria-pressed="false">${label}</button>`;
  const ask = isExp ? 'Аль данснаас' : 'Хаашаа хийх вэ';
  $('#accs').setAttribute('aria-label', ask);
  $('#accs').innerHTML = `<span class="accs-label">${ask}</span>`
    + (isExp ? '' : accBtn('split', 'Хуваах', 'var(--gold-fill)'))
    + activeOf(ACCOUNTS).map((a) => accBtn(a.key, esc(a.short), a.color)).join('');
}

// solo: мөр яг дүүрсэн бол шинэ мөрийг том дугуйгаар эзлэхгүй, намхан товч болно
const newItemTile = (kind, solo = false) => `<button type="button" class="cat cat-new${solo ? ' solo' : ''}" data-new-item="${kind}" aria-label="${ITEM_TEXT[kind].add} нэмэх"><span class="e">${icon('plus')}</span>Нэмэх</button>`;

function updateQuick() {
  const { kind, amount, cat, acc } = S.q;
  const isExp = kind === 'expense';
  const fund = isExp && acc !== 'household'; // хуримтлалын данснаас гаргах зарлага
  const direct = !isExp && acc !== 'split' && ACC[acc]; // орлогыг нэг дансанд шууд
  $$('#cats .cat').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === cat)));
  $$('#accs .acc').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.acc === acc)));

  const sign = $('#amount-sign');
  sign.textContent = isExp ? MINUS : '+';
  sign.className = `sign ${isExp ? 'neg' : 'pos'}`;
  // Нүүрэнд эхлээд зөвхөн дүн, ангилал. Аль нэгийг нь бөглөмөгц үлдсэн нь гарна.
  $('#quick').classList.toggle('open', !isExp || amount > 0 || !!cat);
  syncEntry();

  const btn = $('#save');
  const ready = amount > 0 && cat;
  btn.classList.toggle('idle', !ready);
  btn.textContent = !amount ? 'Дүнгээ бичнэ үү'
    : !cat ? 'Ангиллаа сонгоно уу'
    : `${fmt(amount)} ${isExp ? 'зарлага' : 'орлого'} хадгалах`;

  // Урьдчилсан харагдац
  const date = $('#date').value || todayISO();
  const m = monthKey(date);
  const p = $('#preview');
  let text = '', cls = '';
  let head = ['', 0]; // намхан толгойд: юу, хэд болох

  if (fund) {
    const hypo = amount > 0 ? [...S.expenses, { date, amount, account: acc }] : S.expenses;
    const L = ledgerOf(S.incomes, hypo, m);
    const left = (L.find((x) => x.month === m) || emptyMonth(m)).balances[acc];
    const a = ACC[acc];
    head = [`${a.name}: ${amount ? 'хадгалсны дараа' : 'одоо'}`, left];
    if (!amount) {
      text = `${a.name}: одоо ${fmt(left)} байна`;
      cls = left < 0 ? 'bad' : '';
    } else if (left < 0) {
      text = `${a.name}: ${fmt(-left)} дутна`;
      cls = 'bad';
    } else {
      text = `${a.name}: ${fmt(left)} үлдэнэ`;
      cls = 'ok';
    }
  } else if (isExp) {
    const hypo = amount > 0 ? [...S.expenses, { date, amount }] : S.expenses;
    const L = ledgerOf(S.incomes, hypo, m);
    const r = L.find((x) => x.month === m) || emptyMonth(m);
    const left = r.householdLeft;
    head = [amount ? 'Хадгалсны дараа өрхөд үлдэнэ' : 'Өрхийн дансанд үлдсэн', left];
    if (!amount) {
      text = `Өрхийн дансанд ${fmt(left)} байна`;
      cls = left < 0 ? 'bad' : '';
    } else if (left < 0) {
      text = `Өрхийн данс ${fmt(-left)} хэтэрнэ, дараа сараас хасагдана`;
      cls = 'bad';
    } else if (left < Math.max(50_000, r.available * 0.1)) {
      text = `Өрхийн дансанд ${fmt(left)} л үлдэнэ`;
      cls = 'warn';
    } else {
      text = `Өрхийн дансанд ${fmt(left)} үлдэнэ`;
      cls = 'ok';
    }
  } else if (direct) {
    const L = ledgerOf(S.incomes, S.expenses, m);
    const now = (L.find((x) => x.month === m) || emptyMonth(m)).balances[acc];
    head = [`${direct.name}: ${amount ? 'хадгалсны дараа' : 'одоо'}`, now + amount];
    text = amount
      ? `${direct.to} шууд ${fmtSigned(amount, 'income')} орж, ${fmt(now + amount)} болно`
      : `Хуваарилахгүй, бүтнээрээ ${toLow(direct)} орно`;
    cls = amount ? 'ok' : '';
  } else if (cat && sourceOf(cat).alloc) {
    const s = sourceOf(cat);
    const sp = splitByPct(amount, s.alloc);
    text = amount
      ? ACCOUNTS.filter((a) => sp[a.key]).map((a) => `${a.short} ${fmt(sp[a.key])}`).join(' · ')
      : `${s.name}: ${allocLabel(s.alloc)}`;
    cls = amount ? 'ok' : '';
  } else {
    const before = S.incomes.filter((r) => monthKey(r.date) === m).reduce((s, r) => s + r.amount, 0);
    const after = before + amount;
    const goal = goalTarget();
    if (after < goal) {
      text = `Сарын зорилтод ${fmt(goal - after)} дутуу`;
      cls = amount ? 'gold' : '';
    } else if (after === goal) {
      text = `${goalName()} яг биелнэ!`;
      cls = 'ok';
    } else {
      text = `Зорилтоос ${fmt(after - goal)} илүү. ${excessText(m)}`;
      cls = amount ? 'ok tell' : '';
    }
  }
  p.textContent = text;
  p.className = `preview ${cls}`;
  if (!isExp && !direct) {
    const sum = S.incomes.filter((r) => monthKey(r.date) === m).reduce((t, r) => t + r.amount, 0) + amount;
    head = [`${amount ? 'Хадгалсны дараа ' : ''}${monthLabel(m, false)}ын орлого`, sum];
  }
  $('#entry-label').textContent = head[0];
  $('#entry-value').textContent = fmt(head[1]);
  $('#entry-value').classList.toggle('neg', head[1] < 0);
  renderSplit(isExp || direct ? null : { amount, date, source: cat });
}

/** Зорилтоос илүү орлого хаашаа орох вэ (тухайн сарын хувиас хамаарна) */
function excessText(month) {
  const to = SAVING_KEYS.filter((k) => ruleFor(month, allocRules())[k]);
  return to.length > 1 ? `Илүүг нь ${to.map((k) => ACC[k].name).join(', ')} дансуудад хувааж хийнэ.`
    : `Илүү нь ${toLow(ACC[to[0] || 'household'])} орно.`;
}

/** Орлого хуваахад данс бүрт яг хэд орох вэ: дэвтэртэй ижил дүрмээр бодно */
function renderSplit(q) {
  const box = $('#split');
  box.hidden = !q?.amount;
  if (box.hidden) { box.innerHTML = ''; return; }
  const row = { id: 'draft', ...q, alloc: sourceOf(q.source)?.alloc || null, created_at: '9999' };
  const parts = splitsOf([...S.incomes, row]).draft;
  const share = (k) => (parts[k] / q.amount) * 100;
  box.innerHTML = `
    <div class="split-bar" aria-hidden="true">${ACCOUNTS.filter((a) => parts[a.key]).map((a) => `<i style="width:${share(a.key)}%;background:var(--acc-${a.key})"></i>`).join('')}</div>
    <ul>${ACCOUNTS.filter((a) => parts[a.key]).map((a) => `<li style="--c:var(--acc-${a.key})"><span>${esc(a.name)} <small>${Math.round(share(a.key))}%</small></span><b class="num">${fmt(parts[a.key])}</b></li>`).join('')}</ul>
    ${row.alloc || canManageHousehold() ? '<button type="button" class="linkish" data-edit-split>Хувь өөрчлөх</button>' : ''}`;
}

function shake(el) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

async function save() {
  if (S.saving) return;
  const { kind, amount, cat, acc } = S.q;
  if (!amount) { shake($('.amount-wrap')); $('#amount').focus(); return; }
  if (!cat) { shake($('#cats')); return; }

  const date = $('#date').value || todayISO();
  const note = $('#note').value.trim().slice(0, 200);
  // Өрхийн зарлагад account багана илгээхгүй — expense-accounts.sql ажиллуулаагүй сан ч ажиллана
  // Өөрийн хувьтай төрөл бол хувийг орлогод хадгална (тохиргоо солиход түүх өөрчлөгдөхгүй)
  // Нэг дансанд шууд бол тэр дансанд 100%
  const rule = kind !== 'income' ? null : acc !== 'split' && ACC[acc] ? directAlloc(acc) : sourceOf(cat).alloc;
  const fields = kind === 'income' ? { date, amount, source: cat, note, ...(rule ? { alloc: rule } : {}) }
    : acc === 'household' ? { date, amount, category: cat, note } : { date, amount, category: cat, note, account: acc };
  const m = monthKey(date);
  const incomeBefore = S.incomes.filter((r) => monthKey(r.date) === m).reduce((s, r) => s + r.amount, 0);
  const tempId = `tmp-${uuid()}`;

  S.saving = true;
  $('#save').classList.add('busy');
  $('#note').value = '';
  resetQuick('expense');
  S.month = m;
  // Жагсаалт, нийт дүн серверийн хариуг хүлээхгүй. Амжилтгүй бол applyTx буцаана.
  applyTx(optimisticAdd(txState(), {
    kind, fields, tempId, createdBy: S.me.user_id, createdAt: new Date().toISOString(),
  }));
  closeTxSheet();

  try {
    const row = await S.store.add(kind, fields);
    const state = commitAdd(txState(), tempId, row);
    applyTx(state);
    const doomed = state.pending.find((p) => p.op === 'delete' && p.tempId === tempId);
    if (doomed) {
      try {
        await S.store.remove(kind, row, 'delete');
        applyTx(commitDelete(txState(), row.id));
      } catch (err) {
        applyTx(rollbackDelete(txState(), row.id));
        toast(txRollbackMessage('delete', err), { kind: 'err', ms: 6500 });
      }
      scheduleReload(800);
      return;
    }
    S.audit.unshift({ id: `tmp-${row.id}`, at: new Date().toISOString(), user_id: S.me.user_id, action: 'add', text: describe(kind, row), ref_id: row.id });
    const undo = () => undoAdd(kind, row);
    if (kind === 'expense') {
      const from = acc === 'household' ? '' : ` ${ACC[acc].emoji} ${ACC[acc].from}`;
      toast(`${categoryOf(cat).emoji} ${fmtSigned(amount, 'expense')}${from} хадгаллаа. ${pick(EXPENSE_CHEERS)}`, { undo });
    } else {
      S.fresh = row.id;
      renderTasks();
      celebrateIncome(row, incomeBefore, undo); // "Буцаах" нь баярын цонх дотор
    }
    scheduleReload(800);
  } catch (err) {
    const cancelled = (S.txPending || []).some((p) => p.tempId === tempId && (p.superseded || p.op === 'delete'));
    applyTx(rollbackAdd(txState(), tempId));
    if (!cancelled) toast(txRollbackMessage('add', err), { kind: 'err', ms: 6500 });
  } finally {
    S.saving = false;
    $('#save').classList.remove('busy');
  }
}

// Орлого бүртгэхэд: энэ орлого аль дансанд хэдийг нэмснийг харуулж урамшуулна
function celebrateIncome(row, before, undo) {
  const { amount, source: cat } = row;
  const after = before + amount;
  const d = S.splits[row.id] || {};
  const goal = goalTarget();
  const reached = before < goal && after >= goal;
  const excessNow = before <= goal && after > goal;
  const src = sourceOf(cat);
  celebrate({
    emoji: reached || excessNow ? '🏆' : '💰',
    title: excessNow ? 'Илүүдэлтэй сар боллоо! 🎉' : reached ? `${goalName()} биеллээ! 🏆` : pick(INCOME_CHEERS),
    amount: fmtSigned(amount, 'income'),
    sub: `${src.emoji} ${src.name}${directAccount(row) ? ` · ${ACC[directAccount(row)].emoji} ${ACC[directAccount(row)].to} шууд` : ''} · ${S.me.emoji} ${S.me.name}`,
    lines: ACCOUNTS.filter((a) => d[a.key] > 0).map((a) => [`${a.emoji} ${a.name}`, `+${fmt(d[a.key])}`]),
    foot: after > goal ? `🎁 Энэ сарын илүүдэл ${fmt(after - goal)} — хуримтлал өслөө!`
      : after === goal ? `🏆 Энэ сарын ${goalName()} биелсэн!`
      : `🎯 Зорилт хүртэл ${fmt(goal - after)} үлдлээ — чадна!`,
    button: 'Шилжүүлэх',
    onOk: goTasks,
    undo,
  });
  if (reached || excessNow) confetti();
}

async function undoAdd(kind, row) {
  try {
    await S.store.remove(kind, row, 'undo');
    dropLocal(kind, row.id);
    toast('↩️ Буцаалаа');
    scheduleReload();
  } catch (err) {
    toast(`⚠️ Буцааж чадсангүй: ${err.message}`, { kind: 'err' });
  }
}

function dropLocal(kind, id) {
  const key = LIST[kind];
  S[key] = S[key].filter((r) => r.id !== id);
  recompute();
  renderAll();
}

// ============================================================
// Зурах
// ============================================================
function renderAll() {
  renderBilling();
  renderHomeState();
  renderMonthNav();
  renderSummary();
  renderOverview();
  renderTasks();
  renderCoins();
  renderBreakdown();
  renderTxs();
  renderHistory();
  renderAudit();
  renderMore();
  renderAchievements();
  renderChat();
  updateQuick();
  refreshTicker();
  updateFab();
}

function monthOptions() {
  const cur = currentMonth();
  const months = S.ledger.map((r) => r.month).filter((m) => m <= cur || rowOf(m).income || rowOf(m).spent);
  if (!months.includes(cur)) months.push(cur);
  return [...new Set(months)].sort().reverse();
}

function renderMonthNav() {
  const opts = monthOptions();
  if (!opts.includes(S.month)) S.month = currentMonth();
  $('#month-select').innerHTML = opts.map((m) => `<option value="${m}" ${m === S.month ? 'selected' : ''}>${monthLabel(m)}</option>`).join('');
  const cur = currentMonth();
  const name = monthLabel(S.month, S.month.slice(0, 4) !== cur.slice(0, 4));
  $('#month-name').textContent = name;
  $$('[data-seg-month]').forEach((b) => { b.textContent = S.month === cur ? 'Энэ сар' : name; });
  const i = opts.indexOf(S.month);
  $('#month-prev').disabled = i >= opts.length - 1;
  $('#month-next').disabled = i <= 0;
}

// ---------- 60/20/20 график: дундаас нь шинэ зорилт, тэгээс дахин үсрэхгүй ----------
const ALLOC_MS = 1200;
let allocTween = null;
let allocRaf = 0;

function allocTargets(r) {
  const scale = Math.max(r.income || 0, goalTarget(), 1);
  const out = {};
  for (const a of ACCOUNTS) {
    out[`w:${a.key}`] = (r.alloc[a.key] / scale) * 100;
    out[`n:${a.key}`] = r.alloc[a.key];
  }
  return out;
}

function sameTargets(a, b) {
  if (!a || !b) return false;
  return Object.keys(b).every((k) => Math.abs((a[k] ?? 0) - b[k]) < 0.05);
}

function stopAlloc() {
  if (allocRaf) cancelAnimationFrame(allocRaf);
  allocRaf = 0;
}

function paintAlloc(values) {
  const total = ACCOUNTS.reduce((s, a) => s + (values[`n:${a.key}`] || 0), 0);
  for (const a of ACCOUNTS) {
    const bar = document.querySelector(`#alloc-chart [data-acc="${a.key}"]`);
    const amt = document.querySelector(`#alloc-chart [data-alloc-amt="${a.key}"]`);
    const label = document.querySelector(`#alloc-chart [data-alloc-pct="${a.key}"]`);
    const width = Math.max(0, values[`w:${a.key}`] || 0);
    const amount = Math.round(values[`n:${a.key}`] || 0);
    if (bar) bar.style.width = `${width}%`;
    if (amt) amt.textContent = fmt(amount);
    if (label) label.textContent = `${total > 0 ? Math.round((amount / total) * 100) : ruleFor(S.month, allocRules())[a.key]}%`;
  }
}

function stepAlloc(now) {
  if (!allocTween) { allocRaf = 0; return; }
  if (!motionEnabled() || !(allocTween.duration > 0)) {
    paintAlloc(allocTween.to);
    allocRaf = 0;
    return;
  }
  const elapsed = now - allocTween.t0;
  paintAlloc(sampleTween(allocTween, elapsed));
  if (elapsed < allocTween.duration) allocRaf = requestAnimationFrame(stepAlloc);
  else allocRaf = 0;
}

function kickAlloc() {
  if (!allocRaf) allocRaf = requestAnimationFrame(stepAlloc);
}

function syncAllocTween(targets) {
  const now = performance.now();
  const instant = !motionEnabled();
  if (!allocTween) {
    allocTween = { from: { ...targets }, to: { ...targets }, duration: 0, t0: now };
    return sampleTween(allocTween, 0);
  }
  if (instant) {
    stopAlloc();
    allocTween = { from: { ...targets }, to: { ...targets }, duration: 0, t0: now };
    return targets;
  }
  if (!sameTargets(allocTween.to, targets)) {
    const elapsed = now - allocTween.t0;
    const next = retargetTween({ from: allocTween.from, to: allocTween.to, duration: ALLOC_MS }, targets, elapsed);
    allocTween = { ...next, duration: ALLOC_MS, t0: now };
    kickAlloc();
  } else if (allocTween.duration > 0 && now - allocTween.t0 < allocTween.duration) {
    kickAlloc();
  }
  return sampleTween(allocTween, now - allocTween.t0);
}

// Сарын самбар: орлого ба 4 саяын зорилт, 60/20/20 хуваарилалтын график.
function renderBilling() {
  const b = S.store.billing;
  const text = noticeText(b);
  const note = $('#billing-note');
  if (note) {
    note.hidden = !text;
    note.innerHTML = text ? `${esc(text)} <button type="button" class="linkish" data-renew>Сунгах</button>` : '';
  }
  const row = $('#billing-row');
  if (!row) return;
  row.hidden = !b.enabled;
  if (!b.enabled) return;
  $('#sum-billing').textContent = !b.active ? 'Дууссан' : `${untilLabel(b.paidUntil)} хүртэл`;
  $('#billing-body').innerHTML = `<p class="note">${esc(priceLine(b))} Автоматаар дахин суутгахгүй.</p>
    ${canRenew(b) ? '<button type="button" class="btn primary block" data-renew>1 жилээр сунгах</button>' : '<p class="note">Дуусахаас нэг сарын өмнөөс эндээс сунгана.</p>'}`;
}

function renderHomeState() {
  const empty = noTransactions();
  const box = $('#home-empty');
  if (box) {
    box.hidden = !empty;
    if (empty) {
      const name = esc(S.store.household?.name || 'Өрх');
      box.innerHTML = `
        <div class="home-empty-body">
          <b>${name}</b>
          <p>Гүйлгээ алга. Орлогоо нэмээд эхлээрэй. Апп түүнийг өрхийн хэрэглээ, зорилтот, эрсдэлийн санд хувааж өгнө.</p>
          <button type="button" class="btn primary" data-first-income>Орлого нэмэх</button>
        </div>`;
    }
  }
  const overview = $('#overview');
  const summary = $('#summary');
  const coins = $('.coins-card');
  if (overview) overview.hidden = empty;
  if (summary) summary.hidden = empty;
  if (coins) coins.hidden = empty;
}

function renderSummary() {
  const r = rowOf(S.month);
  const goal = goalTarget();
  const goalPct = pct(r.income, goal);
  const rule = ruleFor(S.month, allocRules());
  const goalText = r.income > goal ? `${fmt(r.excess)} илүү`
    : r.income === goal ? 'Биелсэн'
    : r.income ? `${fmt(goal - r.income)} дутуу` : 'Орлого бүртгээгүй';
  const open = $('#summary details')?.open ? 'open' : '';
  const shown = syncAllocTween(allocTargets(r));
  const totalNow = ACCOUNTS.reduce((s, a) => s + (shown[`n:${a.key}`] || 0), 0);
  const aria = ACCOUNTS.map((a) => `${a.name} ${fmt(r.alloc[a.key])}`).join(', ');
  const extra = r.excess > 0 || SAVING_KEYS.some((k) => r.withdrawn[k]);
  const line = (name, value, cls = '') => `<li><span>${name}</span><b class="num ${cls}">${value}</b></li>`;

  $('#summary').innerHTML = `
    <h2>${monthLabel(S.month, S.month.slice(0, 4) !== currentMonth().slice(0, 4))}</h2>
    <ul class="kv">
      ${line('Орлого', fmt(r.income), 'pos')}
      ${line('Зарлага', fmt(r.spent + r.fundSpent))}
      ${r.fundSpent ? line('Үүнээс хуримтлалаас', fmt(r.fundSpent)) : ''}
      ${r.carryIn ? line('Өмнөх сараас шилжсэн', signed(r.carryIn), r.carryIn < 0 ? 'neg' : '') : ''}
      ${line('Өрхөд үлдсэн', fmt(r.householdLeft), r.householdLeft < 0 ? 'neg' : '')}
    </ul>
    <h3>Орлогын зорилт</h3>
    <div class="bar" role="progressbar" aria-valuenow="${Math.round(goalPct)}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(goalName())}"><i style="width:${goalPct}%"></i></div>
    <div class="between" data-goal="${goal}"><span>${fmt(goal)}</span><span class="${r.income >= goal ? 'pos' : ''}">${goalText}</span></div>

    <div class="alloc" id="alloc-chart" role="img" aria-label="Орлогын хуваарилалт. ${esc(aria)}">
      <h3>Хаашаа хуваарилсан</h3>
      ${shownAccounts(r).map((a) => {
        const amount = Math.round(shown[`n:${a.key}`] || 0);
        const width = Math.max(0, shown[`w:${a.key}`] || 0);
        const share = totalNow > 0 ? Math.round((amount / totalNow) * 100) : rule[a.key];
        return `<div class="alloc-row">
          <div class="alloc-top"><span>${esc(a.name)} <span class="muted" data-alloc-pct="${a.key}">${share}%</span></span><b class="num" data-alloc-amt="${a.key}">${fmt(amount)}</b></div>
          <div class="alloc-track"><i data-acc="${a.key}" style="width:${width}%;background:var(--acc-${a.key})"></i></div>
        </div>`;
      }).join('')}
    </div>

    ${extra ? `<details ${open}>
      <summary>Дэлгэрэнгүй</summary>
      <ul class="kv">
        ${SAVING_KEYS.filter((k) => r.withdrawn[k]).map((k) => line(`${esc(ACC[k].from)} гарсан`, fmtSigned(r.withdrawn[k], 'expense'))).join('')}
        ${r.excess > 0 ? SAVING_KEYS.filter((k) => rule[k]).map((k) => line(`Илүүдлээс ${esc(toLow(ACC[k]))}`, `+${fmt(r.std[k] - Math.floor((goal * rule[k]) / 100))}`)).join('') : ''}
      </ul>
    </details>` : ''}`;
}

// Дээд самбар: өрхийн дансны одоогийн үлдэгдэл (том) + хуримтлал (хураангуй)
function renderOverview() {
  const r = rowOf(S.month);
  const lvl = spendLevel(r.spent, r.available);
  const spentPct = r.available > 0 ? pct(r.spent, r.available) : r.spent ? 100 : 0;
  const past = S.month !== currentMonth();
  const left = r.householdLeft;
  const daily = past ? 0 : dailyAllowance(left, todayISO());

  $('#overview').innerHTML = `
    <small>${left < 0 ? 'Өрхийн данс хэтэрсэн' : past ? `${monthLabel(S.month, false)}ын эцэст өрхөд үлдсэн` : 'Өрхөд үлдсэн'}</small>
    <b class="num ov-left ${left < 0 ? 'neg' : ''}">${fmt(Math.abs(left))}</b>
    ${daily ? `<p class="ov-day">Өдөрт <b class="num">${fmt(daily)}</b> хүртэл зарцуулж болно</p>`
      : left < 0 ? '<p class="ov-day">Дараа сарын мөнгөнөөс хасагдана</p>' : ''}
    <div class="bar ${lvl}" role="progressbar" aria-valuenow="${Math.round(spentPct)}" aria-valuemin="0" aria-valuemax="100" aria-label="Өрхийн зарцуулалт ${Math.round(spentPct)}%"><i style="width:${spentPct}%"></i></div>
    <div class="ov-sub"><span>${fmt(r.spent)} зарцуулсан</span><span>${Math.round(spentPct)}%</span></div>
    <div class="ov-saved">
      ${shownAccounts(r).slice(1).map(({ key: k }) => `<div style="--c:var(--acc-${k})"><small>${esc(ACC[k].name)}</small><b class="num ${r.balances[k] < 0 ? 'neg' : ''}">${fmt(r.balances[k])}</b></div>`).join('')}
    </div>`;
}

// ---------- Хуваарилалтын даалгавар ----------
// Орлого бүрийн хуваарилалтыг данс бүрт шилжүүлэх даалгавар. Шилжүүлээд "Байршуулсан" дарна.
// Хуучин 🏦 хадгаламж, ✈️ аяллын байршуулсан тэмдэглэл 🎯 зорилтот даалгаварт нэгдэнэ.
// Нэгдсэн дансны зөвхөн нэг хэсэг нь байршсан бол үлдсэн дүнгээр даалгавар үлдэнэ.
function incomeTasks(r) {
  const split = S.splits[r.id] || {};
  const rows = S.transfers.filter((t) => t.income_id === r.id);
  return ACCOUNTS.map((a) => {
    const mine = rows.filter((t) => accountKey(t.account) === a.key)
      .sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)));
    const amount = split[a.key] || 0;
    if (!amount && !mine.length) return null;
    const doneSum = mine.reduce((sum, t) => sum + t.amount, 0);
    // Хадгалах түлхүүр: (income_id, account) давтагдахгүй тул нэгдсэн дансны чөлөөтэй хуучин түлхүүрийг ашиглана
    const keys = [a.key, ...Object.keys(MERGED_INTO).filter((k) => MERGED_INTO[k] === a.key)];
    const storeKey = keys.find((k) => !mine.some((t) => t.account === k));
    if (mine.length && (doneSum >= amount || !storeKey)) return { acc: a, amount: doneSum, done: mine.at(-1), rows: mine };
    return { acc: a, amount: amount - doneSum, done: null, partial: doneSum, storeKey };
  }).filter(Boolean);
}

function taskGroups() {
  return inMonth(S.incomes).sort(byNewest).map((r) => {
    const tasks = incomeTasks(r);
    return { r, tasks, left: tasks.filter((t) => !t.done) };
  });
}
const sumOf = (tasks) => tasks.reduce((s, t) => s + t.amount, 0);

// Нүүрэнд зөвхөн дараагийн ганц алхам: аль орлогыг хаашаа шилжүүлэх. Дарахад цонх нээгдэнэ.
function renderTasks() {
  const box = $('#tasks');
  const groups = taskGroups();
  const pending = groups.filter((g) => g.left.length);
  const g = pending.find((x) => x.r.id === S.fresh) || pending[0];
  box.hidden = !groups.length;
  if (!groups.length) box.innerHTML = '';
  else if (g) {
    const src = sourceOf(g.r.source);
    box.innerHTML = `
      <button type="button" class="next-step" data-open-tasks="${g.r.id}">
        <span class="tx-emoji" aria-hidden="true">${src.emoji}</span>
        <span class="tx-main"><b class="tx-title">${esc(src.name)}</b><small class="tx-sub">${fmt(sumOf(g.left))} · ${g.left.length} данс</small></span>
        <span class="go">Шилжүүлэх${pending.length > 1 ? ` <small class="more-n" aria-label="нийт ${pending.length} орлого">${pending.length}</small>` : ''}</span>
      </button>`;
  } else {
    box.innerHTML = `
      <button type="button" class="next-step done" data-open-tasks="${groups[0].r.id}">${icon('check')}<span>Бүх орлого дансандаа байршсан</span></button>`;
  }
  if ($('#task-sheet').open) renderTaskSheet();
}

function openTaskSheet(id) {
  S.taskIncome = id;
  renderTaskSheet();
  const sheet = $('#task-sheet');
  if (!sheet.open) sheet.showModal();
}

let taskHtml = '';
function renderTaskSheet() {
  const groups = taskGroups();
  const g = groups.find((x) => x.r.id === S.taskIncome) || groups[0];
  if (!g) { $('#task-sheet').close(); return; }
  const others = groups.filter((x) => x !== g);
  const n = g.left.length;
  $('#task-title').innerHTML = `${esc(sourceOf(g.r.source).name)} <span class="num">${fmt(g.r.amount)}</span>`;
  const html = `
    <p class="note">${n ? 'Банкны аппаараа шилжүүлээд, болсныг нь тэмдэглэ.' : 'Энэ орлого бүгд дансандаа байршсан.'}</p>
    ${S.transfersMissing ? '<p class="note">Байршуулсан тэмдэглэл одоогоор хадгалагдахгүй.</p>' : ''}
    <ul class="list">${g.tasks.map((t) => taskRow(g.r, t)).join('')}</ul>
    ${n ? `<button type="button" class="save" data-done-all="${g.r.id}" ${S.busy.has(`${g.r.id}:*`) ? 'disabled' : ''}>${n > 1 ? `${n === g.tasks.length ? 'Бүгдийг' : `Үлдсэн ${n} дансыг`} байршуулсан` : 'Байршуулсан'}</button>` : ''}
    ${others.length ? `<h3>Бусад орлого</h3><ul class="list">${others.map((x) => {
      const src = sourceOf(x.r.source);
      return `<li><button type="button" class="next-step" data-open-tasks="${x.r.id}">
        <span class="tx-emoji" aria-hidden="true">${src.emoji}</span>
        <span class="tx-main"><b class="tx-title">${esc(x.r.note || src.name)}</b><small class="tx-sub">${fmt(x.r.amount)} · ${dayName(x.r.date, true)}</small></span>
        <span class="${x.left.length ? 'go' : 'pos'}">${x.left.length ? `${x.left.length} данс үлдсэн` : 'байршсан'}</span></button></li>`;
    }).join('')}</ul>` : ''}`;
  if (html === taskHtml) return; // өөрчлөлтгүй бол дарж буй товчийг солихгүй
  taskHtml = html;
  $('#task-body').innerHTML = html;
}

function taskRow(r, t) {
  const key = `${r.id}:${t.acc.key}`;
  const who = t.done ? adminOf(t.done.created_by) : null;
  return `
    <li class="task ${t.done ? 'done' : ''}" style="--c:var(--acc-${t.acc.key})">
      <div class="tx-main">
        <span class="task-name">${esc(t.acc.name)}</span>
        <button type="button" class="task-amt num" data-copy="${t.amount}" aria-label="${fmt(t.amount)} хуулах">${fmt(t.amount)}${icon('copy')}</button>
        ${t.done ? `<span class="tx-sub">Байршуулсан · ${esc(who.name)} · ${fmtTime(t.done.created_at)}</span>`
          : t.partial ? `<span class="tx-sub">${fmt(t.partial)} аль хэдийн байршсан</span>` : ''}
      </div>
      ${t.done
        ? `<button type="button" class="task-check on" data-undone="${key}" aria-label="${esc(t.acc.name)}: байршуулсныг буцаах">${icon('check')}</button>`
        : `<button type="button" class="task-check" data-done="${key}" aria-label="${esc(t.acc.name)}: байршуулсан гэж тэмдэглэх" ${S.busy.has(key) || S.busy.has(`${r.id}:*`) ? 'disabled' : ''}>${icon('check')}</button>`}
    </li>`;
}

// account хоосон бол тухайн орлогын үлдсэн бүх даалгавар
async function markDone(incomeId, account) {
  const income = S.incomes.find((r) => r.id === incomeId);
  const key = `${incomeId}:${account || '*'}`;
  if (!income || S.busy.has(key)) return;
  const items = incomeTasks(income).filter((t) => !t.done && (!account || t.acc.key === account))
    .map((t) => ({ account: t.storeKey, amount: t.amount }));
  if (!items.length) return;

  S.busy.add(key);
  renderTasks();
  try {
    const rows = await S.store.markDone(income, items);
    S.transfers.push(...rows);
    // Цонхон дотор тэмдэг нь өөрөө харагдана. Энэ орлого дуусахад л хаагаад баяр хүргэнэ.
    const left = incomeTasks(income).filter((t) => !t.done).length;
    if (!left) {
      $('#task-sheet').close();
      toast('🎉 Энэ орлого бүрэн байршлаа!', { undo: () => undoDone(incomeId, rows) });
    }
    if (!left && !reducedMotion) confetti();
    scheduleReload(800);
  } catch (err) {
    toast(`⚠️ ${err.message}`, { kind: 'err', ms: 6000 });
    scheduleReload();
  } finally {
    S.busy.delete(key);
    renderTasks();
    refreshTicker();
  }
}

// rows: transfers мөрүүд, эсвэл дансны түлхүүр (✓ товчноос)
async function undoDone(incomeId, rows) {
  const income = S.incomes.find((r) => r.id === incomeId);
  if (typeof rows === 'string') rows = S.transfers.filter((t) => t.income_id === incomeId && accountKey(t.account) === rows);
  if (!income || !rows.length) return;
  try {
    await S.store.undoDone(income, rows);
    const ids = new Set(rows.map((r) => r.id));
    S.transfers = S.transfers.filter((t) => !ids.has(t.id));
    renderTasks();
    refreshTicker();
    if (!$('#task-sheet').open) toast('↩️ Буцаалаа');
    scheduleReload();
  } catch (err) {
    toast(`⚠️ Буцааж чадсангүй: ${err.message}`, { kind: 'err' });
  }
}

// Банкны апп руу хуулж тавихад: зөвхөн цифр
async function copyAmount(btn) {
  const n = Number(btn.dataset.copy);
  try {
    await navigator.clipboard.writeText(String(n));
    btn.innerHTML = `${fmt(n)}${icon('check')}<small>хууллаа</small>`;
    setTimeout(() => { if (btn.isConnected) btn.innerHTML = `${fmt(n)}${icon('copy')}`; }, 1600);
  } catch { /* clipboard зөвшөөрөлгүй */ }
}

function goTasks() {
  setView('home', false);
  const g = taskGroups().find((x) => x.r.id === S.fresh) || taskGroups()[0];
  if (g) openTaskSheet(g.r.id);
}

function renderCoins() {
  if (S.view !== 'home' || noTransactions()) return; // нуугдсан үед 3D эхлүүлэхгүй
  const host = $('#coins');
  if (!S.coins) {
    S.coins = createCoins3D(host, { reducedMotion }) || 'none';
    if (S.coins === 'none') host.innerHTML = '<div class="coins-fallback">🪙 3D харагдац энэ төхөөрөмж дээр ажиллахгүй байна.<br>Дансны дүн дээр харагдана.</div>';
  }
  $$('#coin-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.coinMode === S.coinMode)));
  if (S.coins === 'none') return;
  const r = rowOf(S.month);
  const val = (k) => (S.coinMode === 'total' ? r.balances[k] : r.alloc[k]);
  const list = shownAccounts(r);
  S.coins.update(list.map((a) => ({ ...a, amount: val(a.key), amountText: list.length > 4 ? fmtShort(val(a.key)) : fmt(val(a.key)) })));
}

// ---------- Гүйлгээ ----------
const inMonth = (rows) => rows.filter((x) => monthKey(x.date) === S.month);
const byNewest = (a, b) => b.date.localeCompare(a.date) || String(b.created_at).localeCompare(String(a.created_at));
const shortDate = (d) => `${d.slice(5, 7)}-${d.slice(8, 10)}`;
const WEEKDAYS = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
/** Өнөөдөр, Өчигдөр, эсвэл "12-р сарын 21, Даваа" (товчоор 12/21) */
function dayName(d, brief = false) {
  if (d === todayISO()) return 'Өнөөдөр';
  if (d === todayISO(new Date(Date.now() - 86_400_000))) return 'Өчигдөр';
  if (brief) return `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  return `${+d.slice(5, 7)}-р сарын ${+d.slice(8, 10)}, ${WEEKDAYS[new Date(`${d}T12:00`).getDay()]}`;
}
/** [төрөл, мөр] хосуудыг өдрөөр нь бүлэглэнэ */
const byDay = (items) => [...new Set(items.map(([, r]) => r.date))]
  .map((d) => `<h3 class="day">${dayName(d)}</h3><ul class="list">${items.filter(([, r]) => r.date === d).map(([k, r]) => txRow(k, r)).join('')}</ul>`).join('');

const byWho = (rows) => inMonth(rows).filter((r) => S.filter === 'all' || r.created_by === S.filter);

function filterBar() {
  if (S.store.admins.length < 2) return '';
  const opts = [['all', 'Бүгд'], ...S.store.admins.map((a) => [a.user_id, `${av(a, 'xs')} ${esc(a.name)}`])];
  return `<div class="filter" role="group" aria-label="Хэн бүртгэсэн">${opts.map(([v, l]) => `<button type="button" data-filter="${v}" aria-pressed="${S.filter === v}">${l}</button>`).join('')}</div>`;
}

function renderBreakdown() {
  const rows = byWho(S.expenses);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const by = EXPENSE_CATEGORIES.map((c) => ({ ...c, sum: rows.filter((r) => r.category === c.key).reduce((s, r) => s + r.amount, 0) }))
    .filter((c) => c.sum > 0).sort((a, b) => b.sum - a.sum);
  const max = Math.max(1, ...by.map((c) => c.sum));
  const theme = getTheme();
  const byAcc = ACCOUNTS.map((a) => ({ ...a, sum: rows.filter((r) => expenseAccount(r) === a.key).reduce((s, r) => s + r.amount, 0) }))
    .filter((a) => a.sum > 0);

  $('#breakdown').innerHTML = `
    <div class="card-head"><h2>Юунд зарцуулсан</h2><b class="num">${fmt(total)}</b></div>
    ${filterBar()}
    ${by.length ? `<div class="cat-rows">${(S.allCats || by.length <= 4 ? by : by.slice(0, 3)).map((c) => `
      <div class="cat-row" style="${categoryStyle(c.key, theme)}">
        <span class="e" aria-hidden="true">${c.emoji}</span>
        <div>
          <div class="top"><span class="name">${esc(c.name)}</span><span class="num">${fmt(c.sum)}</span></div>
          <div class="bar"><i style="width:${(c.sum / max) * 100}%"></i></div>
        </div>
      </div>`).join('')}</div>
      ${by.length > 4 ? `<button type="button" class="linkish" data-all-cats aria-expanded="${S.allCats}">${S.allCats ? 'Хураах' : `Бусад ${by.length - 3} ангилал`}</button>` : ''}
      ${byAcc.length > 1 || byAcc[0]?.key !== 'household' ? `<div class="acc-split">${byAcc.map((a) => `
        <div class="between"><span>${esc(a.from)}</span><span class="num">${fmt(a.sum)}</span></div>`).join('')}</div>` : ''}`
    : '<p class="empty">Энэ сард зарлага алга</p>'}`;
}

function txRow(kind, r) {
  const isExp = kind === 'expense';
  const c = isExp ? categoryOf(r.category) : sourceOf(r.source);
  const a = adminOf(r.created_by);
  const to = isExp ? null : directAccount(r); // нэг дансанд шууд орсон орлого
  const acc = isExp ? expenseAccount(r) : 'household';
  const tag = to ? ACC[to].to : acc === 'household' ? '' : ACC[acc].from;
  const tint = isExp ? ` style="${categoryStyle(r.category, getTheme())}"` : '';
  const sub = [r.note ? esc(c.name) : '', tag ? `<span class="acc-tag" style="--c:var(--acc-${to || acc})">${esc(tag)}</span>` : '', esc(a.name)].filter(Boolean).join(' · ');
  return `
    <li class="tx${r.pending ? ' pending' : ''}"${tint}>
      <span class="tx-emoji${isExp ? ' cat-tint' : ''}" aria-hidden="true">${c.emoji}</span>
      <div class="tx-main">
        <div class="tx-title">${esc(r.note || c.name)}</div>
        <div class="tx-sub">${sub}</div>
      </div>
      <b class="tx-amt num ${isExp ? '' : 'pos'}">${fmtSigned(r.amount, kind)}</b>
      <button type="button" class="del" data-del="${kind}:${r.id}" aria-label="Устгах">${icon('trash')}</button>
    </li>`;
}

function renderTxs() {
  const items = [...byWho(S.expenses).map((r) => ['expense', r]), ...byWho(S.incomes).map((r) => ['income', r])]
    .sort(([, a], [, b]) => byNewest(a, b));
  $('#txs').innerHTML = items.length ? byDay(items) : '<p class="empty">Энэ сард гүйлгээ алга</p>';
}

// ---------- Түүх ----------
// Сар бүр хоёр багана: орлого, зарлага. Багана дарахад доор нь тэр сарын дүн гарна.
function renderHistory() {
  const cur = currentMonth();
  const rows = S.ledger.filter((r) => r.month <= cur || r.income || r.spent);
  const out = (r) => r.spent + r.fundSpent;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.income, out(r))));
  $('#history').innerHTML = rows.length ? `
    <div class="legend" aria-hidden="true"><span style="--c:var(--ok)">Орлого</span><span style="--c:var(--gold-fill)">Зарлага</span></div>
    <div class="months" role="group" aria-label="Сар сонгох">${rows.map((r) => `
      <button type="button" data-month="${r.month}" aria-pressed="${r.month === S.month}" aria-label="${monthLabel(r.month)}: орлого ${fmt(r.income)}, зарлага ${fmt(out(r))}">
        <span class="cols"><i class="in" style="--h:${r.income / max}"></i><i class="out" style="--h:${out(r) / max}"></i></span>${+r.month.slice(5)}
      </button>`).join('')}</div>` : '<p class="empty">Түүх хоосон байна</p>';
  showPickedMonth();
}

function showPickedMonth() {
  const box = $('#history .months');
  const on = box?.querySelector('[aria-pressed="true"]');
  if (on) box.scrollLeft = on.offsetLeft - box.clientWidth + on.offsetWidth * 2;
}

function fmtTime(iso) {
  const d = new Date(iso);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = todayISO(d);
  const today = todayISO();
  if (day === today) return `Өнөөдөр ${hm}`;
  if (day === todayISO(new Date(Date.now() - 86_400_000))) return `Өчигдөр ${hm}`;
  return `${day.slice(0, 4) === today.slice(0, 4) ? '' : `${day.slice(0, 4)}-`}${shortDate(day)} ${hm}`;
}

function renderAudit() {
  const rows = S.audit.slice(0, S.auditLimit);
  const open = $('#audit details')?.open ? 'open' : '';
  $('#audit').innerHTML = `<details ${open}><summary>Хэн юу хийсэн</summary>
    ${rows.length ? `<ul class="list">${rows.map((l) => {
      const a = adminOf(l.user_id);
      return `
        <li class="log">
          <span class="log-who">${av(a, 'md')}</span>
          <div style="min-width:0">
            <div class="log-head"><span><b>${esc(a.name)}</b><span class="act act-${l.action}">${ACTION[l.action]?.[0] || esc(l.action)}</span></span><time datetime="${esc(l.at)}">${fmtTime(l.at)}</time></div>
            <div class="log-text">${esc(l.text)}</div>
          </div>
        </li>`;
    }).join('')}</ul>
    ${S.audit.length > S.auditLimit ? '<button type="button" class="btn block" id="audit-more" style="margin-top:8px">Цааш харах</button>' : ''}`
    : '<p class="empty">Одоогоор үйлдэл алга</p>'}</details>`;
}

// ---------- Бидний амжилтууд ----------
function savedNow() {
  const r = rowOf(currentMonth());
  return SAVING_KEYS.reduce((s, k) => s + r.balances[k], 0);
}

// Орлого/зарлагаас автоматаар тооцох үзүүлэлтүүд
function achStats() {
  const cur = currentMonth();
  const L = S.ledger.filter((r) => r.month <= cur && (r.income || r.spent));
  let streak = 0;
  for (let i = L.length - 1; i >= 0; i--) {
    if (L[i].income >= goalTarget()) streak++;
    else if (L[i].month === cur && streak === 0) continue; // энэ сар дуусаагүй
    else break;
  }
  const saved = savedNow();
  return {
    goal: L.filter((r) => r.income >= goalTarget()).length,
    excess: L.filter((r) => r.excess > 0).length,
    clean: L.filter((r) => r.month < cur && r.available > 0 && r.householdLeft >= 0).length,
    streak,
    saved,
    reached: SAVED_MILESTONES.filter((m) => saved >= m).at(-1),
    next: SAVED_MILESTONES.find((m) => saved < m),
  };
}

// "2026 оны 9-р сарын 30" / энэ жил бол "9-р сарын 30"
function longDate(iso, withYear) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${withYear || y !== new Date().getFullYear() ? `${y} оны ` : ''}${m}-р сарын ${d}`;
}

const sortAch = (list) => [...list].sort((x, y) => y.date.localeCompare(x.date) || String(y.created_at).localeCompare(String(x.created_at)));

function achCard(r, hero) {
  const a = adminOf(r.created_by);
  if (!hero && !r.image_url) {
    return `
    <button type="button" class="ach-row" data-ach-open="${r.id}">
      <span class="tx-emoji" aria-hidden="true">${esc(r.emoji)}</span>
      <span class="tx-main"><b class="tx-title">${esc(r.title)}</b><small class="tx-sub">${longDate(r.date)} · ${esc(a.name)}</small></span>
    </button>`;
  }
  return `
    <button type="button" class="ach ${hero ? 'hero' : ''} ${r.image_url ? '' : 'no-img'}" data-ach-open="${r.id}" aria-label="${esc(r.title)}">
      ${r.image_url
        ? `<img src="${esc(hero ? r.image_url : (r.thumb_url || r.image_url))}" alt="" loading="lazy">`
        : `<svg class="hills" viewBox="0 0 390 200" preserveAspectRatio="none" aria-hidden="true"><path class="hill-back" d="M0 86C34 64 66 34 100 38C138 42 156 22 194 8C236-7 262 38 300 34C338 30 362 46 390 32V200H0Z"/><path class="hill-mid" d="M0 112C58 80 108 100 160 88C222 74 262 102 312 88C346 79 370 86 390 96V200H0Z"/></svg><span class="ach-big" aria-hidden="true">${esc(r.emoji)}</span>`}
      ${r.image_url ? `<span class="ach-emoji" aria-hidden="true">${esc(r.emoji)}</span>` : ''}
      <span class="ach-body">
        <span class="ach-title">${esc(r.title)}</span>
        <span class="ach-meta">${av(a, 'xs')} ${hero ? `${esc(a.name)} · ` : ''}${longDate(r.date)}</span>
      </span>
    </button>`;
}

function renderAchievements() {
  const st = achStats();
  const list = sortAch(S.achievements);
  const tile = (e, v, label) => `<div class="stat ${v ? '' : 'off'}"><b class="num"><span aria-hidden="true">${e}</span> ${v}</b><small>${label}</small></div>`;
  const share = st.next ? pct(st.saved, st.next) : 100;
  $('#achievements').innerHTML = `
    ${st.next ? `
      <div class="milestone">
        <div class="card-head"><h2>${fmtShort(st.next)} хүртэл</h2><b class="num gold">${Math.floor(share)}%</b></div>
        <div class="bar"><i style="width:${share}%"></i></div>
        <small>${fmt(st.saved)} хуримтлуулсан, ${fmt(st.next - st.saved)} үлдлээ</small>
      </div>` : ''}
    <div class="stats">
      ${tile('🔥', st.streak, 'сар дараалан')}
      ${tile('🏆', st.goal, 'зорилт биелсэн')}
      ${tile('🌿', st.clean, 'хэмнэсэн сар')}
    </div>

    ${S.achievementsMissing ? '<p class="note">⚠️ Зураг нэмэх одоогоор боломжгүй.</p>' : ''}
    ${list.length
      ? `<div class="ach-grid">${list.map((r, i) => achCard(r, i === 0)).join('')}</div>`
      : `<button type="button" class="ach-empty" data-ach-add>
          <span>📸</span><b>Эхний амжилтаа нэмээрэй!</b>
          <small>Хадгаламж 1 сая хүрсэн, аялалд явсан, шинэ байранд орсон… зураг, эможитой нь тэмдэглээрэй</small>
        </button>`}`;
}

// ---------- Бүтэн дэлгэцийн харагдац ----------
// Шударч дараагийн/өмнөх, доош шударч хаах, 2 товшиж томруулах, 1 товшиж бичвэрийг нуух.
const VW = { list: [], i: 0, zoom: false, ui: true };

function openViewer(id) {
  VW.list = sortAch(S.achievements);
  VW.i = Math.max(0, VW.list.findIndex((x) => x.id === id));
  VW.ui = true;
  showViewerItem();
  $('#viewer').showModal();
}

function showViewerItem() {
  const r = VW.list[VW.i];
  if (!r) return $('#viewer').close();
  const a = adminOf(r.created_by);
  const n = VW.list.length;
  VW.zoom = false;
  const stage = $('#vw-stage');
  stage.classList.remove('zoomed');
  stage.scrollTo(0, 0);
  stage.innerHTML = r.image_url
    ? `<img src="${esc(r.image_url)}" alt="${esc(r.title)}" draggable="false">`
    : `<div class="vw-emoji">${esc(r.emoji)}</div>`;
  $('#vw-info').innerHTML = `
    <div class="vw-title">${esc(r.emoji)} ${esc(r.title)}</div>
    ${r.note ? `<p class="vw-note">${esc(r.note)}</p>` : ''}
    <div class="vw-meta">${av(a, 'sm')} <span><b>${esc(a.name)}</b> · ${longDate(r.date, true)}</span></div>`;
  $('#vw-count').textContent = n > 1 ? `${VW.i + 1} / ${n}` : '';
  $('#vw-prev').hidden = VW.i === 0;
  $('#vw-next').hidden = VW.i === n - 1;
  const del = $('#vw-del');
  clearTimeout(del._t);
  del.classList.remove('armed');
  del.textContent = '🗑️';
  del.dataset.del = `achievement:${r.id}`;
  $('#viewer').classList.toggle('hide-ui', !VW.ui);
  // Хөрш зургуудыг урьдчилан ачаална
  for (const j of [VW.i - 1, VW.i + 1]) if (VW.list[j]?.image_url) new Image().src = VW.list[j].image_url;
}

function vwGo(d) {
  const j = VW.i + d;
  if (j < 0 || j >= VW.list.length) return;
  VW.i = j;
  showViewerItem();
}

function vwToggleZoom(x, y) {
  const stage = $('#vw-stage');
  const img = stage.querySelector('img');
  if (!img) return;
  if (VW.zoom) {
    VW.zoom = false;
    stage.classList.remove('zoomed');
    img.style.width = '';
    return;
  }
  const rect = img.getBoundingClientRect();
  const fx = Math.min(1, Math.max(0, (x - rect.left) / rect.width));
  const fy = Math.min(1, Math.max(0, (y - rect.top) / rect.height));
  VW.zoom = true;
  stage.classList.add('zoomed');
  img.style.width = `${Math.max(img.naturalWidth, stage.clientWidth * 2.2)}px`;
  stage.scrollLeft = fx * img.offsetWidth - stage.clientWidth / 2;
  stage.scrollTop = fy * img.offsetHeight - stage.clientHeight / 2;
}

function wireViewer() {
  const vw = $('#viewer');
  const stage = $('#vw-stage');
  $('#vw-close').addEventListener('click', () => vw.close());
  $('#vw-prev').addEventListener('click', () => vwGo(-1));
  $('#vw-next').addEventListener('click', () => vwGo(1));
  vw.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') vwGo(-1);
    if (e.key === 'ArrowRight') vwGo(1);
  });

  let sx = 0, sy = 0, lastTap = 0, tapTimer = 0;
  stage.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
  stage.addEventListener('pointerup', (e) => {
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!VW.zoom && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return vwGo(dx < 0 ? 1 : -1);
    if (!VW.zoom && dy > 90 && dy > Math.abs(dx)) return vw.close();
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) return;
    const now = Date.now();
    if (now - lastTap < 300) {
      clearTimeout(tapTimer);
      lastTap = 0;
      vwToggleZoom(e.clientX, e.clientY);
    } else {
      lastTap = now;
      tapTimer = setTimeout(() => {
        VW.ui = !VW.ui;
        vw.classList.toggle('hide-ui', !VW.ui);
      }, 300);
    }
  });
}

function openAchSheet() {
  if (S.achievementsMissing) {
    toast('⚠️ Зураг нэмэх одоогоор боломжгүй.', { kind: 'err', ms: 6000 });
    return;
  }
  S.ach = { emoji: '🏆', images: null };
  $('#ach-title').value = '';
  $('#ach-note').value = '';
  $('#ach-date').value = todayISO();
  $('#ach-file').value = '';
  setAchPreview(null);
  $('#ach-emojis').innerHTML = ACH_EMOJIS.map((e) => `<button type="button" data-ach-emoji="${e}" aria-pressed="${e === S.ach.emoji}">${e}</button>`).join('');
  $('#ach-sheet').showModal();
}

function setAchPreview(url) {
  const img = $('#ach-preview');
  if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
  img.hidden = !url;
  $('#photo-pick .ph-empty').hidden = !!url;
  if (url) img.src = url; else img.removeAttribute('src');
}

function wireAchievements() {
  const sheet = $('#ach-sheet');
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet || e.target.closest('[data-close]')) sheet.close();
    const b = e.target.closest('[data-ach-emoji]');
    if (b) {
      S.ach.emoji = b.dataset.achEmoji;
      $$('#ach-emojis button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }
  });

  $('#ach-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const pickEl = $('#photo-pick');
    pickEl.classList.add('busy');
    S.ach.pending = (async () => {
      try {
        // Нэг стандарт: бүтэн + жижиг хувилбар. Демо горимд localStorage багтаах тул жижиг.
        S.ach.images = await achievementImages(f, S.store.mode === 'demo'
          ? { full: { max: 1024, quality: 0.72 }, thumb: { w: 360, h: 450, quality: 0.7 } } : {});
        setAchPreview(URL.createObjectURL(S.ach.images.full));
      } catch (err) {
        S.ach.images = null;
        toast(`⚠️ ${err.message}`, { kind: 'err' });
      } finally {
        pickEl.classList.remove('busy');
      }
    })();
  });

  $('#ach-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('#ach-title').value.trim();
    if (!title) { shake($('#ach-title')); $('#ach-title').focus(); return; }
    const btn = $('#ach-save');
    btn.classList.add('busy');
    btn.textContent = '⏳ Хадгалж байна…';
    try {
      await S.ach.pending; // зураг боловсруулж дуусахыг хүлээнэ
      if (S.ach.images) btn.textContent = '⏳ Зураг илгээж байна…';
      const row = await S.store.addAchievement({
        date: $('#ach-date').value || todayISO(), title: title.slice(0, 120),
        emoji: S.ach.emoji, note: $('#ach-note').value.trim().slice(0, 300),
      }, S.ach.images);
      S.achievements.unshift(row);
      sheet.close();
      renderAchievements();
      refreshTicker();
      celebrate({
        emoji: row.emoji, title: row.title, sub: `Амжилт нэмэгдлээ! 🌟 · ${S.me.emoji} ${S.me.name}`,
        image: row.image_url, foot: 'Хамтдаа бүтээсэн амжилт бүр чухал 💑',
        rain: [row.emoji, '✨', '🎉', '🌟'], button: 'Хамтдаа урагшаа! 🙌',
      });
      confetti();
      scheduleReload(1500);
    } catch (err) {
      toast(`⚠️ ${err.message}`, { kind: 'err', ms: 6000 });
    } finally {
      btn.classList.remove('busy');
      btn.textContent = '✨ Амжилт хадгалах';
    }
  });

  wireViewer();
}

// ---------- Push мэдэгдэл ----------
const NOTIF_TEXT = {
  on: ['🔔 Асаалттай', 'Нөгөө хүн бүртгэл хийхэд энэ утсанд мэдэгдэл ирнэ.'],
  off: ['🔕 Унтраалттай', 'Асаавал нөгөө хүн орлого, зарлага, амжилт нэмэхэд мэдэгдэл ирнэ.'],
  denied: ['🚫 Хориглогдсон', 'Утасны тохиргоо → хөтөч/апп → Мэдэгдэл хэсгээс зөвшөөрнө үү.'],
  'ios-install': ['📲 Эхлээд апп болгон суулгана', 'iPhone дээр Safari → Хуваалцах (⬆️) → “Нүүр дэлгэцэнд нэмэх” хийгээд, нүүр дэлгэцээс нээж асаана (iOS 16.4+).'],
  unsupported: ['⚠️ Дэмжигдэхгүй', 'Энэ хөтөч push мэдэгдэл дэмжихгүй байна. Chrome эсвэл Safari ашиглана уу.'],
  'no-key': ['⚠️ Тохируулаагүй', 'Мэдэгдэл одоогоор идэвхгүй.'],
};

async function renderNotif() {
  const box = $('#notif-card');
  if (!box) return;
  const st = S.store.mode === 'demo' ? 'demo' : await pushState();
  const [label, note] = st === 'demo' ? ['Мэдэгдэл унтраалттай', 'Энэ горимд мэдэгдэл ирэхгүй.'] : NOTIF_TEXT[st];
  $('#sum-notif').textContent = label.replace(EMOJI_HEAD, '');
  box.innerHTML = `
    <div class="notif-row"><b>${label}</b></div>
    <p class="note">${note}</p>
    <div class="btn-row">
      ${st === 'off' ? '<button type="button" class="btn primary block" id="push-on">Мэдэгдэл асаах</button>' : ''}
      ${st === 'on' ? '<button type="button" class="btn" id="push-test" style="flex:1">Туршиж үзэх</button><button type="button" class="btn" id="push-off">Унтраах</button>' : ''}
    </div>`;
}

async function pushAction(fn, okMsg) {
  try {
    await fn();
    if (okMsg) toast(okMsg);
  } catch (err) {
    toast(`⚠️ ${err.message}`, { kind: 'err', ms: 6500 });
  }
  renderNotif();
}

// ---------- Хөгжим ----------
function renderMusic() {
  const on = musicOn();
  const song = currentSong();
  const playing = musicPlaying();
  const waiting = on && !playing; // дуугүй тоглож байна эсвэл ачаалж байна → хүрэхэд дуу гарна
  const mini = $('#yt-mini');
  const down = on && musicUnavailable(); // YouTube ачаалагдаагүй
  const stage = $('#yt-stage');
  if (stage) stage.hidden = document.body.dataset.view !== 'more' || !on || down;
  mini.classList.toggle('off', !on || down);
  mini.classList.toggle('wait', waiting && !down);
  mini.querySelector('.yt-badge').innerHTML = icon(down ? 'warn' : !on ? 'mute' : waiting ? 'volume' : 'next');
  const btn = $('#music-btn');
  btn.title = !on ? 'Хөгжим асаах' : waiting ? 'Дарж дууг гаргах' : `${song.title} · дарвал дараагийн дуу`;
  btn.setAttribute('aria-label', btn.title);

  const box = $('#music-card');
  if (!box || !S.me) return;
  $('#sum-music').textContent = !on ? 'Унтраалттай' : musicMoodPref() === 'auto' ? 'Цагаар солигдоно' : MOODS.find((m) => m.key === musicMoodPref())?.name || '';
  const vol = Math.round(musicVolume() * 100);
  // Гулсуулж/бичиж байх үед дахин зурахгүй (хуруу, бичвэр алдагдана)
  if (box.contains(document.activeElement) && ['range', 'url'].includes(document.activeElement.type)) return;
  const pref = musicMoodPref();
  const mood = MOODS.find((m) => m.key === currentMood());
  const linksOpen = $('#music-card details')?.open ? 'open' : '';
  const status = !on ? 'Унтраалттай'
    : musicUnavailable() ? 'YouTube ачаалагдсангүй. Интернэтээ шалгана уу.'
    : playing ? esc(song.title)
    : 'Дэлгэц дээр хүрэхэд дуу гарна';
  box.innerHTML = `
    <div class="music-now"><b>${status}</b>${on ? `<small>${mood.name}</small>` : ''}</div>
    ${on ? `
    <div class="mood-pick" role="radiogroup" aria-label="Уур амьсгал">
      <button type="button" role="radio" data-music-mood="auto" aria-checked="${pref === 'auto'}">Цагаар</button>
      ${MOODS.map((m) => `<button type="button" role="radio" data-music-mood="${m.key}" aria-checked="${pref === m.key}">${m.name.split(' ·')[0]}</button>`).join('')}
    </div>
    <label class="vol-row">
      ${icon('volume')}
      <input type="range" id="music-vol" min="0" max="100" step="5" value="${vol}" aria-label="Дууны хэмжээ">
    </label>
    <details ${linksOpen}>
      <summary>Өөрсдийн YouTube жагсаалт</summary>
      <div class="yt-links">
        ${MOODS.map((m) => `<label>${m.name}
          <input type="url" inputmode="url" data-yt-link="${m.key}" value="${esc(customLink(m.key))}" placeholder="Хоосон бол алдартай дуунууд" autocomplete="off">
        </label>`).join('')}
      </div>
      <p class="note">YouTube playlist эсвэл видеоны холбоосыг хуулж тавина (хэд хэдэн видеог зайгаар). Энэ утсанд хадгалагдана.</p>
    </details>` : ''}
    <div class="btn-row">
      ${on ? '<button type="button" class="btn" id="music-next" style="flex:1">Дараагийн дуу</button>' : ''}
      <button type="button" class="btn ${on ? '' : 'primary block'}" id="music-toggle">${on ? 'Унтраах' : 'Хөгжим асаах'}</button>
    </div>
    <p class="note">“Цагаар” сонговол өглөө, өдөр, үдэш, шөнөөр дуу нь солигдоно. Дээд мөрний товчоор дараагийн дууг тоглуулна.</p>`;
}

function playNext() {
  if (nextSong()) toast('⏭️ Дараагийн дуу', { ms: 1500 });
}

// ---------- Орлогын төрөл (нэр, хуваарилалт) ----------

function renderIncomeTypes() {
  const box = $('#income-types');
  if (!box) return;
  box.innerHTML = `
    <h3>Орлогын төрөл</h3>
    <p class="note">Төрөл бүрийг өөрийн хувиар хувааж болно. Зөвхөн цаашид бүртгэх орлогод үйлчилнэ.</p>
    ${S.incomeTypesMissing ? '<p class="note">Орлогын төрөл одоогоор засагдахгүй.</p>' : ''}
    <ul class="list">
      ${activeOf(INCOME_SOURCES).map((s) => {
        const t = S.incomeTypes.find((x) => x.key === s.key);
        const who = t?.updated_by ? adminOf(t.updated_by) : null;
        return `
        <li class="tx">
          <span class="tx-emoji">${s.emoji}</span>
          <div class="tx-main">
            <div class="tx-title">${esc(s.name)}</div>
            <div class="tx-sub">${s.alloc ? allocLabel(s.alloc) : 'Ерөнхий дүрмээр'}${who ? `<br>${av(who, 'xs')} ${esc(who.name)} · ${fmtTime(t.updated_at)}` : ''}</div>
          </div>
          <button type="button" class="btn small" data-edit-type="${s.key}">Засах</button>
        </li>`;
      }).join('')}
    </ul>
    <button type="button" class="btn block" data-new-item="source">Орлогын төрөл нэмэх</button>
    ${removedList('source', INCOME_SOURCES)}`;
}

// ---------- Өрхийн өөрөө нэмсэн данс, төрөл ----------
const itemsReady = () => {
  if (!S.itemsMissing) return true;
  toast('Нэмэх тохиргоо серверт хараахан нэмэгдээгүй байна.', { kind: 'err', ms: 6000 });
  return false;
};

/** Хассан зүйлс: сэргээж болно */
function removedList(kind, list) {
  const gone = list.filter((x) => x.archived);
  return gone.length ? `<details><summary>Хассан (${gone.length})</summary><ul class="list">${gone.map((x) => `
    <li class="tx"><span class="tx-emoji" aria-hidden="true">${x.emoji}</span><div class="tx-main"><div class="tx-title">${esc(x.name)}</div></div>
      <button type="button" class="btn small" data-restore-item="${kind}:${x.key}">Сэргээх</button></li>`).join('')}</ul></details>` : '';
}

function renderItems() {
  const cats = activeOf(EXPENSE_CATEGORIES);
  const theme = getTheme();
  $('#sum-items').textContent = `${cats.length} зарлага · ${activeOf(INCOME_SOURCES).length} орлого`;
  $('#my-cats').innerHTML = `
    <h3>Зарлагын төрөл</h3>
    ${cats.some((c) => c.custom) ? '<p class="note">Өөрийн нэмсэн төрөл дээрээ дарж засна.</p>' : ''}
    <div class="cats">${cats.map((c) => {
      const inner = `<span class="e" aria-hidden="true">${c.emoji}</span>${esc(c.short || c.name)}`;
      const tint = `style="${categoryStyle(c.key, theme)}"`;
      return c.custom ? `<button type="button" class="cat" data-edit-item="category:${c.key}" ${tint}>${inner}</button>` : `<div class="cat" ${tint}>${inner}</div>`;
    }).join('')}${newItemTile('category', cats.length % 4 === 0)}</div>
    ${removedList('category', EXPENSE_CATEGORIES)}`;
}

// pick: бүртгэлийн маягтаас нээсэн бол хадгалмагц тэр төрлийг сонгоно
function openNewItem(kind, pick = false) {
  if (!itemsReady()) return;
  const full = roomError(kind);
  if (full) { toast(full, { kind: 'info', ms: 5000 }); return; }
  if (kind === 'source') { openTypeSheet(null, pick); return; }
  openItemSheet({ kind, key: newItemKey(), name: '', emoji: ITEM_ICONS[kind][0], isNew: true, pick });
}

function openItemSheet(edit) {
  S.itemEdit = edit;
  $('#item-title').textContent = ITEM_TEXT[edit.kind][edit.isNew ? 'add' : 'edit'];
  $('#item-name').value = edit.name;
  $('#item-name').placeholder = ITEM_TEXT[edit.kind].hint;
  $('#item-error').textContent = '';
  $('#item-remove').hidden = !!edit.isNew;
  $('#item-note').textContent = edit.kind === 'account' && edit.isNew ? 'Хуримтлалын данс болно. Орлогоос хэдэн хувь орохыг дараагийн алхамд тохируулна.' : '';
  renderItemIcons();
  $('#item-sheet').showModal();
}

function renderItemIcons() {
  const e = S.itemEdit;
  const icons = [...new Set([...ITEM_ICONS[e.kind], e.emoji])];
  $('#item-icons').innerHTML = icons.map((x) => `<button type="button" data-item-icon="${x}" aria-pressed="${x === e.emoji}">${x}</button>`).join('');
}

/** Серверт хадгалаад дэлгэцийг шууд шинэчилнэ */
async function storeItem(kind, fields, isNew = false) {
  if (kind === 'source') {
    const row = await S.store.saveIncomeType(fields);
    S.incomeTypes = [...S.incomeTypes.filter((x) => x.key !== row.key), row];
  } else {
    const row = await S.store.saveItem({ kind, ...fields }, isNew);
    S.items = [...S.items.filter((x) => x.key !== row.key), row];
  }
  applyTypes();
  recompute();
  renderAll();
  scheduleReload(800);
}

async function saveItemSheet() {
  const e = S.itemEdit;
  const name = cleanName($('#item-name').value);
  const bad = itemError(e.kind, { key: e.key, name });
  $('#item-error').textContent = bad || '';
  if (bad) { shake($('#item-name')); return; }
  const btn = $('#item-save');
  if (btn.classList.contains('busy')) return;
  btn.classList.add('busy');
  try {
    await storeItem(e.kind, { key: e.key, name, emoji: e.emoji, archived: false }, e.isNew);
    $('#item-sheet').close();
    if (e.pick) { S.q.cat = e.key; updateQuick(); return; } // маягт дээр сонгогдсон нь харагдана
    if (e.kind === 'account' && $('#type-sheet').open) {
      Object.assign(S.typeEdit, { fresh: e.key, pct: { ...S.typeEdit.pct, [e.key]: 0 } });
      renderTypeSheet();
      return;
    }
    if (e.kind === 'account' && e.isNew && canManageHousehold() && !S.store.allocRulesMissing) { openRuleSheet(e.key); return; }
    toast(`${e.emoji} ${name} ${e.isNew ? 'нэмлээ' : 'хадгаллаа'}`);
  } catch (err) {
    $('#item-error').textContent = `Хадгалж чадсангүй: ${err.message}`;
  } finally {
    btn.classList.remove('busy');
  }
}

/** Хасах, сэргээх. Мөр устахгүй тул хуучин гүйлгээ нэр, icon-оо хадгална. */
async function archiveItem(kind, key, archived) {
  const list = { account: ACCOUNTS, category: EXPENSE_CATEGORIES, source: INCOME_SOURCES }[kind];
  const it = list.find((x) => x.key === key);
  const bad = archived
    ? kind === 'account' && archiveAccountError(key, { balance: rowOf(currentMonth()).balances[key], rules: allocRules(), month: currentMonth() })
    : roomError(kind) || itemError(kind, it);
  if (bad) return bad;
  try {
    await storeItem(kind, { key, name: it.name, emoji: it.emoji, archived, ...(kind === 'source' ? { alloc: it.alloc } : {}) });
  } catch (err) {
    return `Хадгалж чадсангүй: ${err.message}`;
  }
  if (archived && S.q.cat === key) { S.q.cat = null; updateQuick(); }
  if (archived && S.q.acc === key) { S.q.acc = S.q.kind === 'income' ? 'split' : 'household'; updateQuick(); }
  toast(`${it.emoji} ${it.name} ${archived ? 'хаслаа. Хуучин гүйлгээ хэвээр.' : 'сэргээлээ'}`, archived ? {
    undo: async () => { const e = await archiveItem(kind, key, false); if (e) toast(e, { kind: 'err', ms: 6000 }); },
  } : {});
  return null;
}

function wireItems() {
  const sheet = $('#item-sheet');
  sheet.addEventListener('click', async (ev) => {
    if (ev.target === sheet || ev.target.closest('[data-close]')) { sheet.close(); return; }
    const ic = ev.target.closest('[data-item-icon]');
    if (ic) {
      S.itemEdit.emoji = ic.dataset.itemIcon;
      $$('#item-icons button').forEach((b) => b.setAttribute('aria-pressed', String(b === ic)));
      return;
    }
    if (ev.target.closest('#item-remove')) {
      const { kind, key } = S.itemEdit;
      const bad = await archiveItem(kind, key, true);
      if (bad) $('#item-error').textContent = bad;
      else sheet.close();
    }
  });
  $('#item-form').addEventListener('submit', (ev) => { ev.preventDefault(); saveItemSheet(); });
  $('.view[data-view="more"]').addEventListener('click', async (ev) => {
    const add = ev.target.closest('[data-new-item]');
    if (add) { openNewItem(add.dataset.newItem); return; }
    const edit = ev.target.closest('[data-edit-item]');
    if (edit) {
      const [kind, key] = edit.dataset.editItem.split(':');
      const it = (kind === 'account' ? ACCOUNTS : EXPENSE_CATEGORIES).find((x) => x.key === key);
      openItemSheet({ kind, key, name: it.name, emoji: it.emoji });
      return;
    }
    const back = ev.target.closest('[data-restore-item]');
    if (back) {
      const bad = await archiveItem(...back.dataset.restoreItem.split(':'), false);
      if (bad) toast(bad, { kind: 'err', ms: 6000 });
    }
  });
}

// key = null: шинэ төрөл
function openTypeSheet(key, pick = false) {
  if (S.incomeTypesMissing) {
    toast('Орлогын төрөл одоогоор засагдахгүй.', { kind: 'err', ms: 6000 });
    return;
  }
  const s = key ? sourceOf(key) : { name: '', emoji: ITEM_ICONS.source[3], alloc: null };
  S.typeEdit = {
    key: key || newItemKey(), isNew: !key, pick, emoji: s.emoji, custom: !!s.alloc,
    pct: { ...(s.alloc || ruleFor(currentMonth(), allocRules())) },
  };
  $('#type-name').value = s.name;
  $('#type-name').placeholder = DEFAULT_SOURCES[key]?.name || ITEM_TEXT.source.hint;
  renderTypeSheet();
  $('#type-sheet').showModal();
}

// Ерөнхий хувь: төрөл засахтай нэг цонх, зөвхөн хувь ба хэзээнээс мөрдөхийг асууна
function openRuleSheet(fresh = null) {
  if (!canManageHousehold()) { toast('Өрхийн эзэн эсвэл админ өөрчилнө.', { kind: 'info' }); return; }
  if (S.store.allocRulesMissing) {
    toast('Хувь өөрчлөх тохиргоо серверт хараахан нэмэгдээгүй байна.', { kind: 'err', ms: 6000 });
    return;
  }
  const cur = currentMonth();
  // Энэ сард аль хэдийн банкаар шилжүүлсэн бол дүн нь зөрөхөөс сэргийлж дараа сараас санал болгоно
  const moved = S.incomes.some((r) => monthKey(r.date) === cur && !r.alloc && S.transfers.some((t) => t.income_id === r.id));
  S.typeEdit = { rule: true, fresh, custom: true, when: moved ? 'next' : 'now', moved, pct: { ...ruleFor(cur, allocRules()) } };
  renderTypeSheet();
  $('#type-sheet').showModal();
}

function typeTotal() {
  return ACCOUNTS.reduce((t, a) => t + (Number(S.typeEdit.pct[a.key]) || 0), 0);
}

// Хувийн оролтод бичиж байх үед дахин зурахгүй — зөвхөн нийлбэр, жишээг шинэчилнэ
function renderTypeTotals() {
  const e = S.typeEdit;
  const total = typeTotal();
  const ok = !e.custom || total === 100;
  const tl = $('#type-total');
  if (tl) {
    tl.className = `type-total ${total === 100 ? 'ok' : 'bad'}`;
    tl.textContent = total === 100 ? 'Нийт 100% ✅' : `Нийт ${total}% — 100 болгоно уу`;
  }
  const ex = $('#type-example');
  if (ex && e.rule) {
    const goal = goalTarget();
    ex.textContent = ok ? `Сард ${goalShort()} орвол: ${ACCOUNTS.filter((a) => e.pct[a.key]).map((a) => `${a.short} ${fmt((goal * e.pct[a.key]) / 100)}`).join(' · ')}` : '';
  } else if (ex) {
    const a = e.custom && total === 100 ? cleanAlloc(e.pct) : null;
    const sp = a ? splitByPct(500_000, a) : null;
    ex.textContent = sp
      ? `500,000₮ → ${ACCOUNTS.filter((x) => sp[x.key]).map((x) => `${x.emoji} ${fmt(sp[x.key])}`).join(' · ')}`
      : e.custom ? '' : allocLabel(ruleFor(currentMonth(), allocRules()));
  }
  const btn = $('#type-save');
  btn.disabled = !ok;
  btn.classList.toggle('idle', !ok);
}

function renderTypeSheet() {
  const e = S.typeEdit;
  $('#type-sheet-title').textContent = e.rule ? 'Хуваарилалтын хувь' : ITEM_TEXT.source[e.isNew ? 'add' : 'edit'];
  $('#rule-lead').textContent = e.fresh ? `“${ACC[e.fresh].name}” нэмэгдлээ. Орлогоос хэдэн хувь орох вэ? Нийт 100 байхаар нөгөөгөөс нь хасна. Дараа ч тохируулж болно.`
    : 'Сарын орлого зорилт хүртэл ийм хувиар хуваагдана.';
  $('#rule-add').hidden = !e.rule || !!e.fresh;
  $('#type-remove').hidden = e.rule || e.isNew || !isCustomKey(e.key);
  $('#type-error').textContent = '';
  ['#type-name', '#type-emojis', '#type-mode'].forEach((q) => { $(q).hidden = !!e.rule; });
  ['#rule-lead', '#rule-when'].forEach((q) => { $(q).hidden = !e.rule; });
  $$('#rule-when button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ruleWhen === e.when)));
  $('#type-note').textContent = !e.rule ? 'Зөвхөн цаашид бүртгэх орлогод үйлчилнэ.'
    : e.when === 'next' ? `${monthLabel(addMonths(currentMonth(), 1), false)}аас мөрдөнө. Энэ сар хэвээр.`
    : e.moved ? 'Энэ сард зарим орлогоо шилжүүлчихсэн байна. Одоо өөрчилбөл дүн нь зөрж магадгүй.'
    : 'Энэ сарын орлого шинэ хувиар дахин хуваагдана. Өнгөрсөн сарууд хэвээр.';
  if (!e.rule) $('#type-emojis').innerHTML = ITEM_ICONS.source.map((x) => `<button type="button" data-type-emoji="${x}" aria-pressed="${x === e.emoji}">${x}</button>`).join('');
  $$('#type-mode button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.typeMode === 'custom') === e.custom)));
  $('#type-pcts').hidden = !e.custom;
  $('#type-pcts').innerHTML = e.custom ? ACCOUNTS.filter((a) => !a.archived || e.pct[a.key]).map((a) => `
    <div class="pct-row" style="--c:${a.color}">
      <span class="pct-name">${a.emoji} ${esc(a.name)}</span>
      <button type="button" class="pct-step" data-pct-step="${a.key}:-5" aria-label="${esc(a.name)} −5%">−</button>
      <label class="pct-in"><input type="number" inputmode="numeric" min="0" max="100" step="1" data-pct="${a.key}" value="${e.pct[a.key] ?? 0}" aria-label="${esc(a.name)} хувь"><span>%</span></label>
      <button type="button" class="pct-step" data-pct-step="${a.key}:5" aria-label="${esc(a.name)} +5%">+</button>
    </div>`).join('') + '<div id="type-total" class="type-total"></div>' : '';
  renderTypeTotals();
}

async function saveRule() {
  const e = S.typeEdit;
  const alloc = cleanAlloc(e.pct);
  if (!alloc) { shake($('#type-pcts')); return; }
  const btn = $('#type-save');
  btn.classList.add('busy');
  try {
    await S.store.saveAllocRule({ from: e.when === 'next' ? addMonths(currentMonth(), 1) : currentMonth(), alloc });
    $('#type-sheet').close();
    recompute();
    renderAll();
    updateQuick();
    // Маягт дээр шинэ хуваалт шууд харагддаг тул давхар мэдэгдэхгүй
    if (!document.body.classList.contains('entry') || e.when === 'next') toast(`Хувь хадгаллаа: ${allocLabel(alloc)}${e.when === 'next' ? ' · дараа сараас' : ''}`);
    scheduleReload(800);
  } catch (err) {
    toast(`⚠️ Хадгалж чадсангүй: ${err.message}`, { kind: 'err', ms: 6000 });
  } finally {
    btn.classList.remove('busy');
  }
}

function wireIncomeTypes() {
  const sheet = $('#type-sheet');
  sheet.addEventListener('click', (ev) => {
    if (ev.target === sheet || ev.target.closest('[data-close]')) { sheet.close(); return; }
    const e = S.typeEdit;
    const em = ev.target.closest('[data-type-emoji]');
    if (em) { e.emoji = em.dataset.typeEmoji; renderTypeSheet(); return; }
    const md = ev.target.closest('[data-type-mode]');
    if (md) { e.custom = md.dataset.typeMode === 'custom'; renderTypeSheet(); return; }
    if (ev.target.closest('#rule-add')) { openNewItem('account'); return; } // дээр нь нээгдэнэ: бичсэн хувь алдагдахгүй
    if (ev.target.closest('#type-remove')) {
      archiveItem('source', e.key, true).then((bad) => { if (bad) $('#type-error').textContent = bad; else sheet.close(); });
      return;
    }
    const wh = ev.target.closest('[data-rule-when]');
    if (wh) { e.when = wh.dataset.ruleWhen; renderTypeSheet(); return; }
    const st = ev.target.closest('[data-pct-step]');
    if (st) {
      const [k, d] = st.dataset.pctStep.split(':');
      e.pct[k] = Math.max(0, Math.min(100, (Number(e.pct[k]) || 0) + Number(d)));
      $(`[data-pct="${k}"]`).value = e.pct[k];
      renderTypeTotals();
    }
  });
  sheet.addEventListener('input', (ev) => {
    const k = ev.target.dataset?.pct;
    if (!k) return;
    S.typeEdit.pct[k] = Math.max(0, Math.min(100, Math.trunc(Number(ev.target.value) || 0)));
    renderTypeTotals();
  });

  $('#type-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const e = S.typeEdit;
    if (e.rule) return saveRule();
    const name = cleanName($('#type-name').value) || DEFAULT_SOURCES[e.key]?.name || '';
    const bad = isCustomKey(e.key) && itemError('source', { key: e.key, name });
    $('#type-error').textContent = bad || '';
    if (bad) { shake($('#type-name')); return; }
    const alloc = e.custom ? cleanAlloc(e.pct) : null;
    if (e.custom && !alloc) { shake($('#type-pcts')); return; }
    const btn = $('#type-save');
    btn.classList.add('busy');
    try {
      await storeItem('source', { key: e.key, name, emoji: e.emoji, alloc });
      sheet.close();
      if (e.pick) { S.q.cat = e.key; updateQuick(); return; }
      toast(`${e.emoji} ${name} хадгаллаа · ${allocLabel(alloc)}`);
    } catch (err) {
      toast(`⚠️ Хадгалж чадсангүй: ${err.message}`, { kind: 'err', ms: 6000 });
    } finally {
      btn.classList.remove('busy');
    }
  });
}

// ---------- Бусад ----------
/** Анхны 3 данс үргэлж, нэмсэн данс хувьтай бол */
const ruleAccounts = (rule) => ACCOUNTS.filter((a) => !a.custom || rule[a.key]);

function renderMore() {
  const demo = S.store.mode === 'demo';
  const dataCard = $('#data-card');
  if (dataCard) dataCard.innerHTML = renderDataSettings({ demo });
  const names = (S.store.admins || []).map((a) => a.name).filter(Boolean).join(', ');
  $('#me-av').innerHTML = av(S.me, 'xl');
  $('#me-name').textContent = S.me.name;
  $('#me-sub').textContent = [S.store.household?.name, names].filter(Boolean).join(' · ');
  $('#profile').innerHTML = `
    <input type="file" id="avatar-file" accept="image/*" hidden>
    <div class="btn-row">
      <label class="btn" for="avatar-file">${icon('camera')} Зураг солих</label>
      ${S.me.avatar_url ? '<button type="button" class="btn" id="avatar-remove">Арилгах</button>' : ''}
      <button type="button" class="btn" id="logout">${icon('logout')} Гарах</button>
    </div>`;
  $('#invite').hidden = demo;
  S.invite = demo ? null : loadSentInvite(S.store.householdId, (S.store.admins || []).length);
  $('#invite').innerHTML = S.invite ? `
    <p class="note">Урилга бэлэн. Линкийг нээгээд бүртгүүлэхэд таны өрхөд шууд нэгдэнэ. ${longDate(S.invite.expires_at.slice(0, 10))} хүртэл, нэг хүнд хүчинтэй.</p>
    <p class="invite-code" id="invite-code">${esc(S.invite.code)}</p>
    <div class="btn-row"><button type="button" class="btn primary" id="invite-share">Урилга явуулах</button><button type="button" class="btn" id="invite-copy">Код хуулах</button></div>
    <button type="button" class="linkish" id="invite-create">Өөр хүнд шинэ код</button>`
    : '<button type="button" class="btn block" id="invite-create">Гэр бүлийн хүн урих</button>';

  renderNotif();
  renderMusic();
  renderItems();
  renderIncomeTypes();

  const goal = goalTarget();
  const manage = canManageHousehold();
  const cur = currentMonth();
  const rule = ruleFor(cur, allocRules());
  const soon = cleanRules(allocRules()).find((r) => r.from > cur);
  $('#sum-rules').textContent = `${ruleAccounts(rule).map((a) => rule[a.key]).join(' / ')} · зорилт ${goalShort()}`;
  $('#rules').innerHTML = `
    <form id="goal-form" class="goal-form">
      <label for="goal-target">Сарын орлогын зорилт</label>
      <input class="field" id="goal-target" inputmode="numeric" autocomplete="off" value="${fmtNum(goal)}" ${manage ? '' : 'readonly'}>
      ${manage ? '<button type="submit" class="btn">Хадгалах</button>' : '<p class="note">Өрхийн эзэн эсвэл админ өөрчилнө.</p>'}
    </form>
    <h3>${esc(goalShort())} хүртэлх орлогыг ингэж хуваана</h3>
    <ul class="list acc-list">${activeOf(ACCOUNTS).map((a) => `
      <li class="tx">
        <span class="tx-emoji" aria-hidden="true">${a.emoji}</span>
        <div class="tx-main"><div class="tx-title">${esc(a.name)}</div><div class="tx-sub num">${rule[a.key]}% · ${fmt((goal * rule[a.key]) / 100)}</div></div>
        ${a.custom ? `<button type="button" class="btn small" data-edit-item="account:${a.key}">Засах</button>` : ''}
      </li>`).join('')}</ul>
    ${soon ? `<p class="note">${monthLabel(soon.from, false)}аас: ${ruleAccounts(soon).map((a) => `${esc(a.short)} ${soon[a.key]}%`).join(' · ')}</p>` : ''}
    <div class="btn-row acc-actions">
      <button type="button" class="btn" data-new-item="account">${icon('plus')} Данс нэмэх</button>
      ${manage ? '<button type="button" class="btn" data-edit-rule>Хувь өөрчлөх</button>' : ''}
    </div>
    ${removedList('account', ACCOUNTS)}
    <details>
      <summary>Яаж тооцдог вэ</summary>
      <p class="note"><b>Зорилтоос илүү орлого:</b> ${esc(excessText(cur))}</p>
      <p class="note"><b>Өрхийн данс:</b> үлдсэн мөнгө дараа сард шилжинэ. Хэтэрсэн бол дараа сараас хасагдана.</p>
      <p class="note"><b>Бусад данс:</b> хуримтлагдана. Эндээс зарлага гаргахад зөвхөн тухайн дансаас хасагдана.</p>
      <p class="note"><b>Өөрийн хувьтай төрөл:</b> сарын зорилтод орохгүй, шууд тохируулсан хувиар хуваагдана.</p>
    </details>`;

  $$('#theme-seg button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeSet === getTheme())));
  renderBackdropPick();
  renderLookSummary();
}

function renderLookSummary() {
  const theme = $(`#theme-seg [data-theme-set="${getTheme()}"]`)?.textContent.trim();
  $('#sum-look').textContent = `${theme} · ${BACKDROPS.find((b) => b.key === backdropPref()).name}`;
}

function renderBackdropPick() {
  const pref = backdropPref();
  const season = BACKDROPS.find((b) => b.key === activeScene());
  $('#backdrop-pick').innerHTML = BACKDROPS.map((b) => `
    <button type="button" role="radio" data-bg-pick="${b.key}" aria-checked="${b.key === pref}">
      <span class="bd-e" aria-hidden="true">${b.emoji}</span>${b.name}${b.key === 'auto' ? `<small>одоо ${season.emoji}</small>` : ''}
    </button>`).join('');
  renderMotionToggle();
}

function renderMotionToggle() {
  const host = $('#motion-row');
  if (!host) return;
  const reducedNow = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const on = !reducedNow && !motionPrefOff() && motionEnabled();
  host.innerHTML = `
    <div>
      <b>Хөдөлгөөн</b>
      <p class="note">${reducedNow ? 'Утасны тохиргоо хөдөлгөөнийг багасгасан тул навч, цас унтарсан.' : 'Навч, цас, бороо хөдөлнө.'}</p>
    </div>
    <button type="button" id="motion-toggle" data-motion-toggle aria-pressed="${on}" ${reducedNow ? 'disabled' : ''}>${reducedNow ? 'Унтраалттай' : on ? 'Асаалттай' : 'Унтраалттай'}</button>`;
}

// ============================================================
// Урамшуулах мөр
// ============================================================
// Мөнгөтэй холбоогүй дулаан үгс. Өдөр бүр өөр гурвыг нь харуулна.
const WARM_WORDS = [
  '🌱 Өдөр бүрийн жижиг алхам том мөрөөдөлд хүргэнэ',
  '💛 Мөнгөө мэддэг айл маргаашдаа тайван',
  '✨ Өнөөдрийн нэг бүртгэл маргаашийн нэг боломж',
  '🏡 Гэр бүлийн хамгийн том баялаг бол та нар өөрсдөө',
  '🌿 Яарах хэрэггүй, тогтмол байхад л хангалттай',
  '🤝 Хамтдаа төлөвлөвөл бүх зүйл боломжтой',
  '🌟 Өчигдрийнхөөсөө ганцхан алхам урагш байхад болно',
  '🎯 Тодорхой зорилго хагас ялалт',
  '😊 Хөтөлж байгаа чинь өөрөө амжилт, баяр хүргэе',
  '🕊️ Мөнгөө хянаж чадвал сэтгэл амар',
  '💪 Та чадна, аль хэдийн эхэлчихсэн шүү дээ',
  '🌅 Шинэ өдөр бүр шинэ боломж',
];
const warmToday = (day = Math.floor(Date.now() / 864e5)) => [0, 1, 2].map((i) => WARM_WORDS[(day * 3 + i) % WARM_WORDS.length]);

let tickerMsgs = [];
let tickerIdx = 0;

function tickerMessages() {
  const r = rowOf(S.month);
  const b = r.balances;
  const sar = `${monthLabel(S.month, false)}ын`;
  const m = [];
  const goal = goalTarget();
  if (r.income > goal) m.push(`🎉 Зорилтоос ${fmt(r.excess)} илүү орлоготой байна!`);
  if (r.income >= goal) m.push(`🏆 ${sar} ${goalName()} биелсэн! Гайхалтай!`);
  else if (r.income > 0) m.push(`💪 Зорилт хүртэл ${fmt(goal - r.income)} л үлдлээ`);
  else m.push('🌅 Шинэ сар — эхний орлогоо бүртгээрэй');

  const undone = inMonth(S.incomes).flatMap(incomeTasks).filter((t) => !t.done).length;
  if (undone) m.push(`📋 ${undone} хуваарилалт дансандаа байршаагүй байна`);

  const ratio = r.available > 0 ? r.spent / r.available : r.spent > 0 ? 2 : 0;
  if (r.householdLeft < 0) m.push(`⚠️ Өрхийн данс ${fmt(-r.householdLeft)} хэтэрсэн — дараа сараас хасагдана`);
  else if (ratio >= 0.9) m.push(`👀 Өрхийн дансны ${Math.round(ratio * 100)}%-ийг зарцуулсан — бага зэрэг хэмнэе`);
  else if (r.spent > 0 && ratio < 0.7) m.push(`🌿 Хэмнэлттэй байна — өрхийн дансны ${Math.round(ratio * 100)}%-ийг л зарцуулсан`);

  if (b.goal >= 1_000_000) m.push(`🎯 Зорилтот данс ${fmt(b.goal)} — 1 сая давсан!`);
  if (r.carryIn > 0) m.push(`🌱 Өмнөх сараас ${fmt(r.carryIn)} шилжиж ирсэн`);
  if (b.risk > 0) m.push(`🛡️ Эрсдэлийн сан ${fmt(b.risk)} — тайван байна`);
  if (b.goal > 0) m.push(`🎯 Зорилтот санд ${fmt(b.goal)} — мөрөөдөлдөө ойртож байна`);

  const saved = SAVING_KEYS.reduce((s, k) => s + b[k], 0);
  const next = SAVED_MILESTONES.find((x) => saved < x);
  if (next && saved > 0) m.push(`💎 Хуримтлал ${fmt(next)} хүрэхэд ${fmt(next - saved)} л үлдлээ`);
  const entries = S.expenses.filter((x) => monthKey(x.date) === S.month).length + S.incomes.filter((x) => monthKey(x.date) === S.month).length;
  if (entries >= 5) m.push(`✍️ Энэ сард ${entries} бүртгэл хийлээ — сахилга бат гайхалтай!`);
  if (S.achievements.length) m.push(`📸 ${S.achievements.length} амжилтаа тэмдэглэсэн — дараагийнх юу вэ?`);

  const h = new Date().getHours();
  const name = S.me?.name || '';
  m.push(h < 11 ? `☀️ Өглөөний мэнд, ${name}! Өнөөдөр ч амжилт хүсье`
    : h >= 18 ? `🌙 Оройн мэнд, ${name}! Өнөөдрийн зарлагаа бүртгэсэн үү?`
    : `🌤️ Сайн байна уу, ${name}! Өнөөдөр ч амжилт хүсье`);
  if (S.store.admins.length > 1) m.push(`💑 ${teamLabel()} — хамтдаа гайхалтай баг!`);
  // Мэндчилгээ эхэнд, дараа нь дулаан үг, тоон мэдээ ээлжилнэ
  const [hello] = m.splice(m.findIndex((x) => /мэнд|Сайн байна уу/.test(x)), 1);
  const warm = warmToday();
  return [hello, ...m.flatMap((x, i) => (warm[i] ? [warm[i], x] : [x])), ...warm.slice(m.length)];
}

const EMOJI_HEAD = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u;
function showTicker() {
  const msg = tickerMsgs[tickerIdx] || '';
  const m = msg.match(EMOJI_HEAD);
  const emoji = m ? m[1] : '✨';
  const text = m ? msg.slice(m[0].length) : msg;
  $('#ticker').innerHTML = `<span class="t-emoji">${emoji}</span><span class="t-text">${esc(text)}</span><i class="t-prog"></i>`;
}

function refreshTicker() {
  const next = tickerMessages();
  if (next.join('|') === tickerMsgs.join('|')) return;
  tickerMsgs = next;
  tickerIdx = 0;
  showTicker();
}

const TICKER_KEY = 'bidnii-sanhuu-ticker-off';
function tickerDismissed() {
  try { return sessionStorage.getItem(TICKER_KEY) === '1'; } catch { return false; }
}
function applyTickerVisibility() {
  $('#ticker-wrap')?.classList.toggle('dismissed', tickerDismissed());
}
function dismissTicker() {
  try { sessionStorage.setItem(TICKER_KEY, '1'); } catch { /* ignore */ }
  applyTickerVisibility();
  clearInterval(tickerTimer);
}

let tickerTimer = 0;
function startTicker() {
  const step = () => {
    if (!tickerMsgs.length || document.hidden || tickerDismissed()) return;
    tickerIdx = (tickerIdx + 1) % tickerMsgs.length;
    showTicker();
  };
  const restart = () => { clearInterval(tickerTimer); tickerTimer = setInterval(step, 6000); };
  applyTickerVisibility();
  // Товшвол дараагийн мессеж. Хаах товч тусад нь.
  $('#ticker').addEventListener('click', () => { step(); restart(); });
  $('#ticker-close').addEventListener('click', (e) => { e.stopPropagation(); dismissTicker(); });
  if (!tickerDismissed()) restart();
}

// ============================================================
// Чат
// ============================================================
function teamLabel() {
  const names = (S.store.admins || []).map((a) => a.name).filter(Boolean);
  if (names.length <= 1) return names[0] || S.store.household?.name || 'Өрх';
  if (names.length === 2) return `${names[0]} ба ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} ба ${names.at(-1)}`;
}

function chatTitle() {
  const others = (S.store.admins || []).filter((a) => a.user_id !== S.me?.user_id);
  return others.length === 1 ? others[0].name : S.store.household?.name || 'Чат';
}

function renderChatBadge() {
  const el = $('#chat-badge');
  if (!el) return;
  const cursor = S.view === 'chat' ? readCursor(S.messages) : S.chatRead;
  const n = S.messagesMissing ? 0 : unreadCount(S.messages, S.me?.user_id, cursor);
  el.hidden = n <= 0;
  el.textContent = n > 99 ? '99+' : String(n);
}

function renderChat({ scroll = 'keep' } = {}) {
  const log = $('#chat-log');
  if (!log) return;
  renderTitle();

  const missing = !!S.messagesMissing;
  $('#chat-form').hidden = missing;
  log.hidden = missing;
  const note = $('#chat-missing');
  note.hidden = !missing;
  if (missing) note.textContent = 'Чат одоогоор боломжгүй.';

  const prev = log.scrollTop;
  const stick = log.clientHeight > 0 && log.scrollHeight - log.scrollTop - log.clientHeight < 96;
  const msgs = [...S.messages].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || String(a.id).localeCompare(String(b.id)));
  const readAt = S.chatRead ? Date.parse(S.chatRead) : NaN;
  let html = '';
  let lastDay = '';
  let prevSender = '';
  let unreadMarked = false;
  if (!missing && !msgs.length) html = '<p class="empty">Одоогоор мессеж алга. Эхний мэндээ илгээгээрэй.</p>';
  for (const m of msgs) {
    const day = dayHeading(m.created_at);
    if (day !== lastDay) {
      html += `<div class="chat-day">${esc(day)}</div>`;
      lastDay = day;
      prevSender = '';
    }
    const mine = m.created_by === S.me.user_id;
    if (!unreadMarked && S.chatRead && !mine && Date.parse(m.created_at) > readAt) {
      html += '<div class="chat-new" id="chat-new">Шинэ мессеж</div>';
      unreadMarked = true;
    }
    const a = adminOf(m.created_by);
    const showName = !mine && m.created_by !== prevSender;
    prevSender = m.created_by;
    const when = clockTime(m.created_at);
    html += `
      <div class="bubble-row ${mine ? 'mine' : 'theirs'}">
        ${mine ? '' : av(a, 'sm')}
        <div class="bubble">
          ${showName ? `<div class="bubble-name">${esc(a.name)}</div>` : ''}
          <div class="bubble-body">${esc(m.body)}</div>
          <time class="bubble-time" datetime="${esc(m.created_at)}">${esc(when)}</time>
        </div>
      </div>`;
  }
  log.innerHTML = html;
  if (scroll === 'bottom' || (scroll === 'keep' && stick)) log.scrollTop = log.scrollHeight;
  else if (scroll === 'open') {
    const marker = $('#chat-new');
    log.scrollTop = marker ? Math.max(0, marker.offsetTop - 12) : log.scrollHeight;
  } else log.scrollTop = prev;
  renderChatBadge();
}

function onChatInsert(row) {
  if (!row?.id || S.messages.some((m) => m.id === row.id)) return;
  S.messages.push(row);
  const mine = row.created_by === S.me?.user_id;
  if (S.view === 'chat') {
    renderChat({ scroll: 'bottom' });
    markChatRead();
    return;
  }
  renderChat();
  if (!mine) {
    const a = adminOf(row.created_by);
    const preview = row.body.length > 80 ? `${row.body.slice(0, 80)}…` : row.body;
    toast(`${a.emoji} ${a.name}: ${preview}`, { kind: 'info', ms: 4500 });
  }
}

function onChatRead(at) {
  if (!at) return;
  if (!S.chatRead || Date.parse(at) > Date.parse(S.chatRead)) S.chatRead = at;
  renderChatBadge();
}

let readTimer = 0;
let pendingRead = null; // { userId, at } — гарахаас өмнө бичигдэнэ, өөр хэрэглэгчид очихгүй
let readInflight = null;
function markChatRead() {
  if (!S.ready || S.view !== 'chat' || S.messagesMissing || !S.me) return;
  const at = readCursor(S.messages);
  renderChatBadge();
  if (S.chatRead && Date.parse(S.chatRead) >= Date.parse(at)) return;
  S.chatRead = at;
  pendingRead = { userId: S.me.user_id, at };
  clearTimeout(readTimer);
  readTimer = setTimeout(() => flushChatRead(), 400);
}

async function flushChatRead() {
  clearTimeout(readTimer);
  readTimer = 0;
  const pending = pendingRead;
  pendingRead = null;
  if (pending && S.me?.user_id === pending.userId) {
    readInflight = S.store.markChatRead(pending.at).catch((e) => console.warn(e));
  }
  if (readInflight) await readInflight;
}

function growChatInput() {
  const el = $('#chat-input');
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
}

async function sendChat(e) {
  e?.preventDefault();
  const input = $('#chat-input');
  const body = cleanBody(input.value);
  if (!body) { toast('Мессеж хоосон байна', { kind: 'err' }); return; }
  if (S.chatSending) return;
  S.chatSending = true;
  const btn = $('#chat-send');
  btn.disabled = true;
  try {
    const row = await S.store.sendMessage(body);
    input.value = '';
    growChatInput();
    if (!S.messages.some((m) => m.id === row.id)) S.messages.push(row);
    renderChat({ scroll: 'bottom' });
    markChatRead();
  } catch (err) {
    toast(`⚠️ ${err.message || 'Мессеж илгээж чадсангүй'}`, { kind: 'err', ms: 5000 });
  } finally {
    S.chatSending = false;
    btn.disabled = false;
  }
}

function wireChat() {
  const form = $('#chat-form');
  const input = $('#chat-input');
  form.addEventListener('submit', sendChat);
  input.addEventListener('input', growChatInput);
  input.addEventListener('keydown', (e) => {
    // Утас дээр Enter шинэ мөр. Хулганатай дэлгэц дээр Enter илгээнэ (Shift+Enter шинэ мөр).
    const desktop = matchMedia('(pointer: fine)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && desktop) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', pinChat);
    visualViewport.addEventListener('scroll', pinChat);
  }
}

// ============================================================
// Мэдэгдэл
// ============================================================
const toastBox = $('#toasts');
function toast(msg, { undo, kind = '', ms } = {}) {
  const box = toastBox;
  (document.querySelector('dialog[open]') || document.body).appendChild(box); // нээлттэй цонхны ард нуугдахгүй
  const dur = ms ?? (undo ? 5000 : 3000);
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.style.setProperty('--ms', `${dur}ms`);
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">↩️ Буцаах</button>' : ''}<i class="t-bar" style="animation-duration:${dur}ms"></i>`;
  const close = () => {
    if (!el.isConnected) return;
    el.classList.add('leave');
    setTimeout(() => el.remove(), 200);
  };
  if (undo) el.querySelector('button').addEventListener('click', () => { close(); undo(); }, { once: true });
  box.appendChild(el);
  while (box.children.length > 1) box.firstElementChild.remove(); // агуулга халхлахгүй: нэг удаад нэг
  setTimeout(close, dur);
}

// ============================================================
// Навигаци ба үйлдлүүд
// ============================================================
const VIEWS = ['home', 'tx', 'ach', 'history', 'more', 'chat'];

const TITLES = { tx: 'Гүйлгээ', history: 'Гүйлгээ', ach: 'Бидний амжилт', more: 'Бусад' };
function renderTitle() {
  $('#top-title').textContent = S.view === 'chat' ? chatTitle() : TITLES[S.view] || '';
}

function setView(v, scroll = true) {
  if (!VIEWS.includes(v)) v = 'home';
  if (S.view === 'chat' && v !== 'chat') flushChatRead();
  S.view = v;
  document.body.dataset.view = v;
  $$('.view').forEach((el) => el.classList.toggle('active', el.dataset.view === v));
  $$('.tabbar button').forEach((b) => (b.dataset.go === (v === 'history' ? 'tx' : v) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (location.hash.slice(1) !== v) history.replaceState(null, '', v === 'home' ? location.pathname + location.search : `#${v}`);
  if (v === 'chat') {
    renderChat({ scroll: 'open' });
    if (S.ready) markChatRead();
  }
  renderTitle();
  syncEntry();
  if (v === 'home') renderCoins();
  if (v === 'history') showPickedMonth();
  pinChat();
  ensureMusic();
  if (scroll && v !== 'chat') scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  updateFab();
}

// Гар нээгдэхэд чатыг харагдах хэсэгт багтаана (iOS гар нь дэлгэцийг жижигрүүлдэггүй).
function pinChat() {
  const app = $('#app');
  if (!app) return;
  const vv = window.visualViewport;
  if (S.view !== 'chat' || !vv) {
    app.style.height = '';
    app.style.transform = '';
    return;
  }
  app.style.height = `${vv.height}px`;
  app.style.transform = vv.offsetTop ? `translateY(${vv.offsetTop}px)` : '';
}

function updateFab() {
  $('#fab').classList.toggle('hide', fabHidden({ view: S.view, sheetOpen: $('#tx-sheet').open }));
}

// Нэг маягт: нүүр дээр шууд, бусад цонхноос + дарахад доод цонхонд.
function placeQuick(where) {
  const form = $('#tx-form');
  const home = $('#quick-home');
  const slot = $('#tx-sheet-slot');
  if (!form || !home || !slot) return;
  const target = where === 'sheet' ? slot : home;
  if (form.parentElement !== target) target.appendChild(form);
  home.hidden = where === 'sheet';
  syncEntry();
}

function openTxSheet() {
  const sheet = $('#tx-sheet');
  if (!sheet) return;
  placeQuick('sheet');
  if (!sheet.open) sheet.showModal();
  const form = $('#tx-form');
  if (form) { form.scrollTop = 0; form.scrollLeft = 0; }
  updateFab();
  setTimeout(() => $('#amount')?.focus({ preventScroll: true }), reducedMotion ? 0 : 280);
}

function closeTxSheet() {
  const sheet = $('#tx-sheet');
  if (sheet?.open) sheet.close();
  else {
    placeQuick('home');
    updateFab();
  }
}

function wireGlobal() {
  $('#tour-open').addEventListener('click', () => openTour('more'));
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.go)));
  const taskSheet = $('#task-sheet');
  taskSheet.addEventListener('click', (e) => { if (e.target === taskSheet || e.target.closest('[data-close]')) taskSheet.close(); });
  wireChat();
  addEventListener('hashchange', () => {
    if (inviteFromHash(location.hash)) { location.reload(); return; } // нээлттэй апп дээр урилгын линк дарсан
    setView(location.hash.slice(1) || 'home', false);
  });
  $('#fab').addEventListener('click', openTxSheet);
  $('#who').addEventListener('click', () => setView('more'));
  $('#music-btn').addEventListener('click', playNext);
  // Өөрийн YouTube холбоос: буруу бол анхааруулна
  document.addEventListener('change', (e) => {
    const m = e.target.dataset?.ytLink;
    if (!m) return;
    const v = e.target.value.trim();
    if (v && !parseYouTube(v)) { toast('⚠️ YouTube холбоос танигдсангүй', { kind: 'err' }); return; }
    setCustomLink(m, v);
    reloadMusic();
    toast(v ? '🔗 Жагсаалт хадгаллаа' : '↺ Алдартай дуунууд руу буцлаа');
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'music-vol') setMusicVolume(e.target.value / 100); });
  $('#brand').addEventListener('click', (e) => { e.preventDefault(); setView('home'); });

  const pickMonth = (m) => { S.month = m; recompute(); renderAll(); };
  $('#month-select').addEventListener('change', (e) => pickMonth(e.target.value));
  const step = (dir) => {
    const opts = monthOptions();
    const i = opts.indexOf(S.month) - dir; // жагсаалт шинээс хуучин руу
    if (opts[i]) pickMonth(opts[i]);
  };
  $('#month-prev').addEventListener('click', () => step(-1));
  $('#month-next').addEventListener('click', () => step(1));

  $$('#theme-seg button').forEach((b) => b.addEventListener('click', () => {
    setTheme(b.dataset.themeSet);
    renderQuickControls();
    renderAll();
  }));

  // Устгах, шүүх, жишээ өгөгдөл — event delegation
  document.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { S.filter = f.dataset.filter; renderBreakdown(); renderTxs(); return; }
    if (e.target.closest('[data-all-cats]')) { S.allCats = !S.allCats; renderBreakdown(); return; }

    const d = e.target.closest('[data-del]');
    if (d) return armThen(d, 'Устгах уу?', () => deleteRow(...d.dataset.del.split(':')));


    const mb = e.target.closest('[data-month]');
    if (mb) { pickMonth(mb.dataset.month); $(`[data-month="${mb.dataset.month}"]`)?.focus({ preventScroll: true }); return; }
    const ot = e.target.closest('[data-open-tasks]');
    if (ot) return openTaskSheet(ot.dataset.openTasks);
    const dn = e.target.closest('[data-done]');
    if (dn) return markDone(...dn.dataset.done.split(':'));
    const da = e.target.closest('[data-done-all]');
    if (da) return markDone(da.dataset.doneAll);
    const ud = e.target.closest('[data-undone]');
    if (ud) return armThen(ud, 'Буцаах уу?', () => undoDone(...ud.dataset.undone.split(':')));
    const cp = e.target.closest('[data-copy]');
    if (cp) return copyAmount(cp);

    if (e.target.closest('[data-first-income]')) { $('#quick [data-kind="income"]').click(); $('#amount').focus(); return; }
    if (e.target.closest('[data-ach-add]')) return openAchSheet();
    const ao = e.target.closest('[data-ach-open]');
    if (ao) return openViewer(ao.dataset.achOpen);

    const cm = e.target.closest('[data-coin-mode]');
    if (cm) { S.coinMode = cm.dataset.coinMode; renderCoins(); return; }

    if (e.target.closest('#music-toggle')) return setMusicOn(!musicOn());
    if (e.target.closest('#music-next')) return playNext();
    const bd = e.target.closest('[data-bg-pick]');
    if (bd) { setBackdrop(bd.dataset.bgPick); syncThemeColor(); renderBackdropPick(); renderLookSummary(); return; }
    if (e.target.closest('[data-motion-toggle]')) {
      setMotionEnabled(motionPrefOff());
      renderMotionToggle();
      renderSummary();
      return;
    }
    const mm = e.target.closest('[data-music-mood]');
    if (mm) return setMusicMood(mm.dataset.musicMood);
    const et = e.target.closest('[data-edit-type]');
    if (et) return openTypeSheet(et.dataset.editType);
    if (e.target.closest('#audit-more')) { S.auditLimit += 50; renderAudit(); return; }
    if (e.target.closest('#push-on')) return pushAction(() => enablePush(S.store), '🔔 Мэдэгдэл асаалаа!');
    if (e.target.closest('#push-off')) return pushAction(() => disablePush(S.store), '🔕 Мэдэгдэл унтарлаа');
    if (e.target.closest('#push-test')) return pushAction(() => S.store.testPush(), '📨 Туршилтын мэдэгдэл илгээлээ');
    const rm = e.target.closest('#avatar-remove');
    if (rm) return armThen(rm, 'Арилгах уу?', () => changeAvatar(null));
    if (e.target.closest('[data-renew]')) return showPayment();
    if (e.target.closest('#export-data')) return exportMyData();
    const deleteBtn = e.target.closest('#delete-account');
    if (deleteBtn) {
      const form = $('#delete-account-form');
      if (form) {
        form.hidden = false;
        deleteBtn.hidden = true;
        $('#delete-confirm')?.focus();
      }
      return;
    }
    if (e.target.closest('#logout')) {
      await flushChatRead();
      await S.store.signOut();
      S.me = null;
      S.invite = null;
      S.ready = false;
      showLogin();
    }
    if (e.target.closest('#invite-create')) return createInvite();
    if (e.target.closest('#invite-share')) return shareInvite();
    if (e.target.closest('[data-edit-rule]')) return openRuleSheet();
    if (e.target.closest('[data-edit-split]')) return sourceOf(S.q.cat).alloc ? openTypeSheet(S.q.cat) : openRuleSheet();
    if (e.target.closest('#invite-copy')) return copyInvite();
  });

  wireDeleteAccount();

  document.addEventListener('submit', async (e) => {
    if (e.target?.id !== 'goal-form') return;
    e.preventDefault();
    if (!canManageHousehold()) {
      toast('⚠️ Зорилтыг өрхийн эзэн эсвэл админ өөрчилнө', { kind: 'err' });
      return;
    }
    const n = parseAmount($('#goal-target')?.value);
    if (n < 100_000 || n > 999_999_999) {
      toast('⚠️ Сарын зорилт 100,000–999,999,999₮ байна', { kind: 'err' });
      return;
    }
    try {
      await S.store.saveHouseholdSettings({ monthlyTarget: n });
      recompute();
      renderAll();
      toast(`✅ Сарын зорилт ${fmt(n)} боллоо`);
    } catch (err) {
      toast(`⚠️ ${err.message}`, { kind: 'err', ms: 6000 });
    }
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me) scheduleReload(100); });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
    renderMotionToggle();
    renderSummary();
  });

  // Профайл зураг: renderMore дахин зурдаг тул document дээр сонсоно
  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'avatar-file' || !e.target.files[0]) return;
    try {
      const file = e.target.files[0];
      e.target.value = ''; // ижил зургийг дахин сонгож болно
      const blob = await cropAvatar(file);
      if (blob) await changeAvatar(blob);
    } catch (err) {
      toast(`⚠️ ${err.message}`, { kind: 'err', ms: 6000 });
    }
  });
}

// Төлбөрийн дэлгэц, Бусад хэсэг хоёроос дуудна
let deleteWired = false;
function wireDeleteAccount() {
  if (deleteWired) return;
  deleteWired = true;
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'delete-account-form') return;
    e.preventDefault();
    confirmDeleteAccount();
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'delete-confirm') return;
    const btn = $('#delete-account-go');
    if (btn) btn.disabled = !canConfirmDelete(e.target.value);
  });
}

async function exportMyData() {
  const btn = $('#export-data');
  if (btn) btn.disabled = true;
  try {
    const bundle = await S.store.exportHousehold();
    downloadFile(exportFile(bundle));
    toast('📥 Excel файл татагдлаа');
  } catch (err) {
    toast(`⚠️ Татаж чадсангүй: ${err.message}`, { kind: 'err', ms: 6000 });
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function confirmDeleteAccount() {
  const typed = $('#delete-confirm')?.value || '';
  if (!canConfirmDelete(typed)) {
    toast('Баталгаажуулахын тулд УСТГАХ гэж бичнэ үү.', { kind: 'err' });
    return;
  }
  const btn = $('#delete-account-go');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Устгаж байна…';
  }
  try {
    await S.store.deleteAccount();
    S.me = null;
    S.invite = null;
    S.ready = false;
    showLogin();
    const note = document.createElement('p');
    note.className = 'login-note';
    note.textContent = 'Данс устгагдлаа.';
    $('#login-body')?.prepend(note);
  } catch (err) {
    toast(`⚠️ ${err.message}`, { kind: 'err', ms: 6000 });
    if (btn) {
      btn.disabled = !canConfirmDelete($('#delete-confirm')?.value || '');
      btn.textContent = 'Данс устгах';
    }
    const opener = $('#delete-account');
    if (opener) opener.hidden = false;
  }
}

// 2 шаттай баталгаажуулалт: эхний товшилт "зэвсэглэнэ", 4 секундэд дахин товшвол гүйцэтгэнэ.
function armThen(btn, label, action) {
  if (btn.classList.contains('armed')) {
    btn.classList.remove('armed');
    clearTimeout(btn._t);
    action();
    return;
  }
  const orig = btn.innerHTML;
  btn.classList.add('armed');
  btn.textContent = label;
  btn._t = setTimeout(() => { btn.classList.remove('armed'); btn.innerHTML = orig; }, 4000);
}

async function deleteTx(kind, id, row) {
  const next = optimisticDelete(txState(), kind, id);
  applyTx(next);
  const awaiting = next.pending.find((p) => p.op === 'delete' && p.awaitingAdd && (p.tempId === id || p.tempId === row.tempId));
  const what = `${fmtSigned(row.amount, kind)} ${kind === 'expense' ? 'зарлага' : 'орлого'}`;
  if (awaiting) {
    toast(`🗑️ ${what} устгалаа`);
    return;
  }
  try {
    await S.store.remove(kind, row, 'delete');
    applyTx(commitDelete(txState(), id));
    toast(`🗑️ ${what} устгалаа`, {
      undo: async () => {
        try {
          await S.store.restore(kind, row);
          S[LIST[kind]].push({ ...row, deleted: false });
          recompute();
          renderAll();
          toast('♻️ Сэргээлээ');
          scheduleReload();
        } catch (err) {
          toast(`⚠️ ${err.message}`, { kind: 'err' });
        }
      },
    });
    scheduleReload();
  } catch (err) {
    applyTx(rollbackDelete(txState(), id));
    toast(txRollbackMessage('delete', err), { kind: 'err', ms: 6500 });
  }
}

async function deleteRow(kind, id) {
  const row = S[LIST[kind]].find((r) => r.id === id);
  if (!row) return;
  if (kind === 'income' || kind === 'expense') return deleteTx(kind, id, row);
  try {
    await S.store.remove(kind, row, 'delete');
    if (kind === 'achievement' && $('#viewer').open) $('#viewer').close();
    dropLocal(kind, id);
    const what = kind === 'achievement' ? `${row.emoji} “${row.title}”` : `${fmtSigned(row.amount, kind)} ${kind === 'expense' ? 'зарлага' : 'орлого'}`;
    toast(`🗑️ ${what} устгалаа`, {
      undo: async () => {
        try {
          await S.store.restore(kind, row);
          S[LIST[kind]].push({ ...row, deleted: false });
          recompute();
          renderAll();
          toast('♻️ Сэргээлээ');
          scheduleReload();
        } catch (err) {
          toast(`⚠️ ${err.message}`, { kind: 'err' });
        }
      },
    });
    scheduleReload();
  } catch (err) {
    toast(`⚠️ Устгаж чадсангүй: ${err.message}`, { kind: 'err' });
  }
}

async function createInvite() {
  const btn = $('#invite-create');
  if (!btn || S.store.mode !== 'supabase') return;
  btn.disabled = true;
  try {
    const data = await S.store.createInvite();
    saveSentInvite(S.store.householdId, data, (S.store.admins || []).length);
    renderMore();
  } catch (err) {
    toast(`⚠️ ${err.message}`, { kind: 'err', ms: 6000 });
    btn.disabled = false;
  }
}

async function copyInvite() {
  if (!S.invite) return;
  try {
    await navigator.clipboard.writeText(S.invite.code);
    toast('📋 Код хуулагдлаа');
  } catch {
    toast(S.invite.code, { ms: 6000 });
  }
}

/** Утасны "Хуваалцах" цонхоор линк, кодыг явуулна. Байхгүй бол бүтэн текстийг хуулна. */
async function shareInvite() {
  if (!S.invite) return;
  const text = inviteText(S.invite.code, location.origin + location.pathname, S.store.household?.name);
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
    await navigator.clipboard.writeText(text);
    toast('📋 Урилга хуулагдлаа. Чатаар явуулаарай.');
  } catch (err) {
    if (err?.name !== 'AbortError') toast(`Код: ${S.invite.code}`, { ms: 6000 });
  }
}

async function changeAvatar(blob) {
  try {
    toast(blob ? '⏳ Профайл зураг илгээж байна…' : '⏳ Арилгаж байна…', { ms: 1500 });
    await S.store.setAvatar(blob);
    S.me = S.store.me;
    renderAll();
    renderWho();
    toast(blob ? '✨ Профайл зураг шинэчлэгдлээ!' : 'Профайл зургийг арилгалаа');
  } catch (err) {
    toast(`⚠️ ${err.message}`, { kind: 'err', ms: 6000 });
  }
}

// ============================================================
// Сэдэв
// ============================================================
// Гэрэл · Харанхуй · Нүдэнд ээлтэй. Сонгоогүй бол утасны тохиргоогоор эхэлнэ.
function getTheme() {
  let t = null;
  try { t = localStorage.getItem('bidnii-sanhuu-theme'); } catch { /* ignore */ }
  if (THEMES.includes(t)) return t;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function setTheme(t) {
  try { localStorage.setItem('bidnii-sanhuu-theme', t); } catch { /* ignore */ }
  applyTheme(t);
}

function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  syncThemeColor();
  refreshBackdrop();
}

/** Утасны дээд мөр толгойн тэнгэртэй нэг өнгөтэй байна */
function syncThemeColor() {
  const top = getComputedStyle(document.documentElement).getPropertyValue('--sky-a').trim();
  if (top) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', top);
}
