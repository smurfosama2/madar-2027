// node --test tests/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as C from '../js/core.js';
import * as S from '../js/schedule.js';
import * as T from '../js/time.js';
import * as cfg from '../js/config.js';
import { WISDOM, wisdomOf } from '../js/wisdom.js';
import { merge3 } from '../js/merge.js';
import { makeIcs } from '../js/reminders.js';

const at = (d, hm) => T.instant(d, T.parseHM(hm));
const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
const start = '2027-01-03'; // أحد
const habit = (id, kind) => ({ id, title: 'عادة ' + id, min: '', kind, status: 'active', target: 1, max: 0 });
const fresh = (now = at(start, '08:00')) => { const s = C.newState(now); s.habits = [...[1, 2, 3, 4, 5].map(i => habit('d' + i, 'daily')), ...[1, 2, 3].map(i => habit('w' + i, 'weekly'))]; C.rollover(s, now); return s; };
const off = {};
const on = (s, d) => S.occurrences(s.schedule, d, s.settings.offsets);
const titles = (s, d) => on(s, d).map(o => o.title);
const add = (s, f) => S.addSeries(s.schedule, { from: start, ...f });
const sem = (s, id, a, b) => s.schedule.semesters.push({ id, title: id, start: a, end: b });
const tick = (s, d, n) => s.days[d].habits.filter(h => h.kind === 'daily').slice(0, n).forEach(h => { s.days[d].marks[h.id] = ['m']; });

test('المواقيت: فرق أقصاه دقيقتين عن المنشور في 4 تواريخ', () => {
  // المنشور لجدة: edarabia (أم القرى) ليناير وأبريل ويوليو، و athkarapp لأكتوبر
  for (const [d, f, m] of [['2027-01-01', '05:40', '17:52'], ['2026-04-03', '05:00', '18:39'], ['2027-07-01', '04:18', '19:11'], ['2026-10-15', '05:03', '18:00']]) {
    const t = T.prayerTimes(d);
    assert.ok(Math.abs(t.fajr - T.parseHM(f)) <= 2, `${d} fajr ${T.hhmm(t.fajr)}`);
    assert.ok(Math.abs(t.maghrib - T.parseHM(m)) <= 2, `${d} maghrib ${T.hhmm(t.maghrib)}`);
  }
  assert.equal(T.prayerTimes('2027-01-01', { fajr: 3 }).fajr, T.prayerTimes('2027-01-01').fajr + 3);
  const r = T.prayerTimes('2027-02-15'); assert.equal(T.hijriMonth('2027-02-15'), 9); assert.equal(r.isha - r.maghrib, 120);
});

test('اليوم يبدأ من الفجر ويتأثر بالتعديل اليدوي', () => {
  const f = T.prayerTimes(start).fajr;
  assert.equal(T.appDay(T.instant(start, f - 1)), '2027-01-02');
  assert.equal(T.appDay(T.instant(start, f)), start);
  assert.equal(T.appDay(T.instant(start, f), { fajr: 5 }), '2027-01-02');
  assert.equal(T.appDay(at(start, '00:30')), '2027-01-02');
  assert.equal(T.calDate(at(start, '00:30')), start);
});

test('السلسلة: تجمّد بيوم، وترجع صفر بيومين، واليوم الحالي ما يضر', () => {
  const s = fresh(), d = i => T.addDays(start, i);
  for (let i = 0; i < 6; i++) C.rollover(s, at(d(i), '09:00'));
  tick(s, d(0), 5); tick(s, d(1), 4);
  assert.deepEqual(C.streak(s.days, d(2)), { count: 2, frozen: false });
  tick(s, d(2), 3); // 60% أقل من 70
  assert.deepEqual(C.streak(s.days, d(3)), { count: 2, frozen: true });
  tick(s, d(3), 5);
  assert.deepEqual(C.streak(s.days, d(4)), { count: 3, frozen: false });
  assert.deepEqual(C.streak(s.days, d(5)), { count: 3, frozen: true });
  C.rollover(s, at(d(6), '09:00'));
  assert.deepEqual(C.streak(s.days, d(6)), { count: 0, frozen: false });
});

