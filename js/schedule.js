// جدولي: التكرار، الاستثناءات، الفصول، الإجازات، التعارضات، الأوقات الفاضية. بدون DOM.
import { addDays, instant, prayerTimes, weekday } from './time.js';

export const TYPES = { lecture: 'محاضرة', lab: 'معمل', training: 'تدريب', work: 'دوام', gym: 'جيم', personal: 'شخصي' };
export const REPEATS = { once: 'مرة وحدة', daily: 'كل يوم', days: 'أيام محددة', weekly: 'كل أسبوع' };
const BODY = ['title', 'type', 'timing', 'dur', 'location', 'notes', 'tag', 'link'];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const inRange = (d, r) => d >= r.start && d <= r.end;

const matches = s => d => d >= s.from && (!s.until || d <= s.until) && (s.repeat === 'daily' || s.days.includes(weekday(d)));

function build(s, orig, date, ov, offsets) {
  const b = {};
  for (const k of BODY) b[k] = ov?.[k] ?? s[k];
  if (ov && 'link' in ov) b.link = ov.link;
  const start = b.timing.prayer ? prayerTimes(date, offsets)[b.timing.prayer] + b.timing.offset : b.timing.start;
  return { ...b, key: s.root + '@' + orig, seriesId: s.id, orig, date, start, end: start + b.dur, startAt: instant(date, start), endAt: instant(date, start + b.dur), repeat: s.repeat };
}

// عناصر تبدأ في هذا التاريخ. الأيام المقفلة تُقرأ من النسخة المجمّدة
export function occurrences(sc, date, offsets) {
  if (date <= sc.frozenThrough) return sc.past[date] || [];
  const out = [], holiday = sc.holidays.some(h => inRange(date, h));
  for (const s of sc.series) {
    if (s.repeat === 'once') { if (s.from === date) out.push(build(s, 'once', date, null, offsets)); continue; }
    const sem = s.semesterId && sc.semesters.find(x => x.id === s.semesterId), m = matches(s);
    const base = d => m(d) && (!s.semesterId || (!!sem && inRange(d, sem)));
    const ex = s.ex[date];
    if (base(date) && !ex?.cancelled && (!ex?.date || ex.date === date)
      && !(holiday && (s.semesterId || s.type === 'lecture' || s.type === 'lab'))) out.push(build(s, date, date, ex, offsets));
    for (const o in s.ex) if (o !== date && s.ex[o].date === date && base(o)) out.push(build(s, o, date, s.ex[o], offsets));
  }
  return out.sort((a, b) => a.start - b.start || b.dur - a.dur);
}

// كل اللي يظهر في يوم معيّن، ومعه امتداد عناصر أمس بعد منتصف الليل. top/bottom دقائق داخل اليوم
export function dayItems(sc, date, offsets) {
  const spill = occurrences(sc, addDays(date, -1), offsets).filter(o => o.end > 1440).map(o => ({ ...o, top: 0, bottom: Math.min(1440, o.end - 1440), spill: true }));
  return [...spill, ...occurrences(sc, date, offsets).map(o => ({ ...o, top: o.start, bottom: Math.min(1440, o.end) }))];
}

export function layout(items) { // أعمدة جنب بعض للعناصر المتعارضة
  const out = []; let group = [], end = -1;
  const flush = () => { const n = Math.max(0, ...group.map(g => g.col + 1)); group.forEach(g => { g.cols = n; }); group = []; };
  for (const it of [...items].sort((a, b) => a.top - b.top)) {
    if (it.top >= end) { flush(); end = -1; }
    let col = 0; while (group.some(g => g.col === col && g.bottom > it.top)) col++;
    const g = { ...it, col }; group.push(g); out.push(g); end = Math.max(end, it.bottom);
  }
  flush();
  return out;
}

export function gaps(items, from, to, min = 30) {
  const out = []; let t = from;
  for (const it of [...items].sort((a, b) => a.top - b.top)) {
    if (Math.min(it.top, to) - t >= min) out.push({ start: t, end: Math.min(it.top, to) });
    t = Math.max(t, it.bottom);
  }
  if (to - t >= min) out.push({ start: t, end: to });
  return out;
}

const live = (sc, o) => !['skipped', 'moved'].includes(sc.status[o.key]?.s);

