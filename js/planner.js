// واجهة جدولي: شبكة الساعات، السحب، نموذج العنصر
import { applyDone, canCorrect, clone, renameKey, undoDone } from './core.js';
import { addSeries, conflicts, dayItems, deleteOcc, editOcc, freeSlot, gaps, layout, occurrences, REPEATS, TYPES } from './schedule.js';
import { mutate, store } from './store.js';
import { addDays, appDay, calDate, fmtDay, fmtDur, fmtHijri, fmtMonth, fmtRange, fmtShort, fmtTime, hhmm, minuteOf, parseHM, prayerTimes, PRAYERS, weekday, weekStart } from './time.js';
import { btn, chips, choose, field, h, icon, iconBtn, input, select, sheet, toast } from './ui.js';
import { linkOptions, openSetup, rangeForm, tagSelect } from './manage.js';
import { begin } from './focus.js';

const PX = 60; // ارتفاع الساعة: كل دقيقة بكسل
const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
let mode = null, date = calDate(Date.now()), scroll = null, suppressClick = false;

const cal = () => calDate(Date.now());
const off = () => store.s.settings.offsets;
const sched = () => store.s.schedule;
const STUDY = ['lecture', 'lab', 'training'];
const PASSIVE = ['lecture', 'lab', 'training', 'work']; // ما نسأل عنها "فاتتك؟"
export const follow = () => { date = cal(); scroll = null; };
const show = d => { date = d; store.render(); }; // التمرير يبقى على نفس الساعة
const isMissed = (o, now) => o.endAt <= now && !sched().status[o.key];
export const markable = o => { const t = appDay(Date.now(), off()), d = appDay(o.startAt, off()); return d <= t && canCorrect(d, t); };
const range = o => fmtRange(o.start, o.end);
const VIEWS = { day: 'يوم', three: '3 أيام', week: 'أسبوع', month: 'شهر' };
export const goCalendar = () => { follow(); document.dispatchEvent(new CustomEvent('goto', { detail: 'calendar' })); };

export function missedItem() { // آخر شي فات وقته وما تعلّم
  const now = Date.now(), today = cal();
  return [addDays(today, -1), today].flatMap(d => occurrences(sched(), d, off())).filter(o => !PASSIVE.includes(o.type) && isMissed(o, now) && markable(o)).pop();
}
const turn = by => {
  if (mode !== 'month') return show(addDays(date, by * { day: 1, three: 3, week: 7 }[mode]));
  const first = date.slice(0, 8) + '01'; show(addDays(first, by > 0 ? 32 : -1).slice(0, 8) + '01');
};

export function view() {
  mode ??= store.s.settings.view || 'day'; // آخر عرض اختاره
  const today = cal(), from = mode === 'week' ? weekStart(date) : date, dates = Array.from({ length: { day: 1, three: 3 }[mode] || 7 }, (_, i) => addDays(from, i));
  return h('div', { class: 'page plan' },
    h('header', { class: 'cal-head' },
      h('div', { class: 'cal-title' }, h('h1', null, fmtMonth(date)), h('small', null, fmtHijri(date))),
      btn('اليوم', () => { follow(); store.render(); }, 'small', { 'aria-label': 'ارجع لليوم الحالي' }),
      iconBtn('prev', 'السابق', () => turn(-1)), iconBtn('next', 'التالي', () => turn(1))),
    h('div', { class: 'views' }, chips('العرض', Object.entries(VIEWS), mode, v => { mode = v; mutate(s => { s.settings.view = v; }); })),
    mode === 'month' ? month(today) : [mode === 'day' && heads(Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i)), today), grid(dates, today)],
    h('button', { type: 'button', class: 'fab', 'aria-label': 'أضف للجدول', onclick: () => quickAdd() }, icon('plus')));
}

