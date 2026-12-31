// واجهة جدولي: شبكة الساعات، السحب، نموذج العنصر
import { applyDone, canCorrect, clone, renameKey, undoDone } from './core.js';
import { addSeries, conflicts, dayItems, deleteOcc, editOcc, freeSlot, gaps, layout, occurrences, REPEATS, TYPES } from './schedule.js';
import { mutate, store } from './store.js';
import { addDays, appDay, calDate, fmtDay, fmtDur, fmtGreg, fmtHijri, fmtShort, fmtTime, hhmm, minuteOf, parseHM, prayerTimes, PRAYERS, weekday, weekStart } from './time.js';
import { btn, chips, choose, field, h, iconBtn, input, select, sheet, toast } from './ui.js';
import { linkOptions, openSetup, rangeForm, tagSelect } from './manage.js';
import { begin } from './focus.js';
import { nextBar } from './today.js';

const PX = 88; // ارتفاع الساعة: نص ساعة = 44px
const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
let mode = 'day', date = calDate(Date.now()), scroll = null, suppressClick = false;

const cal = () => calDate(Date.now());
const off = () => store.s.settings.offsets;
const sched = () => store.s.schedule;
const PASSIVE = ['lecture', 'lab', 'training', 'work']; // ما نسأل عنها "فاتتك؟"
export const follow = () => { date = cal(); scroll = null; };
const show = d => { date = d; scroll = null; store.render(); };
const isMissed = (o, now) => o.endAt <= now && !sched().status[o.key];
const markable = o => { const t = appDay(Date.now(), off()), d = appDay(o.startAt, off()); return d <= t && canCorrect(d, t); };
const range = o => `${fmtTime(o.start)} – ${fmtTime(o.end)}`;

export function view() {
  const today = cal(), ws = weekStart(date), dates = mode === 'day' ? [date] : WD.map((_, i) => addDays(ws, i)), step = mode === 'day' ? 1 : 7;
  const now = Date.now();
  const missed = [addDays(today, -1), today].flatMap(d => occurrences(sched(), d, off())).filter(o => !PASSIVE.includes(o.type) && isMissed(o, now) && markable(o)).pop();
  return [
    h('div', { class: 'bar-top' },
      iconBtn('prev', mode === 'day' ? 'اليوم السابق' : 'الأسبوع السابق', () => show(addDays(date, -step))),
      h('button', { type: 'button', class: 'title-btn', 'aria-label': 'ارجع لليوم الحالي', onclick: () => show(today) }, h('b', null, mode === 'day' ? (date === today ? 'اليوم، ' : '') + fmtDay(date) : `${fmtShort(ws)} – ${fmtShort(addDays(ws, 6))}`), h('small', null, mode === 'day' ? `${fmtGreg(date)} · ${fmtHijri(date)}` : ws === weekStart(today) ? 'هذا الأسبوع' : 'اضغط للرجوع لليوم')),
      iconBtn('next', mode === 'day' ? 'اليوم التالي' : 'الأسبوع التالي', () => show(addDays(date, step)))),
    h('div', { class: 'bar-top' }, chips('العرض', [['day', 'يوم'], ['week', 'أسبوع']], mode, v => { mode = v; scroll = null; store.render(); }), btn('الفصول والإجازات', () => openSetup('sched'), 'small')),
    nextBar(() => show(today)),
    missed && h('section', { class: 'card notice' }, h('p', null, `خلص وقت «${missed.title}». وش تحب نسوي؟`), missedActions(missed)),
    grid(dates, today),
    h('button', { type: 'button', class: 'fab', 'aria-label': 'أضف للجدول', onclick: quickAdd }, iconPlus()),
  ];
}
const iconPlus = () => h('span', { 'aria-hidden': 'true' }, '+');