test('تعديل العادات والنسبة والأهداف ما يغيّر الأيام السابقة، والأيام اللي ما انفتح فيها التطبيق تنحسب', () => {
  const s = fresh(), next = T.addDays(start, 1), now = at(next, '09:00');
  C.addGoal(s, { title: 'g', pillar: 'x', unit: '', target: 10, current: 0, deadline: null, quarter: 1 }, at(start, '08:10'));
  tick(s, start, 4); C.rollover(s, at(start, '09:00'));
  const before = JSON.stringify(s.days[start]), str = C.streak(s.days, start);
  C.rollover(s, now);
  C.editHabit(s, s.habits[0], { status: 'paused' }, 'سبب', now);
  C.editHabit(s, s.habits[1], { title: 'جديد' }, '', now);
  C.editGoal(s, s.goals[0], { target: 99 }, 'r', now);
  s.settings.threshold = 95; C.rollover(s, now);
  assert.equal(JSON.stringify(s.days[start]), before);
  assert.equal(C.streak(s.days, start).count, str.count);
  assert.equal(s.days[next].habits.length, 7); // 8 ناقص الموقّفة
  assert.equal(s.days[next].goals[0].target, 99);
  assert.deepEqual(s.log.filter(l => l.field === 'target').map(l => [l.from, l.to, l.reason]), [[10, 99, 'r']]);
  C.rollover(s, at(T.addDays(start, 5), '09:00'));
  assert.equal(Object.keys(s.days).length, 6);
  assert.equal(C.streak(s.days, T.addDays(start, 5)).count, 0);
});

test('التوقيف والاستئناف: الموقّف خارج النسبة، واللي كل عاداته موقّفة محايد', () => {
  const s = fresh();
  tick(s, start, 2);
  assert.equal(C.dayStats(s.days[start]).pct, 40);
  s.habits.filter(h => h.kind === 'daily' && !s.days[start].marks[h.id]).forEach(h => C.editHabit(s, h, { status: 'paused' }, '', at(start, '09:00')));
  C.rollover(s, at(start, '09:00'));
  assert.equal(C.dayStats(s.days[start]).pct, 100);
  const d2 = T.addDays(start, 1); C.rollover(s, at(d2, '09:00'));
  s.habits.forEach(h => { h.status = 'paused'; }); C.rollover(s, at(d2, '09:00'));
  for (let i = 2; i < 6; i++) C.rollover(s, at(T.addDays(start, i), '09:00'));
  assert.deepEqual(C.streak(s.days, T.addDays(start, 5)), { count: 1, frozen: false });
});

test('وتيرة الهدف: التوقيف ما ينحسب، والتعديل يبدأ من اليوم', () => {
  const s = fresh(), day = n => at(T.addDays(start, n), '12:00'), d = n => T.addDays(start, n);
  const g = C.addGoal(s, { title: 'كتب', pillar: 'x', unit: '', target: 10, current: 0, deadline: d(100), quarter: 1 }, day(0));
  assert.equal(C.behind(g, d(5)), false); assert.equal(C.behind(g, d(50)), true);
  C.editGoal(s, g, { status: 'paused' }, '', day(50)); assert.equal(C.behind(g, d(90)), false);
  C.editGoal(s, g, { status: 'active' }, '', day(90)); assert.equal(C.behind(g, d(90)), false);
  g.snooze = d(99); assert.equal(C.behind(g, d(98)), false); g.snooze = null; assert.equal(C.behind(g, d(98)), true);
  const w = C.addGoal(s, { title: 'وزن', pillar: 'x', unit: '', target: 80, current: 90, deadline: d(100), quarter: 1 }, day(0));
  w.current = 85; assert.equal(C.goalProgress(w), 0.5); assert.equal(C.behind(w, d(40)), false);
});