const visible = o => !['skipped', 'moved'].includes(sched().status[o.key]?.s);
const holiday = d => sched().holidays.find(x => d >= x.start && d <= x.end);
const heads = (dates, today) => h('div', { class: 'heads' }, dates.map(d => {
  const kinds = [...new Set(dayItems(sched(), d, off()).filter(visible).map(o => o.type))].slice(0, 4);
  return h('button', { type: 'button', class: (d === today ? 'is-today' : '') + (mode === 'day' && d === date ? ' sel' : ''), 'data-k': 'hd' + d, 'aria-label': `${WD[weekday(d)]} ${fmtShort(d)}`, onclick: () => { mode = 'day'; show(d); } },
    h('small', null, WD[weekday(d)].replace('ال', '')), h('b', null, +d.slice(8)), holiday(d) ? h('em', null, holiday(d).title) : mode === 'day' && h('span', { class: 'dots' }, kinds.map(k => h('i', { class: 't-' + k }))));
}));

function month(today) {
  const first = date.slice(0, 8) + '01', start = weekStart(first), end = addDays(first, 32).slice(0, 8) + '01', cells = [];
  for (let d = start; d < end || weekday(d); d = addDays(d, 1)) cells.push(d);
  return h('div', { class: 'month', style: { gridTemplateRows: `auto repeat(${cells.length / 7}, minmax(72px, 1fr))` } }, WD.map(n => h('small', null, n.replace('ال', ''))), cells.map(d => {
    const items = dayItems(sched(), d, off()).filter(o => !o.spill && visible(o));
    return h('button', { type: 'button', class: (d.slice(0, 7) === first.slice(0, 7) ? '' : 'out') + (d === today ? ' is-today' : ''), 'aria-label': `${fmtDay(d)} ${fmtShort(d)}، ${items.length} عنصر`, onclick: () => { mode = 'day'; scroll = null; show(d); } },
      h('b', null, +d.slice(8)), items.slice(0, 3).map(o => h('span', { class: 't-' + o.type }, o.title)), items.length > 3 && h('small', null, '+' + (items.length - 3)));
  }));
}

function grid(dates, today) {
  const one = dates.length === 1, pt0 = prayerTimes(dates[0], off());
  const occs = new Map(), cols = dates.map(d => {
    const items = dayItems(sched(), d, off()), pt = prayerTimes(d, off()), past = d < today;
    const col = h('div', { class: 'col' + (past ? ' past' : '') + (d === today && !one ? ' cur' : ''), 'data-date': d });
    for (const p in PRAYERS) col.append(h('div', { class: 'prayer', style: { top: pt[p] / 60 * PX + 'px' } }));
    for (const o of layout(items)) {
      const id = `${d}|${o.key}`, st = sched().status[o.key]?.s, H = Math.max(22, (o.bottom - o.top) / 60 * PX - 2);
      occs.set(id, o);
      col.append(h('button', { type: 'button', class: `ev t-${o.type}${st ? ' ' + st : ''}${H < 40 ? ' tiny' : ''}`, 'data-ev': id, 'data-k': id, 'aria-label': `${o.title}، ${TYPES[o.type]}، ${range(o)}${st === 'done' ? '، تمّت' : ''}`, style: { top: o.top / 60 * PX + 'px', height: H + 'px', insetInlineStart: `calc(${o.col / o.cols * 100}% + 1px)`, width: `calc(${100 / o.cols}% - 3px)` }, onclick: e => { e.stopPropagation(); if (!suppressClick) details(o); } },
        h('b', null, (st === 'done' ? '✓ ' : '') + o.title), h('span', { class: 'ev-time' }, range(o)), o.location && h('span', null, o.location)));
    }
    if (d === today) { const line = h('div', { class: 'now', 'data-tick': true }); line.tick = n => { line.style.top = minuteOf(n) / 60 * PX + 'px'; }; col.append(line); }
    if (!past) col.addEventListener('click', e => {
      if (suppressClick) return;
      const start = Math.min(1410, Math.max(0, Math.floor((e.clientY - col.getBoundingClientRect().top) / PX * 2) * 30));
      itemForm({ date: d, timing: { start } });
    });
    return col;
  });
  const hours = Array.from({ length: 23 }, (_, i) => i + 1).filter(x => !Object.values(pt0).some(m => Math.abs(m - x * 60) < 15)); // الصلاة تاخذ مكان الساعة القريبة منها
  const wrap = h('div', { class: 'grid ' + (one ? 'single' : dates.length === 7 ? 'week' : 'three'), tabindex: 0, role: 'region', 'aria-label': 'شبكة الجدول' },
    !one && h('div', { class: 'grid-head' }, h('div', { class: 'corner' }), heads(dates, today)),
    h('div', { class: 'grid-body', style: { height: 24 * PX + 'px' } }, h('div', { class: 'gutter' }, hours.map(x => h('span', { style: { top: x * PX + 'px' } }, fmtTime(x * 60).replace(':00', ''))),
      Object.keys(PRAYERS).map(k => h('span', { class: 'pr', style: { top: pt0[k] / 60 * PX + 'px' } }, PRAYERS[k], h('br'), hhmm(pt0[k] % 720 < 60 ? pt0[k] % 720 + 720 : pt0[k] % 720).replace(/^0/, '')))), cols));
  wrap.addEventListener('scroll', () => { scroll = wrap.scrollTop; }, { passive: true });
  drag(wrap, occs, today);
  swipe(wrap);
  queueMicrotask(() => { // بعد ما تنضاف للصفحة
    const first = dates.flatMap(d => dayItems(sched(), d, off())).filter(o => !o.spill).map(o => o.start);
    wrap.scrollTop = scroll ?? Math.max(0, (dates.includes(today) ? minuteOf(Date.now()) - 90 : first.length ? Math.min(...first) - 30 : 420) / 60 * PX);
  });
  return wrap;
}
// سحبة جانبية = اليوم أو الأسبوع اللي بعده. في العربي "بعده" على اليسار، فالإصبع يتحرك لليمين
function swipe(el) {
  let at = null;
  el.addEventListener('touchstart', e => { at = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (!at || suppressClick) return;
    const dx = e.changedTouches[0].clientX - at[0], dy = e.changedTouches[0].clientY - at[1]; at = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) turn(dx > 0 ? 1 : -1);
  });
}

