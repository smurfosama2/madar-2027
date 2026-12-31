// البيانات: الحالة الافتراضية، لقطات الأيام، السلسلة، الأهداف، التركيز، التحقق من الاستيراد. بدون DOM.
import { SCHEMA } from './config.js';
import { addDays, appDay, calDate, diffDays, isDate, weekStart, PRAYERS } from './time.js';
import { occurrences, TYPES } from './schedule.js';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const clone = o => JSON.parse(JSON.stringify(o));

export const QUESTIONS = [
  'إيش الأشياء اللي نجحت فيها هذا الأسبوع؟',
  'وين صار التقصير أو "الزناوة"؟',
  'إيش أهم أولوية واحدة للأسبوع الجاي؟',
];

// يبدأ فاضي لكل زائر: ما فيه عادات ولا أهداف ولا محاور جاهزة في الكود
export function newState(now) {
  return {
    schema: SCHEMA, createdDay: appDay(now, {}), welcomed: false,
    settings: { theme: 'dark', threshold: 70, pressure: false, offsets: { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 }, lastBackup: null, backupSnooze: null },
    habits: [], pillars: [], tags: ['قراءة', 'مذاكرة'], // وسمين عامين عشان زر "ابدأ التركيز"
    goals: [], log: [], tasks: [], days: {},
    focus: { current: null, sessions: [] },
    reviews: {}, draft: {},
    schedule: {
      series: [], semesters: [], holidays: [], status: {}, past: {}, frozenThrough: addDays(calDate(now), -1),
      presets: [
        { id: 'p1', title: 'اجتماع', type: 'work', dur: 60, tag: '', link: null },
        { id: 'p2', title: 'نادي', type: 'gym', dur: 90, tag: '', link: null },
        { id: 'p3', title: 'قراءة', type: 'personal', dur: 30, tag: 'قراءة', link: null },
        { id: 'p4', title: 'مذاكرة', type: 'personal', dur: 60, tag: 'مذاكرة', link: null },
        { id: 'p5', title: 'محاضرة', type: 'lecture', dur: 60, tag: '', link: null },
        { id: 'p6', title: 'موعد', type: 'personal', dur: 60, tag: '', link: null },
      ],
    },
  };
}

// ===== لقطة اليوم: الأيام السابقة ما تتغير أبدًا بعد إقفالها =====
const snapshot = s => ({
  threshold: s.settings.threshold, pressure: s.settings.pressure,
  habits: s.habits.filter(h => h.status === 'active').map(h => ({ id: h.id, title: h.title, min: h.min, kind: h.kind, target: h.target, max: h.max })),
  goals: s.goals.filter(g => g.status === 'active').map(g => ({ id: g.id, target: g.target, current: g.current })),
});

// تُستدعى قبل أي تعديل وبعده: تعبي الأيام اللي ما انفتح فيها التطبيق، وتحدّث لقطة اليوم بس
export function rollover(s, now) {
  const today = appDay(now, s.settings.offsets), cal = calDate(now);
  const keys = Object.keys(s.days).sort(), last = keys[keys.length - 1];
  for (let d = last ? addDays(last, 1) : today; d < today; d = addDays(d, 1)) s.days[d] = { ...snapshot(s), marks: {}, priorities: [] };
  // لو ساعة الجهاز رجعت لورا، اليوم الموجود لا يُستبدل
  if (!last || today >= last) s.days[today] = { marks: {}, priorities: [], ...s.days[today], ...snapshot(s) };
  const sc = s.schedule;
  for (let d = addDays(sc.frozenThrough, 1); d < cal; d = addDays(d, 1)) {
    const list = occurrences(sc, d, s.settings.offsets);
    if (list.length) sc.past[d] = list;
    sc.frozenThrough = d;
  }
  return today;
}

export function dayStats(day) {
  const daily = day.habits.filter(h => h.kind === 'daily');
  const done = daily.filter(h => (day.marks[h.id] || []).length).length;
  const pct = daily.length ? Math.round(done / daily.length * 100) : null; // null = يوم محايد
  return { done, total: daily.length, pct, ok: pct !== null && done / daily.length * 100 >= day.threshold };
}

export function streak(days, today) {
  let n = 0, miss = 0;
  for (const d of Object.keys(days).sort()) {
    if (d > today) break;
    const { pct, ok } = dayStats(days[d]);
    if (pct === null) continue;
    if (ok) { n++; miss = 0; } else if (d < today && ++miss >= 2) n = 0;
  }
  return { count: n, frozen: miss === 1 && n > 0 };
}

