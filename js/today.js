import { bumpWeekly, dayStats, duties, streak, toggleHabit, uid, weeklyCount } from './core.js';
import { dayItems, gaps, nextItem } from './schedule.js';
import { exportBackup, mutate, store } from './store.js';
import { addDays, calDate, fmtDay, fmtDur, fmtGreg, fmtHijri, fmtShort, fmtTime, minuteOf, parseHM, prayerTimes, PRAYERS, weekday, weekStart } from './time.js';
import { btn, card, field, h, icon, iconBtn, input, select, sheet, svg } from './ui.js';
import { wisdomOf } from './wisdom.js';
import { loginSheet, signedIn } from './cloud.js';
import * as planner from './planner.js';
import { addPicked, habitPicker, pickHabits } from './manage.js';

export const countdown = ms => { const t = Math.max(0, Math.ceil(ms / 1000)), hh = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60); return t >= 86400 ? `${Math.floor(t / 86400)} يوم و${Math.floor(t % 86400 / 3600)} س` : hh ? `${hh} س و${m} د` : m ? `${m} د` : `${t} ث`; };

const live = o => !['skipped', 'moved'].includes(store.s.schedule.status[o.key]?.s);
// الحين إيش عندي؟ ولو فاضي، إيش الجاي؟
function hero() {
  const el = h('button', { type: 'button', class: 'hero', 'data-tick': true, onclick: () => occ && planner.details(occ) }), a = h('small'), b = h('b'), c = h('span'), bar = h('i');
  el.append(a, b, c, h('div', { class: 'hero-bar' }, bar));
  let occ, at = 0;
  el.tick = now => {
    const { schedule, settings } = store.s, d = calDate(now);
    if (!at || now - at > 3e4 || (occ && (now >= occ.endAt || (occ.startAt > now) !== (at < occ.startAt)))) { occ = dayItems(schedule, d, settings.offsets).filter(o => live(o) && o.startAt <= now && o.endAt > now).pop() || nextItem(schedule, now, d, settings.offsets); at = now; }
    el.hidden = !occ; if (!occ) return;
    const on = occ.startAt <= now;
    el.className = `hero t-${occ.type}${on ? ' on' : ''}`;
    a.textContent = on ? 'الحين' : 'الجاي'; b.textContent = occ.title;
    c.textContent = [on ? `يخلص بعد ${countdown(occ.endAt - now)}` : `بعد ${countdown(occ.startAt - now)} · ${occ.date === d ? '' : fmtDay(occ.date) + ' '}${fmtTime(occ.start)}`, occ.location].filter(Boolean).join(' · ');
    bar.style.width = on ? (now - occ.startAt) / (occ.endAt - occ.startAt) * 100 + '%' : 0;
  };
  return el;
}

function agenda() {
  const d = calDate(Date.now()), now = Date.now(), off = store.s.settings.offsets, items = dayItems(store.s.schedule, d, off).filter(live).sort((a, b) => a.top - b.top), missed = planner.missedItem();
  const free = items.length ? gaps(items, Math.min(1440, Math.max(minuteOf(now), items[0].bottom)), Math.max(...items.map(o => o.top))) : [];
  const rows = [...items.map(o => ({ at: o.top, o })), ...free.map(g => ({ at: g.start, g }))].sort((a, b) => a.at - b.at);
  return h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, 'جدول اليوم'), btn('أضف', () => planner.quickAdd(d), 'small', { 'aria-label': 'أضف لجدول اليوم' })),
    missed && h('div', { class: 'offer missed' }, h('p', null, `خلص وقت «${missed.title}». سويته؟`), planner.missedActions(missed)),
    rows.length ? h('div', { class: 'agenda' }, rows.map(({ o, g }) => {
      if (g) return h('button', { type: 'button', class: 'free', onclick: () => planner.gapSheet(d, g) }, `فاضي ${fmtDur(g.end - g.start)}`, h('span', null, 'استغله'));
      const done = store.s.schedule.status[o.key]?.s === 'done';
      return h('div', { class: `ag t-${o.type}${o.endAt <= now ? ' over' : o.startAt <= now ? ' on' : ''}` }, h('span', { class: 'ag-time' }, fmtTime(o.start), h('small', null, fmtTime(o.end))),
        h('button', { type: 'button', class: 'ag-main', onclick: () => planner.details(o) }, h('b', null, o.title), o.location && h('small', null, o.location)),
        planner.markable(o) && h('button', { type: 'button', class: 'box-btn', role: 'checkbox', 'aria-checked': String(done), 'aria-label': 'تمّت: ' + o.title, 'data-k': 'ag' + o.key, onclick: () => planner.mark(o) }, h('span', { class: 'box' }, icon('check'))));
    })) : h('p', { class: 'empty' }, 'يومك فاضي. أضف محاضرة أو موعد ويطلع لك هنا.'),
    btn('افتح التقويم', () => planner.goCalendar(), 'link flat'));
}