// ===== السحب: ضغطة مطوّلة باللمس، ومباشر بالماوس. التمرير العادي ما يتأثر =====
function drag(wrap, occs, today) {
  let g = null;
  const stop = () => { if (!g) return; clearTimeout(g.timer); cancelAnimationFrame(g.raf); g.el.classList.remove('dragging'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); g = null; };
  const start = () => { g.on = true; g.top0 = wrap.scrollTop; g.el.classList.add('dragging'); navigator.vibrate?.(15); g.raf = requestAnimationFrame(auto); };
  const auto = () => {
    if (!g?.on) return;
    const r = wrap.getBoundingClientRect(), v = g.y < r.top + 50 ? -7 : g.y > r.bottom - 50 ? 7 : 0;
    if (v) { wrap.scrollBy(0, v); update(); }
    g.raf = requestAnimationFrame(auto);
  };
  const update = () => {
    const { o } = g, dm = (g.y - g.y0 + wrap.scrollTop - g.top0) / PX * 60;
    if (g.mode === 'size') {
      g.dur = Math.max(15, Math.min(1440, Math.round((o.start + o.dur + dm) / 15) * 15 - o.start));
    } else {
      const col = document.elementsFromPoint(g.x, Math.max(wrap.getBoundingClientRect().top + 60, g.y)).map(x => x.closest?.('.col')).find(Boolean);
      if (col && col.dataset.date >= today && !wrap.classList.contains('single')) { g.date = col.dataset.date; if (g.el.parentNode !== col) col.append(g.el); }
      const t = o.start + dm, p = o.timing.prayer && prayerTimes(g.date, off())[o.timing.prayer], after = p && Math.round((t - p) / 15) * 15;
      if (p && after >= 0 && after <= 180) { g.timing = { prayer: o.timing.prayer, offset: after }; g.start = p + after; } // يبقى مربوط بالصلاة
      else { g.start = Math.max(0, Math.min(1425, Math.round(t / 15) * 15)); g.timing = { start: g.start }; }
      g.el.style.top = g.start / 60 * PX + 'px';
    }
    g.el.style.height = Math.max(22, g.dur / 60 * PX - 2) + 'px';
    const label = g.el.querySelector('.ev-time'); if (label) label.textContent = fmtRange(g.start, g.start + g.dur);
  };
  const move = e => {
    if (!g || e.pointerId !== g.id) return;
    g.x = e.clientX; g.y = e.clientY;
    if (!g.on) { const far = Math.hypot(g.x - g.x0, g.y - g.y0); if (far < (g.mouse ? 4 : 8)) return; if (!g.mouse) return stop(); start(); }
    update();
  };
  const cancel = () => { const on = g?.on; stop(); if (on) store.render(); };
  const up = () => {
    if (!g?.on) return stop();
    const { o, date: d, start: s, dur, timing } = g;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
    stop();
    if (d === o.date && s === o.start && dur === o.dur) return store.render();
    commit(o, { date: d, timing, dur });
  };
  wrap.addEventListener('pointerdown', e => {
    const el = e.target.closest('.ev'); if (!el || e.button || g) return;
    const o = occs.get(el.dataset.ev); if (o.spill || o.date < today) return;
    const r = el.getBoundingClientRect(), mouse = e.pointerType === 'mouse';
    g = { id: e.pointerId, el, o, mouse, mode: e.clientY > r.bottom - Math.min(24, r.height / 3) ? 'size' : 'move', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, date: o.date, start: o.start, dur: o.dur, timing: o.timing };
    if (!mouse) g.timer = setTimeout(start, 400);
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
  });
  wrap.addEventListener('touchmove', e => { if (g?.on) e.preventDefault(); }, { passive: false });
  wrap.addEventListener('contextmenu', e => { if (e.target.closest('.ev')) e.preventDefault(); });
}