export const canCorrect = (d, today) => d <= today && diffDays(d, today) <= 7;
// المصدر 'm' يدوي، وغيره مفتاح عنصر في الجدول، و 'm>مفتاح' علامة يدوية تبنّاها عنصر
export function toggleHabit(day, id) { day.marks[id] = (day.marks[id] || []).length ? [] : ['m']; }
export function bumpWeekly(day, id, by) {
  const a = day.marks[id] || (day.marks[id] = []);
  if (by > 0) a.push('m'); else { const i = a.lastIndexOf('m'); a.splice(i < 0 ? a.length - 1 : i, 1); }
}
export const weeklyCount = (days, id, ws) => {
  let n = 0;
  for (let i = 0; i < 7; i++) n += (days[addDays(ws, i)]?.marks[id] || []).length;
  return n;
};

// ===== ربط عناصر الجدول =====
export function applyDone(s, occ, now) {
  const st = s.schedule.status;
  if (st[occ.key]?.s === 'done') return { ok: true, dup: true };
  const today = appDay(now, s.settings.offsets);
  const day = appDay(occ.startAt, s.settings.offsets); // عنصر بعد منتصف الليل وقبل الفجر يُحسب لليوم اللي قبله
  if (day > today || !canCorrect(day, today)) return { ok: false };
  const rec = { s: 'done', at: now, link: null };
  let absorbed = false;
  const l = occ.link;
  if (l?.type === 'habit' && s.days[day]) {
    const h = s.days[day].habits.find(x => x.id === l.id), a = s.days[day].marks[l.id] || (s.days[day].marks[l.id] = []);
    const i = a.indexOf('m');
    if (h?.kind === 'weekly' && i >= 0) { a[i] = 'm>' + occ.key; absorbed = true; } else a.push(occ.key);
    rec.link = { ...l, day };
  } else if (l?.type === 'goal') {
    const g = s.goals.find(x => x.id === l.id);
    if (g) { editGoal(s, g, { current: round(g.current + l.amount) }, 'من جدولي: ' + occ.title, now); rec.link = { ...l }; }
  } else if (l?.type === 'task') {
    const t = s.tasks.find(x => x.id === l.id);
    if (t && !t.done) { t.done = true; t.doneDay = today; rec.link = { ...l }; }
  }
  st[occ.key] = rec;
  return { ok: true, absorbed };
}
export function undoDone(s, occ, now) {
  const rec = s.schedule.status[occ.key];
  delete s.schedule.status[occ.key];
  const l = rec?.s === 'done' && rec.link;
  if (!l) return;
  if (l.type === 'habit') {
    const a = s.days[l.day]?.marks[l.id]; if (!a) return;
    const i = a.indexOf(occ.key), j = a.indexOf('m>' + occ.key);
    if (i >= 0) a.splice(i, 1); else if (j >= 0) a[j] = 'm';
  } else if (l.type === 'goal') {
    const g = s.goals.find(x => x.id === l.id);
    if (g) editGoal(s, g, { current: round(g.current - l.amount) }, 'تراجع: ' + occ.title, now);
  } else { const t = s.tasks.find(x => x.id === l.id); if (t) { t.done = false; t.doneDay = null; } }
}
// لو تغيّر مفتاح عنصر منجز (مثلاً صار متكرر) ننقل علامته عشان ما ينحسب مرتين
export function renameKey(s, from, to) {
  const st = s.schedule.status;
  if (!to || from === to || !st[from]) return;
  const l = st[from].link;
  st[to] = st[from]; delete st[from];
  const a = l?.type === 'habit' && s.days[l.day]?.marks[l.id];
  if (a) s.days[l.day].marks[l.id] = a.map(x => x === from ? to : x === 'm>' + from ? 'm>' + to : x);
}
// ===== المحاسبة: ليش ما سويته؟ day.why = { مفتاح: { t: العنوان, r: السبب } } =====
export function duties(s, d, now) { // كل اللي كان عليك في اليوم: عادات، أولويات، وعناصر خلص وقتها
  const day = s.days[d]; if (!day) return [];
  return [
    ...day.habits.filter(h => h.kind === 'daily').map(h => ({ key: h.id, kind: 'habit', title: h.title, done: !!(day.marks[h.id] || []).length })),
    ...day.priorities.map(p => ({ key: 'p-' + p.id, kind: 'priority', title: p.text, done: p.done })),
    ...[d, addDays(d, 1)].flatMap(x => occurrences(s.schedule, x, s.settings.offsets)).filter(o => appDay(o.startAt, s.settings.offsets) === d && o.endAt <= now && s.schedule.status[o.key]?.s !== 'moved')
      .map(o => ({ key: o.key, kind: 'item', title: o.title, done: s.schedule.status[o.key]?.s === 'done', occ: o })),
  ].map(x => ({ ...x, why: x.done ? '' : day.why?.[x.key]?.r || '' }));
}
export function setWhy(day, key, title, reason) {
  day.why ||= {};
  if (reason) day.why[key] = { t: title, r: reason }; else delete day.why[key];
}
export function whyWeek(s, ws, now) { // الأسباب مرتبة من الأكثر تكرارًا
  const by = new Map();
  for (let i = 0; i < 7; i++) for (const x of duties(s, addDays(ws, i), now)) if (x.why) by.set(x.why, [...(by.get(x.why) || []), x.title]);
  return [...by].map(([reason, titles]) => ({ reason, n: titles.length, titles: [...new Set(titles)] })).sort((a, b) => b.n - a.n);
}
const round = n => Math.round(n * 100) / 100;