function ring(day) {
  const { done, total, pct } = dayStats(day), R = 52, C = 2 * Math.PI * R;
  return h('div', { class: 'ring', role: 'img', 'aria-label': pct === null ? 'ما فيه عادات اليوم' : `أنجزت ${done} من ${total}` },
    svg('svg', { viewBox: '0 0 120 120' }, svg('circle', { cx: 60, cy: 60, r: R, class: 'seg' }), done > 0 && svg('circle', { cx: 60, cy: 60, r: R, class: 'seg on', 'stroke-dasharray': `${C * done / total} ${C}` })), h('strong', null, pct === null ? '—' : pct + '%'));
}

function habitsCard(d) {
  const day = store.s.days[d], time = Object.fromEntries(store.s.habits.map(x => [x.id, x.remind || ''])), daily = day.habits.filter(x => x.kind === 'daily').sort((a, b) => (time[a.id] || '99').localeCompare(time[b.id] || '99')), weekly = day.habits.filter(x => x.kind === 'weekly'), ws = weekStart(d), pressure = store.s.settings.pressure;
  const text = x => day.pressure && x.min ? x.min : x.title;
  return [
    h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, 'عادات اليوم'), daily.length > 0 && h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(pressure), 'data-k': 'pressure', onclick: () => mutate(s => { s.settings.pressure = !pressure; }) }, h('span', null, 'وضع الضغط'), h('i'))),
      daily.length ? h('div', { class: 'habits' }, daily.map(x => {
      const on = !!(day.marks[x.id] || []).length;
      return h('button', { type: 'button', class: 'habit', role: 'checkbox', 'aria-checked': String(on), 'data-k': 'h' + x.id, onclick: () => mutate(s => toggleHabit(s.days[d], x.id)) }, h('span', { class: 'box' }, icon('check')), h('span', null, text(x), time[x.id] && h('small', null, fmtTime(parseHM(time[x.id])))));
    })) : [h('p', { class: 'empty' }, 'ما فيه عادات شغّالة.'), btn('اختر عاداتك', pickHabits, 'primary')],
    weekly.length > 0 && h('div', { class: 'weekly' }, h('small', null, 'هذا الأسبوع'), weekly.map(x => {
      const n = weeklyCount(store.s.days, x.id, ws), here = (day.marks[x.id] || []).length;
      return h('div', { class: 'line' }, h('span', null, text(x), ' ', h('b', { class: n >= x.target ? 'good' : '' }, `${n} من ${x.max > x.target ? `${x.target}–${x.max}` : x.target}`)),
        h('span', { class: 'stepper' }, iconBtn('minus', `نقّص ${x.title}`, () => mutate(s => bumpWeekly(s.days[d], x.id, -1)), { disabled: !here, 'data-k': 'w-' + x.id }), iconBtn('plus', `زِد ${x.title}`, () => mutate(s => bumpWeekly(s.days[d], x.id, 1)), { 'data-k': 'w+' + x.id })));
    }))),
  ];
}