// ===== الحفظ =====
const askScope = verb => choose(`${verb}: عنصر متكرر`, 'تبي التغيير على وين؟', [['one', 'هذي المرة بس', 'primary'], ['all', 'من هذي المرة وطالع']]);
const clash = list => `يتعارض مع ${list.map(c => `«${c.title}» ${fmtShort(c.date)}`).join('، ')}`;
function applyEdit(s, o, patch, scope) { // ترجّع التعارضات
  const { key, seriesId } = editOcc(s.schedule, o, patch, scope);
  renameKey(s, o.key, key);
  const one = scope === 'one' && o.repeat !== 'once';
  return conflicts(s.schedule, seriesId, s.settings.offsets, one ? patch.date || o.date : cal(), one ? key : null, one ? 0 : 120);
}
async function commit(o, patch) {
  const scope = o.repeat === 'once' ? 'all' : await askScope('نقل');
  if (!scope) return store.render();
  mutate(s => applyEdit(s, o, patch, scope), c => `تعدّل «${o.title}»` + (c.length ? `. ${clash(c)}` : ''));
}
async function remove(o) {
  const scope = o.repeat === 'once' ? 'all' : await askScope('حذف');
  if (scope) mutate(s => deleteOcc(s.schedule, o, scope), `انحذف «${o.title}»`);
}
export function mark(o) {
  const done = sched().status[o.key]?.s === 'done', r = mutate(s => done ? undoDone(s, o, Date.now()) : applyDone(s, o, Date.now()));
  toast(done ? 'رجّعناها غير منجزة' : r.absorbed ? 'تمّت. كانت محسوبة في العدّاد من قبل، فما زدناها' : 'كفو، تمّت');
}
const setStatus = (o, st) => mutate(s => { undoDone(s, o, Date.now()); s.schedule.status[o.key] = { s: st, link: null }; });

