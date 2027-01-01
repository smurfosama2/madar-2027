// الحفظ في الجهاز + التراجع + النسخ الاحتياطي
import { CORRUPT_KEY, KEY, PRE_MIGRATE_KEY, SCHEMA } from './config.js';
import { exportText, migrate, newState, rollover } from './core.js';
import { appDay } from './time.js';

export const store = { s: null, today: null, saveFailed: false, locked: null, notice: null, render: () => {}, toast: () => {}, clearUndo: () => {}, changed: () => {} };

function load(raw) {
  if (raw === null) return newState(Date.now());
  let data;
  try { data = JSON.parse(raw); } catch {
    try { localStorage.setItem(CORRUPT_KEY, raw); store.notice = 'لقينا بياناتك تالفة، فحفظنا نسخة منها وبدينا بصفحة جديدة. لو عندك نسخة احتياطية استوردها من الإعدادات.'; } catch { store.locked = 'البيانات المحفوظة تالفة وما قدرنا ننسخها.'; }
    return newState(Date.now());
  }
  if (data?.schema < SCHEMA) { try { localStorage.setItem(PRE_MIGRATE_KEY, raw); } catch { store.locked = 'المساحة ممتلئة وما قدرنا نأخذ نسخة قبل التحديث. صدّر بياناتك أول.'; } }
  try { return migrate(data); } catch (e) { store.locked = e.message; return newState(Date.now()); } // ما نكتب فوق بيانات أحدث
}

export function init() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { store.saveFailed = true; }
  store.s = load(raw);
  store.today = rollover(store.s, Date.now());
  save();
  window.addEventListener('storage', e => {
    if (e.key !== KEY || !e.newValue) return;
    store.clearUndo(); store.s = load(e.newValue); store.today = rollover(store.s, Date.now()); store.render();
  });
  navigator.storage?.persist?.().catch(() => {});
}

export function save() {
  if (store.locked) return false;
  try { localStorage.setItem(KEY, JSON.stringify(store.s)); store.saveFailed = false; } catch { store.saveFailed = true; }
  return !store.saveFailed;
}

// كل تعديل يمر من هنا. undoMsg نص أو دالة ترجّع نص، ويطلع معه زر تراجع
export function mutate(fn, undoMsg) {
  const prev = undoMsg && JSON.stringify(store.s);
  store.clearUndo();
  rollover(store.s, Date.now());
  const before = JSON.stringify(store.s), r = fn(store.s), touched = JSON.stringify(store.s) !== before; // تعبئة اليوم الجديد مو تعديل من المستخدم
  store.today = rollover(store.s, Date.now());
  save(); if (touched) store.changed(); store.render();
  if (undoMsg) store.toast(typeof undoMsg === 'function' ? undoMsg(r) : undoMsg, () => replaceState(JSON.parse(prev)));
  return r;
}
export function replaceState(s) {
  store.s = s; store.today = rollover(s, Date.now()); save(); store.changed(); store.render();
}

export const rawData = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export function download(name, text, type = 'application/json') {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 6e4);
}
export function exportBackup() {
  if (store.locked) return download('madar2027-backup-raw.json', rawData() || '');
  mutate(s => { s.settings.lastBackup = appDay(Date.now(), s.settings.offsets); });
  download(`madar2027-backup-${store.today}.json`, exportText(store.s, Date.now()));
}