function priorities() {
  const { s, today } = store, list = s.days[today].priorities;
  const form = p => sheet(p ? 'تعديل أولوية' : 'أولوية جديدة', close => {
    const t = input('text', p?.text), g = select([['', 'بدون ربط'], ...s.goals.filter(x => x.status === 'active' || x.id === p?.goalId).map(x => [x.id, x.title])], p?.goalId || '');
    return h('form', { class: 'stack', onsubmit: e => {
      e.preventDefault(); const text = t.value.trim(); if (!text) return t.focus();
      mutate(s => { const l = s.days[store.today].priorities, v = { text, goalId: g.value || null }, x = p && l.find(y => y.id === p.id); if (x) Object.assign(x, v); else if (l.length < 3) l.push({ id: uid(), done: false, ...v }); }); close();
    } }, field('إيش أهم شي اليوم؟', t), s.goals.length > 0 && field('مرتبطة بهدف (اختياري)', g), h('button', { class: 'btn primary' }, 'احفظ'),
      p && btn('احذفها', () => { close(); mutate(s => { const d = s.days[store.today]; d.priorities = d.priorities.filter(y => y.id !== p.id); }, 'انحذفت الأولوية'); }));
  }, { safe: true });
  return card('أهم 3 أشياء اليوم', list.map(p => check(p.text, p.done, 'p' + p.id, () => mutate(s => { const x = s.days[store.today].priorities.find(y => y.id === p.id); x.done = !x.done; }), () => form(p), s.goals.find(g => g.id === p.goalId)?.title)),
    list.length < 3 && btn(list.length ? `أضف أولوية (باقي ${3 - list.length})` : 'أضف أول أولوية', () => form(), 'wide'));
}
const check = (text, on, k, toggle, edit, sub) => h('div', { class: 'check' }, h('button', { type: 'button', class: 'box-btn', role: 'checkbox', 'aria-checked': String(on), 'aria-label': text, 'data-k': k, onclick: toggle }, h('span', { class: 'box' }, icon('check'))),
  h('button', { type: 'button', class: 'check-text' + (on ? ' off' : ''), 'aria-label': 'تعديل: ' + text, onclick: edit }, text, sub && h('small', null, sub)));

function tasks() {
  const { s, today } = store, list = s.tasks.filter(t => !t.done || t.doneDay === today);
  const inp = input('text', '', { 'aria-label': 'مهمة جديدة', placeholder: 'اكتب مهمة سريعة', 'data-k': 'newtask', 'data-keep': '1', enterkeyhint: 'done' });
  const edit = t => sheet('تعديل مهمة', close => {
    const i = input('text', t.text);
    return h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); const v = i.value.trim(); if (!v) return i.focus(); mutate(s => { s.tasks.find(x => x.id === t.id).text = v; }); close(); } }, field('المهمة', i), h('button', { class: 'btn primary' }, 'احفظ'), btn('احذفها', () => { close(); mutate(s => { s.tasks = s.tasks.filter(x => x.id !== t.id); }, 'انحذفت المهمة'); }));
  }, { safe: true });
  return card('مهام سريعة', list.map(t => check(t.text, t.done, 't' + t.id, () => mutate(s => { const x = s.tasks.find(y => y.id === t.id); x.done = !x.done; x.doneDay = x.done ? store.today : null; }), () => edit(t))),
    h('form', { class: 'row', onsubmit: e => { e.preventDefault(); const text = inp.value.trim(); if (!text) return; inp.value = ''; mutate(s => { s.tasks.push({ id: uid(), text, done: false, doneDay: null }); }); } }, inp, h('button', { class: 'icon-btn solid', 'aria-label': 'أضف المهمة' }, icon('plus'))));
}