test('المؤقت: صح بعد إعادة التحميل، والدقايق تنحسب مرة', () => {
  let s = fresh(); const t0 = at(start, '10:00');
  C.startFocus(s, 'وسم', 25, 5, t0);
  s = C.clone(s); // إعادة تحميل
  assert.equal(C.focusLeft(s.focus.current, t0 + 10 * 6e4), 15 * 6e4);
  assert.equal(C.advanceFocus(s, t0 + 24 * 6e4), null);
  const twin = C.clone(s);
  assert.equal(C.advanceFocus(s, t0 + 26 * 6e4), 'work'); assert.equal(s.focus.current.phase, 'rest');
  assert.equal(C.advanceFocus(s, t0 + 26 * 6e4), null);
  twin.focus.sessions = C.clone(s.focus.sessions); C.advanceFocus(twin, t0 + 600 * 6e4); // نافذة ثانية بنفس الجلسة
  assert.equal(twin.focus.sessions.length, 1); assert.equal(twin.focus.current, null);
  C.startFocus(s, 'وسم', 50, 10, t0 + 60 * 6e4); C.pauseFocus(s, t0 + 70 * 6e4); s = C.clone(s);
  assert.equal(C.advanceFocus(s, t0 + 900 * 6e4), null);
  C.resumeFocus(s, t0 + 200 * 6e4); assert.equal(C.stopFocus(s, t0 + 205 * 6e4), 15);
  assert.deepEqual(s.focus.sessions.map(x => x.min), [25, 15]);
});

test('التكرار: مرة، يومي، أيام محددة، أسبوعي، مع نهاية', () => {
  const s = fresh();
  add(s, { title: 'once' }); add(s, { title: 'daily', repeat: 'daily', until: '2027-01-05' });
  add(s, { title: 'days', repeat: 'days', days: [1, 3] }); add(s, { title: 'weekly', repeat: 'weekly' });
  const got = Array.from({ length: 8 }, (_, i) => titles(s, T.addDays(start, i)).sort().join());
  assert.deepEqual(got, ['daily,once,weekly', 'daily,days', 'daily', 'days', '', '', '', 'weekly']);
});

test('هذي المرة بس / من الآن وطالع: التعديل والحذف والنقل ليوم ثاني', () => {
  const s = fresh(), sc = s.schedule, w = i => T.addDays(start, 7 * i);
  add(s, { title: 'A', repeat: 'weekly', timing: { start: 600 } });
  S.editOcc(sc, on(s, w(1))[0], { title: 'B', date: T.addDays(w(1), 1) }, 'one');
  assert.deepEqual([titles(s, w(0)), titles(s, w(1)), titles(s, T.addDays(w(1), 1)), titles(s, w(2))], [['A'], [], ['B'], ['A']]);
  S.editOcc(sc, on(s, w(3))[0], { title: 'C', timing: { start: 700 } }, 'all');
  assert.deepEqual([titles(s, w(2)), titles(s, w(3)), titles(s, w(4))], [['A'], ['C'], ['C']]);
  assert.deepEqual(titles(s, T.addDays(w(1), 1)), ['B']);
  S.deleteOcc(sc, on(s, w(4))[0], 'one'); assert.deepEqual([titles(s, w(4)), titles(s, w(5))], [[], ['C']]);
  S.deleteOcc(sc, on(s, w(6))[0], 'all'); assert.deepEqual([titles(s, w(5)), titles(s, w(6)), titles(s, w(9))], [['C'], [], []]);
  const s2 = fresh(); add(s2, { title: 'D', repeat: 'days', days: [0, 2] });
  S.editOcc(s2.schedule, on(s2, w(1))[0], { date: T.addDays(w(1), 1) }, 'all'); // الأحد صار الاثنين
  assert.deepEqual([0, 1, 2].map(i => titles(s2, T.addDays(w(1), i)).length), [0, 1, 1]);
  assert.deepEqual(titles(s2, w(0)), ['D']);
});

test('الأيام السابقة مجمّدة مهما تغيّر الجدول أو الفصل أو الإجازة أو المواقيت', () => {
  const s = fresh(); sem(s, 'f1', '2027-01-01', '2027-06-01');
  add(s, { title: 'L', type: 'lecture', repeat: 'daily', semesterId: 'f1' }); add(s, { title: 'P', repeat: 'daily', timing: { prayer: 'maghrib', offset: 15 } });
  const now = at('2027-01-10', '00:10'); C.rollover(s, now);
  const past = JSON.stringify(on(s, '2027-01-08'));
  s.schedule.holidays.push({ id: 'h', title: 'h', start: '2027-01-01', end: '2027-01-30' });
  s.schedule.semesters[0].end = '2027-01-05'; s.settings.offsets.maghrib = 9; s.schedule.series = []; C.rollover(s, now);
  assert.equal(JSON.stringify(on(s, '2027-01-08')), past); assert.equal(JSON.parse(past).length, 2);
  assert.deepEqual(on(s, '2027-01-10'), []);
});

