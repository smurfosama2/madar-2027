// حساب اختياري ومزامنة عبر Firebase (REST بدون مكتبات). بدون تسجيل دخول ما يطلع أي طلب
import { FIREBASE, KEY, SCHEMA } from './config.js';
import { exportText, newState, rollover, validate } from './core.js';
import { merge3 } from './merge.js';
import { download, save, store } from './store.js';
import { btn, card, chips, choose, confirmSheet, field, h, input, sheet, toast } from './ui.js';

const META = 'madar2027:cloud', OTHER = 'madar2027:other';
const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:', DOC = `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents/users/`;
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const load = () => { try { return JSON.parse(read(META)); } catch { return null; } };
// meta: { email, uid, refresh, base: وقت آخر نسخة متفق عليها، gz: محتواها، dirty، editedAt }
let meta = load(), token = null, rev = 0, status = 'sync', lastOk = 0, running = null, again = false, timer;
const saveMeta = () => { try { if (meta) localStorage.setItem(META, JSON.stringify(meta)); else localStorage.removeItem(META); } catch { store.saveFailed = true; } };
export const needsLogin = () => !!meta && status === 'login';
export const signedIn = () => !!meta;

class ApiError extends Error { constructor(code, http) { super(code); this.code = code; this.http = http; } }
async function call(url, opt) {
  let r;
  try { r = await fetch(url, { ...opt, signal: AbortSignal.timeout(20000) }); } catch { throw new ApiError('OFFLINE', 0); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((/^[A-Z][A-Z_]+/.exec(j.error?.message) || [j.error?.status || String(r.status)])[0], r.status);
  return j;
}
const auth = (what, body, headers) => call(`${AUTH}${what}?key=${FIREBASE.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const keep = r => { token = { id: r.idToken || r.id_token, until: Date.now() + (+(r.expiresIn || r.expires_in) - 120) * 1000 }; };
async function idToken() {
  if (token && Date.now() < token.until) return token.id;
  const r = await call(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE.apiKey}`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: meta.refresh }) });
  keep(r); if (meta) { meta.refresh = r.refresh_token; saveMeta(); }
  return token.id;
}

// مضغوطة، لأن حد المستند 1 ميجا وبيانات سنة كاملة تقرب منه
const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
const zip = async s => { const u = await pipe(JSON.stringify(s), new CompressionStream('gzip')); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); };
const unzip = async b => JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(atob(b), c => c.charCodeAt(0)), new DecompressionStream('gzip'))));

const parse = d => ({ time: d.updateTime, gz: d.fields.gz.stringValue, at: +d.fields.at.integerValue });
async function getDoc(uid, id) {
  try { return parse(await call(DOC + uid, { headers: { Authorization: 'Bearer ' + id }, cache: 'no-store' })); } catch (e) { if (e.http === 404) return null; throw e; }
}
const putDoc = async (uid, id, gz, at, base) => parse(await call(`${DOC}${uid}?${base ? 'currentDocument.updateTime=' + encodeURIComponent(base) : 'currentDocument.exists=false'}`, {
  method: 'PATCH', headers: { Authorization: 'Bearer ' + id, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { gz: { stringValue: gz }, at: { integerValue: String(at) } } }) }));

const blank = s => !s.habits.length && !s.goals.length && !s.tasks.length && !s.schedule.series.length && !s.focus.sessions.length && !Object.keys(s.reviews).length;
const typing = () => document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea, select');
const keepOther = s => { try { localStorage.setItem(OTHER, exportText(s, Date.now())); } catch { /* المساحة ممتلئة */ } };
function apply(s) { store.clearUndo(); store.s = s; store.today = rollover(s, Date.now()); save(); store.render(); }