// ===== الأهداف والعادات: كل تغيير يتسجل =====
export const FIELDS = { title: 'العنوان', pillar: 'المحور', target: 'المستهدف', max: 'الحد الأعلى', unit: 'الوحدة', current: 'القيمة الحالية', deadline: 'الموعد', quarter: 'الربع', status: 'الحالة', min: 'النسخة الصغيرة', kind: 'النوع', order: 'الترتيب', created: 'إضافة', remind: 'التذكير' };
export const STATUS = { active: 'شغّال', paused: 'موقّف مؤقتًا', archived: 'مؤرشف' };

export function editItem(s, kind, item, patch, reason, now) {
  let changed = false;
  for (const f in patch) {
    if (item[f] === patch[f]) continue;
    s.log.push({ at: now, kind, id: item.id, field: f, from: item[f] ?? null, to: patch[f] ?? null, reason: reason || '' });
    item[f] = patch[f]; changed = true;
  }
  return changed;
}
export const editHabit = (s, h, patch, reason, now) => editItem(s, 'habit', h, patch, reason, now);
export function editGoal(s, g, patch, reason, now) {
  const repace = ['target', 'deadline', 'status'].some(f => f in patch && patch[f] !== g[f]);
  const c = editItem(s, 'goal', g, patch, reason, now);
  if (repace) g.base = { day: appDay(now, s.settings.offsets), value: g.current }; // المعدل يُحسب من اليوم وطالع
  return c;
}
export function addGoal(s, f, now) {
  const g = { id: uid(), status: 'active', ...f, start: f.current > f.target ? f.current : 0, base: { day: appDay(now, s.settings.offsets), value: f.current }, snooze: null };
  s.goals.push(g);
  s.log.push({ at: now, kind: 'goal', id: g.id, field: 'created', from: null, to: g.title, reason: '' });
  return g;
}
export function addHabit(s, f, now) {
  const h = { id: uid(), status: 'active', ...f };
  s.habits.push(h);
  s.log.push({ at: now, kind: 'habit', id: h.id, field: 'created', from: null, to: h.title, reason: '' });
}
export function reorder(s, kind, id, by, same, now) {
  const list = kind === 'goal' ? s.goals : s.habits, i = list.findIndex(x => x.id === id);
  let j = i + by;
  while (list[j] && !same(list[j])) j += by;
  if (!list[j]) return false;
  [list[i], list[j]] = [list[j], list[i]];
  s.log.push({ at: now, kind, id, field: 'order', from: i + 1, to: j + 1, reason: '' });
  return true;
}
// الحذف: يختفي من اليوم وطالع مع سجله وروابطه، والأيام السابقة تبقى
export function removeItem(s, kind, id) {
  const key = kind === 'goal' ? 'goals' : 'habits';
  s[key] = s[key].filter(x => x.id !== id);
  s.log = s.log.filter(x => x.id !== id);
  if (kind === 'habit') for (const g of s.goals) if (g.system) g.system = g.system.filter(x => x !== id);
  const sc = s.schedule, hit = o => o.link?.type === kind && o.link.id === id;
  for (const o of [...sc.series, ...sc.presets, ...sc.series.flatMap(x => Object.values(x.ex))]) if (hit(o)) o.link = null;
}
// المحاور والوسوم أسماء بس. to = null يعني حذف
export function renameLabel(s, list, from, to) {
  s[list] = to === null ? s[list].filter(x => x !== from) : s[list].map(x => x === from ? to : x);
  if (list === 'pillars') { for (const g of s.goals) if (g.pillar === from) g.pillar = to ?? ''; return; }
  const sc = s.schedule;
  for (const o of [...sc.series, ...sc.presets, ...sc.series.flatMap(x => Object.values(x.ex))]) if (o.tag === from) o.tag = to ?? '';
  if (to !== null) for (const x of [...s.focus.sessions, s.focus.current]) if (x?.tag === from) x.tag = to;
}
export function goalProgress(g) {
  const span = g.target - g.start;
  const p = span ? (g.current - g.start) / span : (g.current >= g.target ? 1 : 0);
  return Math.max(0, Math.min(1, p));
}
// النظام = العادات اللي توصلك للهدف. اليومية تُقاس بآخر 7 أيام، والأسبوعية بهذا الأسبوع
export function systemStats(s, g, today) {
  const list = (g.system || []).map(id => s.habits.find(h => h.id === id)).filter(h => h?.status === 'active').map(h => {
    if (h.kind === 'weekly') return { h, n: weeklyCount(s.days, h.id, weekStart(today)), of: h.target };
    const ds = Array.from({ length: 7 }, (_, i) => s.days[addDays(today, -i)]).filter(d => d?.habits.some(x => x.id === h.id));
    return { h, n: ds.filter(d => (d.marks[h.id] || []).length).length, of: ds.length };
  });
  return { list, pct: list.length ? Math.round(list.reduce((a, x) => a + (x.of ? Math.min(1, x.n / x.of) : 0), 0) / list.length * 100) : null };
}
export function behind(g, today) {
  if (g.status !== 'active' || !g.deadline || goalProgress(g) >= 1 || (g.snooze && today < g.snooze)) return false;
  const total = diffDays(g.base.day, g.deadline), gone = diffDays(g.base.day, today);
  if (gone <= 0) return false;
  if (total <= 0 || gone > total) return true;
  const span = g.target - g.base.value;
  return span !== 0 && (g.current - g.base.value) / span < gone / total - 0.1; // سماحية 10%
}