// shortcut: يفحص 120 يوم قدّام (فصل كامل)، زِد المدى لو احتجت فصول أطول
export function conflicts(sc, seriesId, offsets, from, onlyKey = null, days = 120) {
  const found = new Map();
  for (let i = 0; i <= days; i++) {
    const d = addDays(from, i), mine = occurrences(sc, d, offsets).filter(o => onlyKey ? o.key === onlyKey : o.seriesId === seriesId);
    if (!mine.length) continue;
    const others = [-1, 0, 1].flatMap(n => occurrences(sc, addDays(d, n), offsets)).filter(o => live(sc, o));
    for (const m of mine) for (const o of others)
      if (o.key !== m.key && o.startAt < m.endAt && m.startAt < o.endAt && !found.has(o.title)) found.set(o.title, { title: o.title, date: d });
    if (found.size >= 3) break;
  }
  return [...found.values()];
}

export function nextItem(sc, now, date, offsets) {
  for (let i = 0; i < 8; i++) {
    const o = occurrences(sc, addDays(date, i), offsets).find(x => x.startAt > now && live(sc, x));
    if (o) return o;
  }
  return null;
}

export function freeSlot(sc, date, offsets, from, dur, exceptKey) {
  const items = dayItems(sc, date, offsets).filter(o => o.key !== exceptKey && live(sc, o));
  for (const g of gaps(items, from, 1440, dur)) { const t = Math.ceil(g.start / 15) * 15; if (t + dur <= g.end) return t; }
  return null;
}

const normDays = (repeat, days, from) => repeat === 'days' ? [...days].sort() : repeat === 'weekly' ? [weekday(from)] : [];

export function addSeries(sc, f) {
  const id = uid();
  const s = { id, root: id, title: '', type: 'personal', timing: { start: 540 }, dur: 60, location: '', notes: '', tag: '', link: null, repeat: 'once', until: null, semesterId: null, ...f, ex: {} };
  if (s.repeat === 'once') { s.until = null; s.semesterId = null; }
  s.days = normDays(s.repeat, s.days || [], s.from);
  sc.series.push(s);
  return s;
}

// patch.date = التاريخ الجديد للمرة هذي. ترجّع مفتاح المرة بعد التعديل
export function editOcc(sc, occ, patch, scope) {
  const i = sc.series.findIndex(x => x.id === occ.seriesId), s = sc.series[i], { date = occ.date, ...rest } = patch;
  if (s.repeat !== 'once' && scope === 'one') {
    const ov = { ...s.ex[occ.orig] };
    for (const k of BODY) if (k in rest) ov[k] = rest[k];
    if (date !== occ.orig) ov.date = date; else delete ov.date;
    s.ex[occ.orig] = ov;
    return { key: occ.key, seriesId: s.id };
  }
  const n = { ...s, ...rest };
  if (n.repeat === 'once') {
    Object.assign(n, { from: date, until: null, semesterId: null, days: [], ex: {} });
  } else {
    let days = n.days;
    if (n.repeat === 'days' && !('days' in rest) && date !== occ.date) days = [...new Set(days.map(d => d === weekday(occ.orig) ? weekday(date) : d))];
    n.days = normDays(n.repeat, days, date);
    n.from = date;
  }
  const wasOnce = s.repeat === 'once', orig = wasOnce ? s.from : occ.orig, cut = date < orig ? date : orig;
  if (n.repeat === 'days') n.from = cut;
  if (n.until && n.until < n.from) n.until = null;
  n.ex = n.repeat === 'once' ? {} : Object.fromEntries(Object.entries(s.ex).filter(([d]) => d >= cut && d !== occ.orig));
  if (wasOnce || cut <= s.from) sc.series[i] = n;
  else { n.id = uid(); s.until = addDays(cut, -1); sc.series.push(n); }
  return { key: n.root + '@' + (n.repeat === 'once' ? 'once' : date), seriesId: n.id };
}

export function deleteOcc(sc, occ, scope) {
  const s = sc.series.find(x => x.id === occ.seriesId);
  if (s.repeat !== 'once' && scope === 'one') { s.ex[occ.orig] = { cancelled: true }; return; }
  const cut = occ.orig;
  if (s.repeat === 'once' || cut <= s.from) sc.series = sc.series.filter(x => x !== s);
  else { s.until = addDays(cut, -1); for (const d in s.ex) if (d >= cut) delete s.ex[d]; }
}

export function copySemester(sc, fromId, toId) {
  const old = sc.semesters.find(x => x.id === fromId), to = sc.semesters.find(x => x.id === toId);
  // بس اللي كان مستمر لنهاية الفصل القديم، مو النسخ الملغية في نصه
  const list = sc.series.filter(s => s.semesterId === fromId && s.repeat !== 'once' && (!s.until || s.until >= old.end));
  for (const s of list) { const id = uid(); sc.series.push({ ...JSON.parse(JSON.stringify(s)), id, root: id, semesterId: toId, from: to.start, until: null, ex: {} }); }
  return list.length;
}