async function round() {
  if (meta.base && !meta.dirty && blank(store.s)) meta.base = null; // بيانات الجهاز راحت: نرجعها من الحساب
  for (let i = 0; i < 5; i++) {
    const id = await idToken(), uid = meta.uid, doc = await getDoc(uid, id);
    if (doc && doc.time !== meta.base) {
      const theirs = await unzip(doc.gz), base = meta.gz ? await unzip(meta.gz) : undefined;
      if (theirs.schema > SCHEMA) throw new ApiError('OLD_APP');
      if (typing()) { schedule(4000); return; } // ما نبدّل الشاشة وهو يكتب
      let next = theirs;
      if (meta.dirty) {
        const mine = meta.editedAt >= doc.at;
        try { next = validate(merge3(base, store.s, theirs, mine)); } catch { keepOther(mine ? theirs : store.s); next = mine ? store.s : validate(theirs); }
      } else next = validate(theirs);
      Object.assign(meta, { base: doc.time, gz: doc.gz, dirty: meta.dirty && JSON.stringify(next) !== JSON.stringify(theirs) }); saveMeta(); apply(next);
    }
    if (doc && !meta.dirty) return ok();
    const r = rev, gz = await zip(store.s);
    try { const d = await putDoc(uid, id, gz, meta.editedAt || Date.now(), doc && meta.base); Object.assign(meta, { base: d.time, gz, dirty: rev !== r }); saveMeta(); } catch (e) { if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(e.code) || [404, 409, 412].includes(e.http)) { await new Promise(f => setTimeout(f, 300)); continue; } throw e; }
    if (!meta.dirty) return ok();
  }
  throw new ApiError('BUSY');
}
const ok = () => { status = 'ok'; lastOk = Date.now(); };
export function sync() {
  if (!meta || store.locked) return Promise.resolve();
  if (running) { again = true; return running; }
  const was = status; if (status !== 'ok') status = 'sync';
  meta = load() || meta; // ممكن تبويب ثاني زامن قبلنا
  return running = round().catch(e => {
    status = e.code === 'OFFLINE' ? 'offline' : e.code === 'OLD_APP' ? 'old' : ['TOKEN_EXPIRED', 'USER_DISABLED', 'USER_NOT_FOUND', 'INVALID_REFRESH_TOKEN', 'INVALID_ID_TOKEN', 'UNAUTHENTICATED'].includes(e.code) || e.http === 401 ? 'login' : 'error';
    if (e.http === 401) token = null;
  }).finally(() => { running = null; if (again) { again = false; schedule(200); } if ((status === 'login') !== (was === 'login')) store.render(); });
}
const schedule = ms => { clearTimeout(timer); timer = setTimeout(sync, ms); };
store.changed = () => { if (!meta) return; rev++; meta.dirty = true; meta.editedAt = Date.now(); saveMeta(); schedule(1500); };
export function start() {
  sync();
  addEventListener('online', sync);
  addEventListener('storage', e => { if (e.key === META) { meta = load(); token = null; store.render(); } });
  document.addEventListener('visibilitychange', sync);
  setInterval(() => { if (!document.hidden) sync(); }, 60000);
}

// ===== الواجهة =====
const ERR = {
  EMAIL_EXISTS: 'هذا الإيميل مسجّل. اختر «دخول».', EMAIL_NOT_FOUND: 'الإيميل أو كلمة السر غلط.', INVALID_PASSWORD: 'الإيميل أو كلمة السر غلط.', INVALID_LOGIN_CREDENTIALS: 'الإيميل أو كلمة السر غلط.', INVALID_EMAIL: 'اكتب إيميل صحيح.', MISSING_EMAIL: 'اكتب إيميل صحيح.',
  WEAK_PASSWORD: 'كلمة السر ضعيفة.', TOO_MANY_ATTEMPTS_TRY_LATER: 'محاولات كثيرة. انتظر شوي وجرّب.', OFFLINE: 'ما فيه اتصال. تأكد من النت وجرّب.', OPERATION_NOT_ALLOWED: 'التسجيل مو مفعّل في Firebase.', PERMISSION_DENIED: 'قواعد Firebase رافضة الوصول. تأكد إنها منشورة.', OLD_APP: 'حدّث التطبيق أول، بياناتك من نسخة أحدث.',
};
const say = e => ERR[e.code] || `صار خطأ، جرّب مرة ثانية. (${e.code || e.message})`;
const TEXT = { sync: 'يزامن…', offline: 'بدون نت. تعديلاتك محفوظة هنا وتتزامن لما يرجع الاتصال.', login: 'انتهى الدخول. سجّل مرة ثانية عشان تكمل المزامنة.', error: 'ما قدرنا نزامن، بنحاول تلقائيًا. تعديلاتك محفوظة هنا.', old: 'حدّث التطبيق عشان تكمل المزامنة.' };