// ===== التركيز =====
export function startFocus(s, tag, work, rest, now) {
  s.focus.current = { id: 'f' + now, tag, work, rest, phase: 'work', startedAt: now, endAt: now + work * 6e4, left: null };
}
const logSession = (s, c, min) => {
  if (min >= 1 && !s.focus.sessions.some(x => x.id === c.id)) s.focus.sessions.push({ id: c.id, tag: c.tag, min, at: c.startedAt, day: appDay(c.startedAt, s.settings.offsets) });
};
// ترجّع 'work' أو 'rest' لما تخلص مرحلة، وإلا null
export function advanceFocus(s, now) {
  const c = s.focus.current;
  if (!c || c.left != null || now < c.endAt) return null;
  if (c.phase === 'work') {
    logSession(s, c, c.work);
    const end = c.endAt + c.rest * 6e4;
    if (now < end) { c.phase = 'rest'; c.endAt = end; } else s.focus.current = null;
    return 'work';
  }
  s.focus.current = null;
  return 'rest';
}
export const focusLeft = (c, now) => Math.max(0, c.left ?? c.endAt - now);
export function pauseFocus(s, now) { const c = s.focus.current; c.left = focusLeft(c, now); }
export function resumeFocus(s, now) { const c = s.focus.current; c.endAt = now + c.left; c.left = null; }
export function stopFocus(s, now) {
  const c = s.focus.current;
  const min = c.phase === 'work' ? Math.floor((c.work * 6e4 - focusLeft(c, now)) / 6e4) : 0;
  logSession(s, c, min);
  s.focus.current = null;
  return min;
}

// ===== المراجعة =====
export function weekStats(s, ws, today) {
  const ds = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter(d => s.days[d] && d <= today);
  const st = ds.map(d => dayStats(s.days[d])).filter(x => x.pct !== null);
  const lastDay = s.days[ds[ds.length - 1]];
  const focus = {};
  for (const f of s.focus.sessions) if (weekStart(f.day) === ws) focus[f.tag] = (focus[f.tag] || 0) + f.min;
  return {
    days: st.length, ok: st.filter(x => x.ok).length, avg: st.length ? Math.round(st.reduce((a, x) => a + x.pct, 0) / st.length) : 0,
    weekly: (lastDay?.habits || []).filter(h => h.kind === 'weekly').map(h => ({ title: h.title, count: weeklyCount(s.days, h.id, ws), target: h.target, max: h.max })),
    focus,
  };
}