function moveTo(o, d, start) {
  mutate(s => {
    const patch = { date: d, timing: start === null ? o.timing : { start } };
    if (o.date >= cal()) return applyEdit(s, o, patch, 'one');
    const n = addSeries(s.schedule, { title: o.title, type: o.type, dur: o.dur, location: o.location, notes: o.notes, tag: o.tag, link: o.link, from: d, timing: patch.timing }); // يوم سابق ما ينلمس، ننسخ العنصر
    s.schedule.status[o.key] = { s: 'moved', link: null };
    return conflicts(s.schedule, n.id, s.settings.offsets, d, null, 0);
  }, c => `انتقل «${o.title}»` + (c.length ? `. ${clash(c)}` : ''));
}
export function missedActions(o, close = () => {}) {
  const today = cal(), later = freeSlot(sched(), today, off(), Math.ceil((minuteOf(Date.now()) + 5) / 15) * 15, o.dur, o.key);
  const tom = addDays(today, 1), same = o.timing.prayer ? prayerTimes(tom, off())[o.timing.prayer] + o.timing.offset : o.start % 1440;
  const slot = freeSlot(sched(), tom, off(), same, o.dur, o.key), keep = slot === null || slot - same < 15; // نفس الوقت لو فاضي
  return h('div', { class: 'row wrap' }, btn('تمّت', () => { close(); mark(o); }, 'small primary'),
    later !== null ? btn(`لاحقًا اليوم ${fmtTime(later)}`, () => { close(); moveTo(o, today, later); }, 'small') : h('small', { class: 'hint' }, 'ما بقى وقت فاضي يكفيها اليوم'),
    btn(`بكرة ${fmtTime(keep ? same : slot)}`, () => { close(); moveTo(o, tom, keep ? null : slot); }, 'small'), btn('تخطّي', () => { close(); mutate(s => { s.schedule.status[o.key] = { s: 'skipped', link: null }; }, 'تخطيناها'); }, 'small'));
}

export function details(o) {
  const st = sched().status[o.key]?.s, past = o.date < cal(), l = o.link;
  const linked = l && (l.type === 'habit' ? store.s.habits : l.type === 'goal' ? store.s.goals : store.s.tasks).find(x => x.id === l.id);
  sheet(o.title, close => [
    h('p', null, h('b', null, range(o)), ` · ${fmtDay(o.date)} ${fmtShort(o.date)}`), o.timing.prayer && h('p', { class: 'hint' }, `${o.timing.offset ? `بعد ${PRAYERS[o.timing.prayer]} بـ ${o.timing.offset} دقيقة` : `مع ${PRAYERS[o.timing.prayer]}`}`),
    h('p', { class: 'hint' }, [TYPES[o.type], REPEATS[o.repeat], o.location, linked && 'مربوط بـ ' + (linked.title || linked.text)].filter(Boolean).join(' · ')), o.notes && h('p', { class: 'answer' }, o.notes),
    st === 'skipped' && h('p', { class: 'hint' }, 'متخطّاة'), st === 'moved' && h('p', { class: 'hint' }, 'انتقلت لوقت ثاني'),
    isMissed(o, Date.now()) && markable(o) ? missedActions(o, close) : h('div', { class: 'stack' },
      st !== 'moved' && markable(o) && btn(st === 'done' ? 'إلغاء علامة تمّت' : 'تمّت', () => { close(); mark(o); }, st === 'done' ? '' : 'primary'),
      st === 'skipped' && btn('رجّعها', () => { close(); mutate(s => { delete s.schedule.status[o.key]; }); }),
      !st && !past && btn('تخطّي', () => { close(); setStatus(o, 'skipped'); })),
    o.tag && o.date === cal() && st !== 'done' && focusButtons(o.tag, o.dur, close),
    past ? h('p', { class: 'hint' }, 'الأيام السابقة ما تتعدّل.') : h('div', { class: 'two' }, btn('تعديل', () => { close(); itemForm(o, o); }), btn('حذف', () => { close(); remove(o); }, 'danger')),
  ]);
}
const focusButtons = (tag, dur, close) => store.s.focus.current ? h('p', { class: 'hint' }, 'فيه جلسة تركيز شغّالة الحين.') : btn(`ابدأ التركيز (${tag} · ${dur >= 50 ? 50 : 25} د)`, () => { close(); begin(tag, dur >= 50 ? 50 : 25); }, 'wide');

export function quickAdd(d = date >= cal() ? date : cal()) {
  itemForm({ date: d, timing: { start: d === cal() ? Math.min(1410, Math.ceil(minuteOf(Date.now()) / 30) * 30) : 960 } });
}