async function enter(email, password, isNew) {
  const r = await auth(isNew ? 'signUp' : 'signInWithPassword', { email, password, returnSecureToken: true });
  const doc = await getDoc(r.localId, r.idToken), prev = meta?.uid === r.localId ? meta : null;
  const m = { base: null, gz: null, dirty: true, editedAt: Date.now(), ...prev, email: r.email, uid: r.localId, refresh: r.refreshToken };
  let other = null;
  if (!prev && doc) {
    if (blank(store.s)) m.dirty = false;
    else {
      const pick = await choose('عندك بيانات في مكانين', 'حسابك فيه بيانات، وهذا الجهاز فيه بيانات ثانية. أي وحدة تبغى تكمل عليها؟ الثانية نحفظ لك نسخة منها.', [['cloud', 'بيانات الحساب', 'primary'], ['local', 'بيانات هذا الجهاز']]);
      if (!pick) return false;
      if (pick === 'cloud') { m.dirty = false; other = store.s; } else { other = await unzip(doc.gz); Object.assign(m, { base: doc.time, gz: doc.gz }); }
    }
  }
  if (other) keepOther(other);
  await running; meta = m; keep(r); status = 'sync'; saveMeta(); store.render();
  return true;
}
export const loginSheet = () => sheet('حسابك', close => {
  let mode = meta ? 'in' : 'new', busy = false;
  const email = input('email', meta?.email, { dir: 'ltr', autocomplete: 'email', inputmode: 'email', autocapitalize: 'none' }), pw = input('password', '', { dir: 'ltr', autocomplete: 'current-password' }), e = h('p', { class: 'error', role: 'alert' }), go = h('button', { class: 'btn primary' });
  const note = h('p', { class: 'hint' }, 'بياناتك بتنحفظ في Firebase من قوقل. المستخدمين الثانين ما يشوفونها، لكن صاحب الموقع يقدر. استخدم كلمة سر ما تستخدمها في مكان ثاني.');
  const draw = () => { go.textContent = busy ? 'لحظة…' : mode === 'new' ? 'أنشئ الحساب' : 'دخول'; go.disabled = busy; note.hidden = forgot.hidden = false; note.hidden = mode !== 'new'; forgot.hidden = mode === 'new'; pw.autocomplete = mode === 'new' ? 'new-password' : 'current-password'; };
  const forgot = btn('نسيت كلمة السر', async () => {
    const v = email.value.trim(); if (!v) return void (e.textContent = 'اكتب إيميلك فوق أول.');
    try { await auth('sendOobCode', { requestType: 'PASSWORD_RESET', email: v }, { 'X-Firebase-Locale': 'ar' }); } catch (x) { if (x.code !== 'EMAIL_NOT_FOUND') return void (e.textContent = say(x)); }
    e.textContent = ''; toast('لو الإيميل مسجّل، بيوصلك رابط تغيير كلمة السر. شيّك على الـ Spam بعد.');
  }, 'link');
  const form = h('form', { class: 'stack', novalidate: true, onsubmit: async ev => {
    ev.preventDefault(); if (busy) return;
    const v = email.value.trim(); e.textContent = '';
    if (!/^\S+@\S+\.\S+$/.test(v)) return void (e.textContent = ERR.INVALID_EMAIL);
    if (!pw.value) return void (e.textContent = 'اكتب كلمة السر.');
    if (mode === 'new' && pw.value.length < 8) return void (e.textContent = 'كلمة السر 8 خانات على الأقل.');
    busy = true; draw();
    try { if (await enter(v, pw.value, mode === 'new')) { close(); await new Promise(f => setTimeout(f)); await sync(); toast(status === 'ok' ? 'تم. بياناتك تتزامن الحين' : TEXT[status]); return; } } catch (x) { e.textContent = say(x); }
    busy = false; draw();
  } }, chips('نوع الدخول', [['new', 'حساب جديد'], ['in', 'دخول']], mode, v => { mode = v; e.textContent = ''; draw(); }), field('الإيميل', email), field('كلمة السر', pw), note, e, go, forgot);
  draw(); return form;
}, { safe: true });