// ===== الترحيل والتحقق =====
export const MIGRATIONS = {}; // { 1: s => ... } من نسخة 1 إلى 2
export function migrate(s, steps = MIGRATIONS, target = SCHEMA) {
  if (!Number.isInteger(s?.schema) || s.schema < 1) throw new Error('الملف مو من هذا التطبيق');
  if (s.schema > target) throw new Error('البيانات من نسخة أحدث من التطبيق. حدّث التطبيق أول');
  while (s.schema < target) { s = steps[s.schema](s); s.schema++; }
  return s;
}

// الاسم يُستخدم كمفتاح في إحصائيات التركيز، فنمنع أسماء جافاسكربت المحجوزة
export const isName = v => typeof v === 'string' && v.length > 0 && v.length <= 200 && !(v in {});
const tagOr = v => v === '' || isName(v);
const is = {
  obj: v => v !== null && typeof v === 'object' && !Array.isArray(v),
  str: v => typeof v === 'string' && v.length < 5000,
  num: v => typeof v === 'number' && Number.isFinite(v),
  bool: v => typeof v === 'boolean', date: isDate,
  id: v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) && !(v in {}),
  min: v => Number.isInteger(v) && v >= 0 && v < 1440,
  dur: v => Number.isInteger(v) && v >= 5 && v <= 1440,
  key: v => typeof v === 'string' && /^[\w-]{1,64}@(once|\d{4}-\d\d-\d\d)$/.test(v),
  prayer: v => typeof v === 'string' && Object.hasOwn(PRAYERS, v), type: v => typeof v === 'string' && Object.hasOwn(TYPES, v),
  tag: isName, wd: v => Number.isInteger(v) && v >= 0 && v < 7,
};
const opt = f => v => v === null || v === undefined || f(v);
const oneOf = (...a) => v => a.includes(v);
const arr = f => v => Array.isArray(v) && v.every(f);
const shape = o => v => is.obj(v) && Object.entries(o).every(([k, f]) => f(v[k]));
const map = (kf, vf) => v => is.obj(v) && Object.entries(v).every(([k, x]) => kf(k) && vf(x));
const uniq = f => v => arr(f)(v) && new Set(v.map(x => x.id)).size === v.length;