test('الفصل يوقف المحاضرات لحالها، والنسخ لفصل جديد', () => {
  const s = fresh(); sem(s, 'f1', '2027-01-10', '2027-01-20'); sem(s, 'f2', '2027-02-01', '2027-05-01');
  add(s, { title: 'L', type: 'lecture', repeat: 'days', days: [0, 1, 2, 3, 4], semesterId: 'f1' });
  assert.deepEqual(['2027-01-04', '2027-01-10', '2027-01-20', '2027-01-21'].map(d => titles(s, d).length), [0, 1, 1, 0]);
  S.editOcc(s.schedule, on(s, '2027-01-17')[0], { title: 'L2' }, 'all');
  assert.equal(S.copySemester(s.schedule, 'f1', 'f2'), 1);
  assert.deepEqual([titles(s, '2027-01-31'), titles(s, '2027-02-01'), titles(s, '2027-05-02'), titles(s, '2027-01-12')], [[], ['L2'], [], ['L']]);
});

test('الإجازة تخفي المحاضرات بس، وترجع لو انحذفت', () => {
  const s = fresh();
  add(s, { title: 'L', type: 'lecture', repeat: 'daily' }); add(s, { title: 'G', type: 'gym', repeat: 'daily' }); add(s, { title: 'تعويض', type: 'lecture', from: '2027-01-06' });
  s.schedule.holidays.push({ id: 'h', title: 'h', start: '2027-01-05', end: '2027-01-06' });
  assert.deepEqual(titles(s, '2027-01-05'), ['G']); assert.deepEqual(titles(s, '2027-01-06').sort(), ['G', 'تعويض'].sort()); assert.equal(titles(s, '2027-01-07').length, 2);
  s.schedule.holidays = []; assert.equal(titles(s, '2027-01-05').length, 2);
});

test('التعارضات وعبور منتصف الليل والأوقات الفاضية', () => {
  const s = fresh(), sc = s.schedule;
  const n = add(s, { title: 'ليل', timing: { start: 1380 }, dur: 150 }); // 11م إلى 1:30ص
  const m = add(s, { title: 'فجر', from: '2027-01-04', timing: { start: 60 }, dur: 60 });
  add(s, { title: 'ملاصق', from: '2027-01-04', timing: { start: 90 }, dur: 30 });
  assert.deepEqual(S.conflicts(sc, n.id, off, start).map(c => c.title), ['فجر']);
  assert.deepEqual(S.conflicts(sc, m.id, off, start).map(c => c.title).sort(), ['ليل', 'ملاصق'].sort());
  const items = S.dayItems(sc, '2027-01-04', off);
  assert.deepEqual([items[0].title, items[0].top, items[0].bottom, items[0].spill], ['ليل', 0, 90, true]);
  assert.equal(S.dayItems(sc, start, off)[0].bottom, 1440);
  assert.equal(S.layout(items).find(i => i.title === 'فجر').cols, 2); assert.equal(S.layout(items).find(i => i.title === 'ليل').cols, 2);
  assert.deepEqual(S.gaps(items, 0, 180), [{ start: 120, end: 180 }]);
  assert.deepEqual(S.gaps([{ top: 100, bottom: 200 }, { top: 229, bottom: 300 }, { top: 330, bottom: 400 }], 71, 400), [{ start: 300, end: 330 }]);
  assert.equal(S.freeSlot(sc, '2027-01-04', off, 0, 60), 120);
});

test('بعد الصلاة: الوقت يتبع المغرب كل يوم', () => {
  const s = fresh(); add(s, { title: 'قراءة', repeat: 'daily', timing: { prayer: 'maghrib', offset: 15 } });
  for (const d of ['2027-01-03', '2027-04-01', '2027-07-01']) assert.equal(on(s, d)[0].start, T.prayerTimes(d).maghrib + 15);
  s.settings.offsets.maghrib = 4; assert.equal(on(s, '2027-04-01')[0].start, T.prayerTimes('2027-04-01').maghrib + 19);
});