function notices() {
  const { s, today } = store, out = [], fri = weekday(today) === 5, ws = weekStart(today);
  if (fri && !s.reviews[ws]) out.push(h('section', { class: 'card notice' }, h('p', null, 'اليوم الجمعة، وقت مراجعة أسبوعك.'), btn('ابدأ المراجعة', () => document.dispatchEvent(new CustomEvent('goto', { detail: 'review' })), 'small primary')));
  if (fri && s.settings.lastBackup !== today && s.settings.backupSnooze !== today) out.push(h('section', { class: 'card notice' }, h('p', null, `تذكير الجمعة: خذ نسخة احتياطية. آخر نسخة: ${s.settings.lastBackup ? fmtGreg(s.settings.lastBackup) : 'ما فيه للحين'}.`), h('div', { class: 'row' }, btn('صدّر نسخة', exportBackup, 'small primary'), btn('مو الحين', () => mutate(s => { s.settings.backupSnooze = store.today; }), 'small'))));
  const cd = calDate(Date.now()), open = duties(s, today, Date.now()).filter(x => !x.done && !x.why).length;
  if (open && (cd !== today || minuteOf(Date.now()) >= prayerTimes(cd, s.settings.offsets).isha)) out.push(h('section', { class: 'card notice' }, h('p', null, 'قبل ما تنام، حاسب نفسك على اليوم. دقيقة وتخلص.'), btn('حاسب نفسك', () => document.dispatchEvent(new CustomEvent('goto', { detail: 'review' })), 'small primary')));
  const last = s.reviews[addDays(ws, -7)]?.a[2], next = s.reviews[ws]?.a[2];
  const pr = next ? ['أولوية الأسبوع الجاي', next] : last && ['أولوية هذا الأسبوع', last];
  if (pr) out.push(h('section', { class: 'card focus-week' }, h('small', null, pr[0]), h('b', null, pr[1])));
  return out;
}

// ===== أول تشغيل: يكتب عاداته ومحاوره بنفسه، أو يتخطى =====
let typed = null;
const PILLARS = ['الدين', 'العائلة', 'الصحة', 'الدراسة', 'العمل', 'المال', 'تطوير الذات'];
function setup() {
  typed ||= { sel: new Map(), pillars: new Set() };
  const { sel, pillars } = typed, box = habitPicker(sel);
  const done = save => {
    if (save) box.flush();
    typed = null;
    mutate(s => { s.welcomed = true; if (save) { addPicked(s, sel); s.pillars.push(...[...pillars].filter(p => !s.pillars.includes(p))); } });
  };
  return h('div', { class: 'page setup' }, h('h1', null, 'يا هلا فيك'), h('p', null, 'اضغط على العادات اللي تبغاها. الأفضل تبدأ بـ 3 إلى 5، وتقدر تغيّرها أي وقت. اختياراتك تبقى في جهازك بس، إلا لو سجّلت حساب.'),
    !signedIn() && btn('عندك حساب؟ سجّل دخول', loginSheet, 'wide'),
    card('عاداتك', box),
    card('محاور حياتك (اختياري)', h('p', { class: 'hint' }, 'مجالات ترتّب تحتها أهدافك بعدين.'), h('div', { class: 'chips' }, PILLARS.map(p => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(pillars.has(p)), onclick: e => { if (!pillars.delete(p)) pillars.add(p); e.currentTarget.setAttribute('aria-pressed', String(pillars.has(p))); } }, p)))),
    h('div', { class: 'setup-go' }, btn('ابدأ', () => done(true), 'primary'), btn('تخطّي', () => done(false))));
}

const wisdom = d => { const [ar, en, src] = wisdomOf(d); return h('blockquote', { class: 'wisdom', 'aria-label': 'حكمة اليوم' }, h('p', null, ar), h('p', { lang: 'en', dir: 'ltr' }, en), h('small', null, src)); };
export function view() {
  if (!store.s.welcomed) return setup();
  const { s, today } = store, st = streak(s.days, today), now = Date.now(), cd = calDate(now), pt = prayerTimes(cd, s.settings.offsets), np = Object.keys(PRAYERS).find(k => pt[k] > minuteOf(now));
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('div', { class: 'date' }, h('h1', null, fmtDay(today)), h('p', null, `${fmtShort(today)} · ${fmtHijri(today)}`), np && h('p', { class: 'pray' }, `${PRAYERS[np]} ${fmtTime(pt[np])}`), cd !== today && h('p', { class: 'hint' }, 'يومك لسه مستمر، والجديد يبدأ مع الفجر.')),
      h('div', { class: 'streak' + (st.frozen ? ' frozen' : '') }, h('b', null, st.count), h('span', null, st.frozen ? 'مجمّدة' : 'سلسلة')), ring(s.days[today])),
    wisdom(cd), notices(), hero(), agenda(),
    btn(s.focus.current ? 'جلسة التركيز شغّالة، ارجع لها' : 'ابدأ جلسة تركيز', () => document.dispatchEvent(new CustomEvent('goto', { detail: 'focus' })), 'wide'),
    habitsCard(today), priorities(), tasks());
}