export function gapSheet(d, g) {
  const start = Math.min(g.end - 5, Math.ceil(g.start / 15) * 15), len = g.end - start, go = (close, f, dur) => { close(); itemForm({ date: d, timing: { start }, dur: Math.max(5, Math.min(dur, len)), ...f }); };
  sheet(`فاضي ${fmtDur(g.end - g.start)}`, close => {
    const s = store.s, tasks = s.tasks.filter(t => !t.done), habits = s.habits.filter(x => x.status === 'active');
    const list = (title, items, empty) => [h('h3', null, title), items.length ? h('div', { class: 'stack' }, items) : h('p', { class: 'empty' }, empty)];
    return [h('p', { class: 'hint' }, `${fmtTime(g.start)} – ${fmtTime(g.end)}. وش تحب تحط هنا؟`),
      h('h3', null, 'جلسة تركيز'), h('div', { class: 'row wrap' }, s.tags.length ? s.tags.map(t => btn(t, () => go(close, { title: 'تركيز ' + t, tag: t }, 60), 'small')) : h('p', { class: 'empty' }, 'أضف وسم من صفحة التركيز أول.')),
      list('مهمة', tasks.map(t => btn(t.text, () => go(close, { title: t.text, link: { type: 'task', id: t.id, amount: 1 } }, 60))), 'ما عندك مهام مفتوحة.'),
      list('عادة', habits.map(x => btn(x.title, () => go(close, { title: x.title, link: { type: 'habit', id: x.id, amount: 1 } }, 60))), 'ما فيه عادات شغّالة.'),
      btn('عنصر جديد', () => go(close, {}, 60), 'wide')];
  });
}