test('العادة المرتبطة ما تنحسب مرتين أبدًا', () => {
  const s = fresh(), now = at(start, '20:00'), weekly = { type: 'habit', id: 'w1', amount: 1 }, count = () => C.weeklyCount(s.days, 'w1', start);
  add(s, { title: 'أسبوعي', link: weekly }); const o = () => on(s, start)[0];
  C.applyDone(s, o(), now); C.applyDone(s, o(), now); assert.equal(count(), 1);
  C.undoDone(s, o(), now); C.undoDone(s, o(), now); assert.equal(count(), 0);
  C.bumpWeekly(s.days[start], 'w1', 1); assert.equal(C.applyDone(s, o(), now).absorbed, true); assert.equal(count(), 1);
  // منجز ثم صار متكرر: المفتاح يتغير والعلامة تنتقل معه
  const old = o().key, { key } = S.editOcc(s.schedule, o(), { repeat: 'daily' }, 'all'); C.renameKey(s, old, key);
  assert.equal(o().key, key); assert.equal(C.applyDone(s, o(), now).dup, true); assert.equal(count(), 1);
  C.undoDone(s, o(), now); assert.equal(count(), 1); // العلامة اليدوية تبقى
  // عادة يومية: عنصرين مرتبطين = عادة وحدة
  const r = { type: 'habit', id: 'd4', amount: 1 }; add(s, { title: 'x', link: r }); add(s, { title: 'y', link: r });
  const [x, y] = ['x', 'y'].map(t => on(s, start).find(q => q.title === t));
  C.applyDone(s, x, now); C.applyDone(s, y, now); assert.equal(C.dayStats(s.days[start]).done, 1);
  C.undoDone(s, x, now); assert.equal(C.dayStats(s.days[start]).done, 1); C.undoDone(s, y, now); assert.equal(C.dayStats(s.days[start]).done, 0);
});

test('عنصر قبل الفجر يُحسب لليوم اللي قبله، وعناصر الجدول ما تدخل النسبة، والمستقبل ما ينعلّم', () => {
  const s = fresh(), next = '2027-01-04', now = at(next, '02:30');
  C.rollover(s, now);
  add(s, { title: 'ليلي', from: next, timing: { start: 120 }, dur: 30, link: { type: 'habit', id: 'd5', amount: 1 } }); add(s, { title: 'عادي', from: next, timing: { start: 60 }, dur: 30 });
  C.applyDone(s, on(s, next)[1], now); assert.equal(s.days[start].marks.d5.length, 1);
  const p = C.dayStats(s.days[start]).pct; assert.equal(C.applyDone(s, on(s, next)[0], now).ok, true); assert.equal(C.dayStats(s.days[start]).pct, p);
  add(s, { title: 'بعدين', from: '2027-01-09' }); assert.equal(C.applyDone(s, on(s, '2027-01-09')[0], now).ok, false);
});

test('ربط هدف: الإلغاء يرجّع نفس الكمية حتى لو تغيّر الربط', () => {
  const s = fresh(), now = at(start, '20:00'), g = C.addGoal(s, { title: 'g', pillar: 'x', unit: '', target: 10, current: 1, deadline: null, quarter: 1 }, now);
  const q = add(s, { title: 'z', link: { type: 'goal', id: g.id, amount: 2.5 } });
  C.applyDone(s, on(s, start)[0], now); assert.equal(g.current, 3.5);
  q.link = null; C.undoDone(s, on(s, start)[0], now); assert.equal(g.current, 1);
});