function wipe() { // ينمسح من الجهاز بس، والحساب ما يتأثر
  clearTimeout(timer); meta = null; token = null; saveMeta();
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('madar2027:') && k !== KEY) localStorage.removeItem(k); } catch { /* ما فيه تخزين */ }
  apply(newState(Date.now()));
}
async function logout() {
  if (!await confirmSheet('تسجل خروج؟', 'بياناتك تبقى في حسابك، وتنمسح من هذا الجهاز عشان ما يشوفها غيرك.', 'سجّل خروج')) return;
  await sync(); if (running) await running;
  if (meta?.dirty && !await confirmSheet('فيه تعديلات ما ارتفعت', 'ما قدرنا نزامن آخر تعديلاتك. لو خرجت الحين بتضيع.', 'اخرج وضيّعها')) return;
  wipe(); toast('سجّلت خروج');
}
const removeAccount = () => sheet('حذف الحساب', close => {
  const pw = input('password', '', { dir: 'ltr', autocomplete: 'current-password' }), e = h('p', { class: 'error', role: 'alert' });
  return h('form', { class: 'stack', onsubmit: async ev => {
    ev.preventDefault(); e.textContent = '';
    try {
      const r = await auth('signInWithPassword', { email: meta.email, password: pw.value, returnSecureToken: true });
      clearTimeout(timer); await running;
      await call(DOC + r.localId, { method: 'DELETE', headers: { Authorization: 'Bearer ' + r.idToken } }); await auth('delete', { idToken: r.idToken });
      meta = null; token = null; saveMeta(); close(); store.render(); toast('انحذف الحساب. بياناتك باقية في هذا الجهاز بس');
    } catch (x) { e.textContent = say(x); }
  } }, h('p', null, 'ينحذف حسابك وبياناتك من السحابة، وتبقى نسخة هذا الجهاز.'), field('كلمة السر', pw), e, h('button', { class: 'btn danger' }, 'احذف الحساب'));
});
export function accountCard() {
  if (!meta) return card('حسابك', h('p', { class: 'hint' }, 'سجّل وخلّ الجوال والآيباد والمتصفح على نفس البيانات. اختياري.'), btn('سجّل أو ادخل', loginSheet, 'primary'));
  const line = h('p', { class: 'hint', 'data-tick': true });
  line.tick = now => { const m = Math.floor((now - lastOk) / 60000); line.textContent = status === 'ok' ? (meta?.dirty ? 'يزامن…' : m < 1 ? 'كل شي متزامن.' : `آخر مزامنة قبل ${m} د.`) : TEXT[status]; };
  return card('حسابك', h('b', { dir: 'ltr', class: 'mail' }, meta.email), line,
    h('div', { class: 'row wrap' }, status === 'login' ? btn('سجّل دخول', loginSheet, 'small primary') : btn('زامن الحين', sync, 'small'), btn('سجّل خروج', logout, 'small'), read(OTHER) && btn('نزّل النسخة الثانية', () => download('madar2027-other-copy.json', read(OTHER)), 'small'), btn('احذف الحساب', removeAccount, 'small danger')));
}