function grid(dates, today) {
  const occs = new Map(), cols = dates.map(d => {
    const items = dayItems(sched(), d, off()), pt = prayerTimes(d, off()), past = d < today;
    const col = h('div', { class: 'col' + (past ? ' past' : ''), 'data-date': d });
    for (const p in PRAYERS) col.append(h('div', { class: 'prayer', style: { top: pt[p] / 60 * PX + 'px' } }, h('span', null, dates.length === 1 ? `${PRAYERS[p]} ${fmtTime(pt[p])}` : PRAYERS[p])));
    const busy = items.filter(o => !['skipped', 'moved'].includes(sched().status[o.key]?.s));
    if (!past && dates.length === 1) for (const g of gaps(busy, d === today ? Math.max(pt.fajr, minuteOf(Date.now())) : pt.fajr, 1440))
      col.append(h('button', { type: 'button', class: 'gap', style: { top: (g.start + g.end) / 120 * PX - 22 + 'px' }, 'aria-label': `وقت فاضي ${fmtDur(g.end - g.start)} من ${fmtTime(g.start)}`, onclick: e => { e.stopPropagation(); gapSheet(d, g); } }, `فاضي ${fmtDur(g.end - g.start)}`));
    for (const o of layout(items)) {
      const id = `${d}|${o.key}`, st = sched().status[o.key]?.s, H = Math.max(22, (o.bottom - o.top) / 60 * PX - 2);
      occs.set(id, o);
      col.append(h('button', { type: 'button', class: `ev t-${o.type}${st ? ' ' + st : ''}${H < 44 ? ' tiny' : ''}${o.cols > 1 ? ' split' : ''}`, 'data-ev': id, 'data-k': id, 'aria-label': `${o.title}، ${TYPES[o.type]}، ${range(o)}${st === 'done' ? '، تمّت' : ''}`, style: { top: o.top / 60 * PX + 'px', height: H + 'px', insetInlineStart: `calc(${o.col / o.cols * 100}% + 2px)`, width: `calc(${100 / o.cols}% - 4px)` }, onclick: e => { e.stopPropagation(); if (!suppressClick) details(o); } },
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
  const holiday = d => sched().holidays.find(x => d >= x.start && d <= x.end);
  const wrap = h('div', { class: 'grid ' + (dates.length > 1 ? 'week' : 'single'), tabindex: 0, role: 'region', 'aria-label': 'شبكة الجدول' },
    (dates.length > 1 || holiday(dates[0])) && h('div', { class: 'grid-head' }, h('div', { class: 'corner' }), dates.map(d => h('button', { type: 'button', class: d === today ? 'is-today' : '', onclick: () => { mode = 'day'; show(d); } }, h('b', null, dates.length > 1 ? `${WD[weekday(d)]} ${+d.slice(8)}` : ''), holiday(d) && h('small', null, holiday(d).title)))),
    h('div', { class: 'grid-body', style: { height: 24 * PX + 'px' } }, h('div', { class: 'gutter' }, Array.from({ length: 23 }, (_, i) => h('span', { style: { top: (i + 1) * PX + 'px' } }, fmtTime((i + 1) * 60).replace(':00', '')))), cols));
  wrap.addEventListener('scroll', () => { scroll = [wrap.scrollLeft, wrap.scrollTop]; }, { passive: true });
  drag(wrap, occs, today);
  queueMicrotask(() => { // بعد ما تنضاف للصفحة
    if (scroll) return wrap.scrollTo(scroll[0], scroll[1]);
    const first = dayItems(sched(), date, off()).find(o => !o.spill), at = dates.includes(today) ? minuteOf(Date.now()) - 60 : first ? first.start - 30 : 420;
    const col = cols[Math.max(0, dates.indexOf(dates.includes(today) ? today : date))];
    wrap.scrollTo(0, Math.max(0, at / 60 * PX));
    if (dates.length > 1) wrap.scrollLeft = -(wrap.getBoundingClientRect().right - 52 - col.getBoundingClientRect().right);
  });
  return wrap;
}

// ===== السحب: ضغطة مطوّلة باللمس، ومباشر بالماوس. التمرير العادي ما يتأثر =====
function drag(wrap, occs, today) {
  let g = null;
  const stop = () => { if (!g) return; clearTimeout(g.timer); cancelAnimationFrame(g.raf); g.el.classList.remove('dragging'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); g = null; };
  const start = () => { g.on = true; g.top0 = wrap.scrollTop; g.el.classList.add('dragging'); navigator.vibrate?.(15); g.raf = requestAnimationFrame(auto); };
  const auto = () => {
    if (!g?.on) return;
    const r = wrap.getBoundingClientRect(), v = g.y < r.top + 50 ? -7 : g.y > r.bottom - 50 ? 7 : 0;
    // scrollLeft سالب في RTL، بس الاتجاه نفسه
    const hz = g.mode === 'move' && wrap.classList.contains('week') ? (g.x < r.left + 30 ? -7 : g.x > r.right - 60 ? 7 : 0) : 0;
    if (v || hz) { wrap.scrollBy(hz, v); update(); }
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
    const label = g.el.querySelector('.ev-time'); if (label) label.textContent = `${fmtTime(g.start)} – ${fmtTime(g.start + g.dur)}`;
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
function mark(o) {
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
function missedActions(o, close = () => {}) {
  const today = cal(), later = freeSlot(sched(), today, off(), Math.ceil((minuteOf(Date.now()) + 5) / 15) * 15, o.dur, o.key);
  const tom = addDays(today, 1), same = o.timing.prayer ? prayerTimes(tom, off())[o.timing.prayer] + o.timing.offset : o.start % 1440;
  const slot = freeSlot(sched(), tom, off(), same, o.dur, o.key), keep = slot === null || slot - same < 15; // نفس الوقت لو فاضي
  return h('div', { class: 'row wrap' }, btn('تمّت', () => { close(); mark(o); }, 'small primary'),
    later !== null ? btn(`لاحقًا اليوم ${fmtTime(later)}`, () => { close(); moveTo(o, today, later); }, 'small') : h('small', { class: 'hint' }, 'ما بقى وقت فاضي يكفيها اليوم'),
    btn(`بكرة ${fmtTime(keep ? same : slot)}`, () => { close(); moveTo(o, tom, keep ? null : slot); }, 'small'), btn('تخطّي', () => { close(); mutate(s => { s.schedule.status[o.key] = { s: 'skipped', link: null }; }, 'تخطيناها'); }, 'small'));
}

function details(o) {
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

function quickAdd() {
  sheet('أضف للجدول', close => {
    const today = cal(), d = date >= today ? date : today, start = d === today ? Math.min(1410, Math.ceil(minuteOf(Date.now()) / 30) * 30) : 960;
    return [h('div', { class: 'preset-grid' }, sched().presets.map(p => btn(p.title, () => { close(); itemForm({ ...p, date: d, timing: { start } }); }, 't-' + p.type))), h('div', { class: 'stack' }, btn('عنصر جديد', () => { close(); itemForm({ date: d, timing: { start } }); }, 'primary'), btn('عدّل القوالب', () => { close(); openSetup('sched'); }))];
  });
}

function gapSheet(d, g) {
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
    let type = v.type, timed = v.timing.prayer ? 'prayer' : 'clock', repeat = rep0, days = new Set(days0), warned = false, tagTouched = !!v.tag;
    const startMin = o ? o.start % 1440 : v.timing.start;
    const title = input('text', v.title, { autofocus: !v.title }), day = input('date', v.date, { min: today, required: true });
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
    const daysBox = h('div', { class: 'chips', role: 'group', 'aria-label': 'أيام التكرار' }, WD.map((n, i) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(days.has(i)), onclick: ev => { if (days.has(i)) days.delete(i); else days.add(i); ev.currentTarget.setAttribute('aria-pressed', String(days.has(i))); reset(); } }, n)));
    const untilBox = field('ينتهي التكرار (اختياري)', until), semBox = h('div', null, field('الفصل الدراسي', semSel, 'المحاضرات توقف مع نهايته'), btn('أضف فصل', () => rangeForm('semesters', null, id => { semTouched = true; fillSem(id); }), 'small'));
    const amountBox = field('كم يزيد الهدف لما تخلص', amount);
    const reset = () => { warned = false; e.textContent = ''; e.className = 'error'; save.textContent = 'احفظ'; };
    const clockDur = () => { const a = parseHM(start.value), b = parseHM(end.value); return a === null || b === null || a === b ? null : (b - a + 1440) % 1440; };
    const sync = () => {
      clockBox.hidden = timed !== 'clock'; prayerBox.hidden = timed === 'clock'; daysBox.hidden = repeat !== 'days'; untilBox.hidden = repeat === 'once';
      semBox.hidden = repeat === 'once' || !(['lecture', 'lab', 'training'].includes(type) || semSel.value);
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
      if (!title.value.trim()) { title.focus(); return bad('اكتب العنوان'); }
      if (!day.value) return bad('اختر التاريخ');
      if (day.value < today) return bad('الأيام السابقة ما تتغير. اختر اليوم أو بعده');
      const d = timed === 'clock' ? clockDur() : Math.round(+dur.value), off = Math.round(+offset.value);
      if (!d || d < 5 || d > 1440) return bad(timed === 'clock' ? 'راجع وقت البداية والنهاية (5 دقايق على الأقل)' : 'المدة من 5 إلى 1440 دقيقة');
      if (timed === 'prayer' && !(off >= 0 && off <= 180)) return bad('الدقايق بعد الصلاة من 0 إلى 180');
      if (repeat === 'days' && !days.size) return bad('اختر يوم واحد على الأقل');
      if (repeat !== 'once' && until.value && until.value < day.value) return bad('نهاية التكرار قبل بدايته');
      const [lt, id] = link.value.split(':'), am = parseFloat(amount.value.replace(',', '.'));
      if (lt === 'goal' && !Number.isFinite(am)) return bad('اكتب رقم للزيادة');
      return { title: title.value.trim(), type, timing: timed === 'clock' ? { start: parseHM(start.value) } : { prayer: prayer.value, offset: off }, dur: d, location: location.value.trim(), notes: notes.value.trim(), tag: tag.value, link: id ? { type: lt, id, amount: lt === 'goal' ? am : 1 } : null };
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
    const more = h('details', { open: !!(v.location || v.notes) }, h('summary', null, 'خيارات أكثر'), h('div', { class: 'stack' }, field('المكان', location), field('ملاحظات', notes), field('ربط بعادة أو هدف', link, 'لما تعلّمه "تمّت" ينحسب مرة وحدة'), amountBox, field('وسم التركيز', tag, 'يطلع لك زر "ابدأ التركيز"')));
    const form = h('form', { class: 'stack', novalidate: true, onsubmit: submit, oninput: sync, onchange: sync }, field('العنوان', title),
      chips('التوقيت', [['clock', 'وقت محدد'], ['prayer', 'بعد صلاة']], timed, x => { timed = x; sync(); }), clockBox, prayerBox, field(repeat === 'once' || o ? 'التاريخ' : 'يبدأ من', day),
      chips('النوع', Object.entries(TYPES), type, x => { type = x; sync(); }, x => 't-' + x), field('التكرار', select(Object.entries(REPEATS), repeat, { onchange: ev => { repeat = ev.target.value; sync(); } })), daysBox, untilBox, semBox, more, e, save);
    sync();
    return form;
  }, { safe: true });
}