test('الاستيراد: يقبل نسختنا ويرفض الخربانة', () => {
  const s = fresh(), now = at(start, '20:00');
  sem(s, 'f1', '2027-01-01', '2027-06-01'); add(s, { title: '<img src=x onerror=alert(1)>', repeat: 'days', days: [1, 2], semesterId: 'f1' }); add(s, { title: 'k', link: { type: 'habit', id: 'w1', amount: 1 } });
  S.editOcc(s.schedule, on(s, '2027-01-04')[0], { title: 'q', timing: { prayer: 'isha', offset: 0 } }, 'one'); S.deleteOcc(s.schedule, on(s, '2027-01-05')[0], 'one');
  C.applyDone(s, on(s, start)[0], now); C.startFocus(s, 'وسم', 25, 5, now); C.advanceFocus(s, now + 26 * 6e4);
  C.addGoal(s, { title: 'g', pillar: 'x', unit: '', target: 10, current: 1, deadline: null, quarter: 1 }, now); C.rollover(s, at('2027-01-06', '10:00'));
  s.reviews[start] = { a: ['1', '2', '3'], at: now, stats: C.weekStats(s, start, '2027-01-06') };
  const ok = C.exportText(s, now); assert.deepEqual(C.parseImport(ok).state, C.clone(s));
  const bad = f => { const x = JSON.parse(ok); f(x); return () => C.parseImport(JSON.stringify(x)); };
  assert.throws(() => C.parseImport('{'), /JSON/);
  for (const f of [x => { x.app = 'x'; }, x => { x.data = null; }, x => { x.data.schema = 99; }, x => { x.data.schema = '1'; }, x => { delete x.data.habits; }, x => { x.data.habits[0].target = 'ثلاثة'; }, x => { x.data.habits.push(x.data.habits[0]); }, x => { x.data.schedule.series[0].type = 'constructor'; }, x => { x.data.schedule.series[0].timing = { start: 9999 }; },
    x => { x.data.days['2027-13-01'] = x.data.days[start]; }, x => { x.data.schedule.frozenThrough = '0001-01-01'; }, x => { x.data.settings.offsets.fajr = 500; }, x => { x.data.goals[0].deadline = 'غدًا'; }, x => { x.data.days[start].marks = JSON.parse('{"__proto__":["m"]}'); }]) assert.throws(bad(f));
});

test('يبدأ فاضي: ما فيه عادات ولا أهداف ولا محاور ولا عناصر جاهزة', () => {
  const s = C.newState(at(start, '08:00')), sc = s.schedule;
  for (const l of [s.habits, s.goals, s.pillars, s.tasks, s.log, sc.series, sc.semesters, sc.holidays]) assert.deepEqual(l, []);
  assert.ok(sc.presets.every(x => x.link === null)); C.rollover(s, at(start, '08:00')); assert.equal(C.streak(s.days, start).count, 0);
  assert.deepEqual(C.parseImport(C.exportText(s, 1)).state, C.clone(s));
});

test('الحذف وتغيير الأسماء: الروابط تنفك والأيام السابقة تبقى', () => {
  const s = fresh(), now = at('2027-01-04', '09:00'); tick(s, start, 5); C.rollover(s, now); const before = JSON.stringify(s.days[start]);
  const g = C.addGoal(s, { title: 'g', pillar: 'محور', unit: '', target: 10, current: 0, deadline: null, quarter: 1 }, now); s.pillars = ['محور']; s.tags = ['أ'];
  const x = add(s, { title: 'x', tag: 'أ', link: { type: 'habit', id: 'd1', amount: 1 } }); C.startFocus(s, 'أ', 25, 5, now); C.stopFocus(s, now + 3e5);
  C.editHabit(s, s.habits[0], { title: 'ثاني' }, '', now); C.removeItem(s, 'habit', 'd1'); C.rollover(s, now);
  assert.equal(x.link, null); assert.equal(s.log.some(l => l.id === 'd1'), false); assert.equal(s.days['2027-01-04'].habits.length, 7); assert.equal(JSON.stringify(s.days[start]), before);
  C.renameLabel(s, 'pillars', 'محور', 'جديد'); C.renameLabel(s, 'tags', 'أ', 'ب'); assert.deepEqual([g.pillar, x.tag, s.focus.sessions[0].tag, s.tags], ['جديد', 'ب', 'ب', ['ب']]);
  C.renameLabel(s, 'pillars', 'جديد', null); C.renameLabel(s, 'tags', 'ب', null); assert.deepEqual([g.pillar, x.tag, s.pillars, s.tags], ['', '', [], []]);
  C.removeItem(s, 'goal', g.id); assert.equal(s.goals.length, 0); assert.equal(C.isName('constructor'), false); C.parseImport(C.exportText(s, 1));
});