const link = opt(shape({ type: oneOf('habit', 'goal', 'task'), id: is.id, amount: is.num }));
const timing = v => is.obj(v) && (v.prayer ? is.prayer(v.prayer) && is.num(v.offset) && v.offset >= 0 && v.offset <= 180 : is.min(v.start));
const body = { title: is.str, type: is.type, timing, dur: is.dur, location: is.str, notes: is.str, tag: tagOr, link };
const optional = o => Object.fromEntries(Object.entries(o).map(([k, f]) => [k, v => v === undefined || f(v)]));
const habitSnap = { id: is.id, title: is.str, min: is.str, kind: oneOf('daily', 'weekly'), target: is.num, max: is.num };
const status = oneOf('active', 'paused', 'archived');
const RULES = {
  createdDay: is.date, welcomed: is.bool,
  settings: shape({ theme: oneOf('dark', 'light'), threshold: v => is.num(v) && v >= 1 && v <= 100, pressure: is.bool, offsets: shape(Object.fromEntries(Object.keys(PRAYERS).map(k => [k, v => Number.isInteger(v) && Math.abs(v) <= 30]))), lastBackup: opt(is.date), backupSnooze: opt(is.date), view: opt(oneOf('day', 'three', 'week', 'month')), remind: opt(shape({ before: v => Number.isInteger(v) && v >= -1 && v <= 1440, review: is.bool, days: v => Number.isInteger(v) && v >= 1 && v <= 366 })) }),
  habits: uniq(shape({ ...habitSnap, status, remind: opt(v => v === '' || (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v))) })),
  goals: uniq(shape({ id: is.id, title: is.str, pillar: is.str, unit: is.str, target: is.num, current: is.num, start: is.num, deadline: opt(is.date), quarter: oneOf(1, 2, 3, 4), status, base: shape({ day: is.date, value: is.num }), snooze: opt(is.date), system: opt(arr(is.id)), who: opt(is.str) })),
  log: arr(shape({ at: is.num, kind: oneOf('habit', 'goal'), id: is.id, field: v => is.str(v) && Object.hasOwn(FIELDS, v), from: v => !is.obj(v), to: v => !is.obj(v), reason: is.str })),
  pillars: arr(isName), tags: arr(isName),
  tasks: uniq(shape({ id: is.id, text: is.str, done: is.bool, doneDay: opt(is.date) })),
  days: map(is.date, shape({ threshold: is.num, pressure: is.bool, why: opt(map(v => is.id(v) || is.key(v), shape({ t: is.str, r: is.str }))), habits: uniq(shape(habitSnap)), goals: arr(shape({ id: is.id, target: is.num, current: is.num })), marks: map(is.id, arr(is.str)), priorities: arr(shape({ id: is.id, text: is.str, done: is.bool, goalId: opt(is.id) })) })),
  focus: shape({ current: opt(shape({ id: is.id, tag: tagOr, work: is.num, rest: is.num, phase: oneOf('work', 'rest'), startedAt: is.num, endAt: is.num, left: opt(is.num) })), sessions: uniq(shape({ id: is.id, tag: tagOr, min: is.num, at: is.num, day: is.date })) }),
  reviews: map(is.date, shape({ a: v => arr(is.str)(v) && v.length === 3, at: is.num, stats: shape({ days: is.num, ok: is.num, avg: is.num, weekly: arr(shape({ title: is.str, count: is.num, target: is.num, max: is.num })), focus: map(tagOr, is.num) }) })),
  draft: map(is.date, arr(is.str)),
  schedule: shape({
    series: uniq(shape({ id: is.id, root: is.id, ...body, repeat: oneOf('once', 'daily', 'days', 'weekly'), days: arr(is.wd), from: is.date, until: opt(is.date), semesterId: opt(is.id), ex: map(is.date, v => is.obj(v) && (v.cancelled === true || shape(optional({ ...body, date: is.date }))(v))) })),
    semesters: uniq(shape({ id: is.id, title: is.str, start: is.date, end: is.date })),
    holidays: uniq(shape({ id: is.id, title: is.str, start: is.date, end: is.date })),
    status: map(is.key, shape({ s: oneOf('done', 'skipped', 'moved'), link: opt(shape({ type: oneOf('habit', 'goal', 'task'), id: is.id, amount: is.num, day: opt(is.date) })) })),
    past: map(is.date, arr(shape({ ...body, key: is.key, seriesId: is.id, orig: is.str, date: is.date, start: is.num, dur: is.dur, end: is.num, startAt: is.num, endAt: is.num, repeat: is.str }))),
    frozenThrough: is.date,
    presets: uniq(shape({ id: is.id, title: is.str, type: is.type, dur: is.dur, tag: tagOr, link })),
  }),
};
const SECTION = { settings: 'الإعدادات', habits: 'العادات', goals: 'الأهداف', pillars: 'المحاور', tags: 'الوسوم', log: 'السجل', tasks: 'المهام', days: 'الأيام', focus: 'التركيز', reviews: 'المراجعات', schedule: 'الجدول' };

export function validate(raw) {
  if (!is.obj(raw)) throw new Error('الملف مو من هذا التطبيق');
  const s = migrate(clone(raw));
  for (const k in RULES) if (!RULES[k](s[k])) throw new Error(`الملف فيه خلل في قسم: ${SECTION[k] || k}`);
  // تواريخ بعيدة جدًا تعلّق حلقة تعبئة الأيام
  if (s.schedule.frozenThrough < '2020-01-01' || Object.keys(s.days).some(d => d < '2020-01-01' || d > '2100-01-01')) throw new Error('الملف فيه تواريخ غير منطقية');
  return s;
}
export function parseImport(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('الملف مو JSON صحيح'); }
  if (raw?.app !== 'madar2027') throw new Error('الملف مو من هذا التطبيق');
  return { state: validate(raw.data), exportedAt: is.num(raw.exportedAt) ? raw.exportedAt : null };
}
export const exportText = (s, now) => JSON.stringify({ app: 'madar2027', exportedAt: now, data: s });
export const summary = s => ({ 'أيام مسجلة': Object.keys(s.days).length, 'عادات': s.habits.length, 'أهداف': s.goals.length, 'مهام': s.tasks.length, 'عناصر الجدول': s.schedule.series.length, 'جلسات تركيز': s.focus.sessions.length, 'مراجعات': Object.keys(s.reviews).length });