// ===== النموذج: العنوان والوقت بس مطلوبين. o موجود = تعديل =====
function itemForm(f, o) {
  sheet(o ? 'تعديل' : 'عنصر جديد', close => {
    const sc = sched(), today = cal(), src = o && sc.series.find(x => x.id === o.seriesId), v = { title: '', type: 'personal', dur: 60, location: '', notes: '', tag: '', link: null, ...f };
    const rep0 = src?.repeat || 'once', days0 = src ? (src.repeat === 'days' ? src.days : [weekday(o.date)]) : [weekday(v.date)];
    let preset = null, type = v.type, timed = v.timing.prayer ? 'prayer' : 'clock', repeat = rep0, days = new Set(days0), warned = false, tagTouched = !!v.tag;
    const startMin = o ? o.start % 1440 : v.timing.start;
    const title = input('text', v.title, { class: 'big-title', placeholder: 'وش عندك؟' }), day = input('date', v.date, { min: today, required: true });
    const start = input('time', hhmm(startMin)), end = input('time', hhmm(startMin + v.dur)), nextDay = h('small', { class: 'hint' });
    const prayer = select(Object.entries(PRAYERS), v.timing.prayer || 'maghrib'), offset = input('number', v.timing.offset ?? 15, { min: 0, max: 180, inputmode: 'numeric' }), dur = input('number', v.dur, { min: 5, max: 1440, inputmode: 'numeric' });
    const until = input('date', src?.until), location = input('text', v.location), notes = h('textarea', { rows: 2, maxlength: 2000, value: v.notes }), tag = tagSelect(v.tag);
    const cur = v.link ? `${v.link.type}:${v.link.id}` : '', opts = linkOptions(), task = v.link?.type === 'task' && store.s.tasks.find(t => t.id === v.link.id);
    const link = select(!cur || opts.some(x => x[0] === cur) ? opts : [...opts, [cur, task ? 'مهمة: ' + task.text : 'الربط الحالي (موقّف)']], cur), amount = input('text', v.link?.amount ?? 1, { inputmode: 'decimal' });
    const semSel = h('select'), e = h('p', { class: 'error', role: 'alert' }), save = h('button', { class: 'btn primary' }, 'احفظ');
    let semTouched = !!src;
    const fillSem = pick => { const l = sched().semesters.filter(x => x.end >= today || x.id === src?.semesterId); semSel.replaceChildren(...[['', 'بدون فصل'], ...l.map(x => [x.id, x.title])].map(([a, b]) => h('option', { value: a }, b))); semSel.value = pick ?? ''; };
    fillSem(src?.semesterId);
    semSel.addEventListener('change', () => { semTouched = true; });

    const clockBox = h('div', null, h('div', { class: 'two' }, field('من', start), field('إلى', end)), nextDay), prayerBox = h('div', null, h('div', { class: 'two' }, field('بعد صلاة', prayer), field('بكم دقيقة', offset)), field('المدة بالدقايق', dur));
    const daysBox = h('div', { class: 'chips days', role: 'group', 'aria-label': 'أيام التكرار' }, WD.map((n, i) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(days.has(i)), onclick: ev => { if (days.has(i)) days.delete(i); else days.add(i); ev.currentTarget.setAttribute('aria-pressed', String(days.has(i))); reset(); }, 'aria-label': n }, n.replace('ال', ''))));
    const untilBox = field('ينتهي التكرار (اختياري)', until), semBox = h('div', null, field('الفصل الدراسي', semSel, 'المحاضرات توقف مع نهايته'), btn('أضف فصل', () => rangeForm('semesters', null, id => { semTouched = true; fillSem(id); }), 'small'));
    const amountBox = field('كم يزيد الهدف لما تخلص', amount);
    const reset = () => { warned = false; e.textContent = ''; e.className = 'error'; save.textContent = 'احفظ'; };
    const clockDur = () => { const a = parseHM(start.value), b = parseHM(end.value); return a === null || b === null || a === b ? null : (b - a + 1440) % 1440; };
    const sync = () => {
      clockBox.hidden = timed !== 'clock'; prayerBox.hidden = timed === 'clock'; daysBox.hidden = repeat !== 'days'; untilBox.hidden = repeat === 'once';
      semBox.hidden = repeat === 'once' || !(STUDY.includes(type) || semSel.value);
      if (!semBox.hidden && !semTouched) semSel.value = sched().semesters.find(x => day.value >= x.start && day.value <= x.end)?.id || sched().semesters.find(x => x.start > today)?.id || '';
      amountBox.hidden = !link.value.startsWith('goal:');
      nextDay.textContent = parseHM(end.value) < parseHM(start.value) ? 'ينتهي بكرة' : '';
      reset();
    };
    let last = clockDur();
    start.addEventListener('change', () => { if (last && start.value) end.value = hhmm(parseHM(start.value) + last); });
    end.addEventListener('change', () => { last = clockDur() || last; });
    title.addEventListener('input', () => { if (!tagTouched) tag.value = store.s.tags.find(t => title.value.includes(t)) || ''; });
    tag.addEventListener('change', () => { tagTouched = true; });

    const read = () => {
      const bad = m => { e.className = 'error'; e.textContent = m; return null; };
      const name = title.value.trim() || preset?.title;
      if (!name) { title.focus(); return bad('اكتب العنوان'); }
      if (!day.value) return bad('اختر التاريخ');
      if (day.value < today) return bad('الأيام السابقة ما تتغير. اختر اليوم أو بعده');
      const d = timed === 'clock' ? clockDur() : Math.round(+dur.value), off = Math.round(+offset.value);
      if (!d || d < 5 || d > 1440) return bad(timed === 'clock' ? 'راجع وقت البداية والنهاية (5 دقايق على الأقل)' : 'المدة من 5 إلى 1440 دقيقة');
      if (timed === 'prayer' && !(off >= 0 && off <= 180)) return bad('الدقايق بعد الصلاة من 0 إلى 180');
      if (repeat === 'days' && !days.size) return bad('اختر يوم واحد على الأقل');
      if (repeat !== 'once' && until.value && until.value < day.value) return bad('نهاية التكرار قبل بدايته');
      const [lt, id] = link.value.split(':'), am = parseFloat(amount.value.replace(',', '.'));
      if (lt === 'goal' && !Number.isFinite(am)) return bad('اكتب رقم للزيادة');
      return { title: name, type, timing: timed === 'clock' ? { start: parseHM(start.value) } : { prayer: prayer.value, offset: off }, dur: d, location: location.value.trim(), notes: notes.value.trim(), tag: tag.value, link: id ? { type: lt, id, amount: lt === 'goal' ? am : 1 } : null };
    };
    const submit = async ev => {
      ev.preventDefault();
      const b = read(); if (!b) return;
      const rule = { repeat, until: repeat === 'once' ? null : until.value || null, semesterId: repeat !== 'once' && !semBox.hidden && semSel.value ? semSel.value : null };
      const dayList = [...days].sort(), sameDays = dayList.join() === [...days0].sort().join();
      if (repeat === 'days' && (rep0 !== 'days' || !sameDays)) rule.days = dayList;
      const ruleChanged = o && rep0 !== 'once' && (repeat !== rep0 || rule.until !== src.until || rule.semesterId !== src.semesterId || 'days' in rule);
      const run = (s, scope) => {
        if (o) return applyEdit(s, o, { ...b, ...(scope === 'all' ? rule : {}), date: day.value }, scope);
        const n = addSeries(s.schedule, { ...b, ...rule, days: dayList, from: day.value });
        return conflicts(s.schedule, n.id, s.settings.offsets, day.value);
      };
      const scope = o && rep0 !== 'once' && !ruleChanged ? await askScope('حفظ') : 'all';
      if (!scope) return;
      const c = run(clone(store.s), scope);
      if (c.length && !warned) { warned = true; e.className = 'warn'; e.textContent = `${clash(c)}. تقدر تحفظه برضو.`; save.textContent = 'احفظ برضو'; save.scrollIntoView({ block: 'nearest' }); return; }
      close();
      const sem = rule.semesterId && sched().semesters.find(x => x.id === rule.semesterId);
      mutate(s => run(s, scope), `${o ? 'تعدّل' : 'انضاف'} «${b.title}»` + (sem && sem.start > day.value ? `، ويبدأ مع الفصل ${fmtShort(sem.start)}` : ''));
    };
    const typeChips = chips('النوع', Object.entries(TYPES), type, x => { type = x; sync(); }, x => 't-' + x);
    const kinds = Object.entries(REPEATS).filter(([k]) => k !== 'weekly' || rep0 === 'weekly'), repChips = chips('التكرار', kinds, repeat, x => { repeat = x; sync(); });
    const pick = id => { // القالب يعبّي النوع والمدة، والاسم يبقى اختياري
      preset = sc.presets.find(x => x.id === id); type = preset.type; typeChips.set(type); title.placeholder = preset.title;
      dur.value = preset.dur; last = preset.dur; if (start.value) end.value = hhmm(parseHM(start.value) + last);
      tag.value = preset.tag; tagTouched = !!preset.tag;
      const l = preset.link ? `${preset.link.type}:${preset.link.id}` : ''; if (opts.some(x => x[0] === l)) { link.value = l; amount.value = preset.link?.amount ?? 1; }
      if (STUDY.includes(type) && repeat === 'once') { repeat = 'days'; repChips.set(repeat); }
      sync();
    };
    const more = h('details', { open: timed === 'prayer' }, h('summary', null, 'خيارات أكثر'), h('div', { class: 'stack' },
      field('اللون والنوع', typeChips), chips('التوقيت', [['clock', 'وقت محدد'], ['prayer', 'بعد صلاة']], timed, x => { timed = x; sync(); }), untilBox, semBox, field('ملاحظات', notes), field('ربط بعادة أو هدف', link, 'لما تعلّمه "تمّت" ينحسب مرة وحدة'), amountBox, field('وسم التركيز', tag, 'يطلع لك زر "ابدأ التركيز"')));
    const form = h('form', { class: 'stack item-form', novalidate: true, onsubmit: submit, oninput: sync, onchange: sync },
      !o && !f.title && sc.presets.length > 0 && h('div', { class: 'scroller' }, chips('قوالب سريعة', sc.presets.map(x => [x.id, x.title]), null, pick, id => 't-' + sc.presets.find(x => x.id === id).type)),
      field('العنوان', title), field(repeat === 'once' || o ? 'التاريخ' : 'يبدأ من', day), clockBox, prayerBox, field('المكان (اختياري)', location), repChips, daysBox, more, e, h('div', { class: 'save-bar' }, save));
    sync();
    return form;
  }, { safe: true });
}