test('الشبكة: ما يتصل إلا cloud.js، وبعناوين Firebase الثلاثة بس', () => {
  for (const f of readdirSync(new URL('js', root))) if (f !== 'cloud.js') assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|RTCPeer|document\.cookie|\bimport\s*\(/.test(read('js/' + f)), f);
  assert.equal(read('sw.js').match(/fetch\(/g).length, 1); const hosts = ['https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://firestore.googleapis.com'];
  assert.equal(read('index.html').match(/connect-src ([^;]+);/)[1], hosts.join(' ')); assert.equal(read('js/cloud.js').match(/\bfetch\(/g).length, 1); assert.deepEqual(new Set(read('js/cloud.js').match(/https:\/\/[\w.]+/g)), new Set(hosts));
});

test('الترحيل بين النسخ يحافظ على البيانات، ويرفض الأحدث', () => {
  assert.deepEqual(C.migrate({ schema: 1, a: 5 }, { 1: s => ({ ...s, b: 1 }), 2: s => ({ ...s, c: s.a }) }, 3), { schema: 3, a: 5, b: 1, c: 5 });
  assert.throws(() => C.migrate({ schema: 9 }), /أحدث/);
});

test('الملفات الثابتة: الاسم والنسخة والكاش والمسارات', () => {
  const m = JSON.parse(read('manifest.webmanifest')), sw = read('sw.js');
  assert.equal(m.name, cfg.APP_NAME); assert.equal(m.short_name, cfg.APP_NAME); assert.equal(m.scope, './'); assert.equal(m.start_url, './');
  assert.ok(sw.includes(`const VERSION = '${cfg.VERSION}'`)); assert.ok(sw.includes("PREFIX = 'madar2027-'"));
  for (const k of [cfg.KEY, cfg.CORRUPT_KEY, cfg.PRE_MIGRATE_KEY]) assert.ok(k.startsWith('madar2027'));
  for (const dir of ['js', 'css', 'fonts', 'icons']) for (const f of readdirSync(new URL(dir, root))) if (!f.endsWith('.txt')) assert.ok(sw.includes(`'${dir}/${f}'`), `${f} مو في كاش sw.js`);
  for (const f of readdirSync(new URL('js', root))) assert.ok(!(f === 'cloud.js' ? /innerHTML|insertAdjacentHTML/ : /innerHTML|insertAdjacentHTML|https?:\/\/(?!www\.w3\.org)/).test(read('js/' + f)), f);
});

test('المحاسبة: السبب ينحفظ مع اليوم، ويختفي لو سويتها، وينعد في الأسبوع', () => {
  const s = fresh(), a = add(s, { title: 'موعد', timing: { start: 540 } }), now = at(start, '20:00'), day = s.days[start];
  add(s, { title: 'لسه ما جا', timing: { start: 1260 } });
  assert.deepEqual(C.duties(s, start, now).filter(x => x.kind === 'item').map(x => x.title), ['موعد']);
  C.setWhy(day, 'd1', 'عادة d1', 'نسيت'); C.setWhy(day, a.id + '@once', 'موعد', 'نسيت'); C.setWhy(day, 'd2', 'عادة d2', 'تعبان');
  assert.deepEqual(C.whyWeek(s, start, now).map(x => [x.reason, x.n]), [['نسيت', 2], ['تعبان', 1]]);
  C.toggleHabit(day, 'd1'); assert.equal(C.whyWeek(s, start, now)[0].n, 1);
  C.rollover(s, at('2027-01-04', '09:00')); assert.equal(s.days[start].why.d2.r, 'تعبان');
  assert.equal(C.parseImport(C.exportText(s, now)).state.days[start].why.d2.r, 'تعبان');
  s.days[start].why.d2 = 'x'; assert.throws(() => C.validate(s), /الأيام/);
});

test('ملف التذكيرات: وقت صحيح وتنبيه، وما يكرر، ويحترم الإجازة', () => {
  const s = fresh(), now = at(start, '08:00');
  add(s, { title: 'محاضرة، قاعة', type: 'lecture', timing: { start: 600 }, dur: 60, repeat: 'daily', from: start });
  s.schedule.holidays.push({ id: 'h', title: 'إجازة', start: '2027-01-05', end: '2027-01-06' });
  s.habits[0].remind = '07:00'; s.settings.remind = { before: 30, review: true, days: 14 };
  const { count, text } = makeIcs(s, now), flat = text.replace(/\r\n /g, '');
  assert.equal(count, 12 + 1 + 1); assert.match(flat, /DTSTART:20270103T070000Z\r\nDTEND:20270103T080000Z\r\nSUMMARY:محاضرة، قاعة/); assert.match(flat, /TRIGGER:-PT30M/);
  assert.match(flat, /DTSTART:20270104T040000Z[\s\S]*?RRULE:FREQ=DAILY;UNTIL=20270116T205900Z/); assert.match(flat, /DTSTART:20270108T140000Z/); assert.ok(!flat.includes('DTSTART:20270105T07'));
  const ids = flat.match(/UID:.*/g); assert.equal(new Set(ids).size, ids.length); assert.ok(text.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
  assert.equal(makeIcs({ ...s, settings: { ...s.settings, remind: { before: -1, review: false, days: 14 } } }, now).count, 1);
});

test('النظام: اليومي بآخر 7 أيام والأسبوعي بالأسبوع، وحذف العادة يشيلها منه', () => {
  const s = fresh(), g = C.addGoal(s, { title: 'هدف', pillar: '', target: 10, unit: 'كتاب', current: 0, deadline: null, quarter: 1 }, at(start, '09:00'));
  assert.equal(C.systemStats(s, g, start).pct, null);
  g.system = ['d1', 'w1', 'ghost']; s.days[start].marks.d1 = ['m']; C.rollover(s, at('2027-01-04', '09:00')); s.days['2027-01-04'].marks.w1 = ['m'];
  assert.deepEqual(C.systemStats(s, g, '2027-01-04').list.map(x => [x.n, x.of]), [[1, 2], [1, 1]]); assert.equal(C.systemStats(s, g, '2027-01-04').pct, 75);
  assert.deepEqual(C.validate(s).goals[0].system, g.system); C.removeItem(s, 'habit', 'd1'); assert.deepEqual(g.system, ['w1', 'ghost']);
});

test('حكمة اليوم: عربي وإنجليزي ومصدر، وكل حكمة تطلع مرة قبل الإعادة', () => {
  for (const w of WISDOM) { assert.equal(w.length, 3); assert.match(w[0], /[\u0600-\u06ff]/); assert.match(w[1], /[a-z]/); assert.ok(w[2]); }
  assert.equal(new Set(WISDOM.map((_, i) => wisdomOf(T.addDays(start, i)))).size, WISDOM.length); assert.ok(wisdomOf('2026-12-01'));
});

test('الدمج: تعديلات الجهازين تبقى، والحذف ينفذ، ونفس الحقل ياخذ الأحدث', () => {
  const base = fresh(), m = JSON.parse(JSON.stringify(base)), t = JSON.parse(JSON.stringify(base)), now = at(start, '10:00');
  C.addHabit(m, { title: 'من الجوال', min: '', kind: 'daily', target: 1, max: 0 }, now); C.addHabit(t, { title: 'من الآيباد', min: '', kind: 'daily', target: 1, max: 0 }, now);
  C.toggleHabit(m.days[start], 'd1'); C.toggleHabit(t.days[start], 'd2'); C.removeItem(t, 'habit', 'w1'); m.settings.theme = 'light'; t.settings.threshold = 50; m.habits[0].title = 'أ'; t.habits[0].title = 'ب';
  m.draft[start] = ['واحد', '', 'واحد']; add(m, { title: 'موعد', timing: { start: 600 } }); add(t, { title: 'محاضرة', timing: { start: 660 } });
  for (const mine of [true, false]) {
    const r = C.validate(merge3(base, m, t, mine)), names = r.habits.map(x => x.title);
    assert.ok(names.includes('من الجوال') && names.includes('من الآيباد') && !r.habits.some(x => x.id === 'w1')); assert.equal(names.includes('أ'), mine);
    assert.deepEqual([r.days[start].marks.d1, r.days[start].marks.d2, r.settings.theme, r.settings.threshold, r.draft[start], r.schedule.series.length], [['m'], ['m'], 'light', 50, ['واحد', '', 'واحد'], 2]);
  }
  assert.deepEqual(merge3({ w: ['m'] }, { w: ['m', 'm'] }, { w: ['m', 'k'] }, true).w.sort(), ['k', 'm', 'm']);
  assert.deepEqual(merge3({ timing: { start: 1 } }, { timing: { prayer: 'asr', offset: 5 } }, { timing: { start: 2 } }, true).timing, { prayer: 'asr', offset: 5 });
});
