import { addHabit, canCorrect, bumpWeekly, dayStats, isName, streak, toggleHabit, uid, weeklyCount } from './core.js';
import { nextItem } from './schedule.js';
import { exportBackup, mutate, store } from './store.js';
import { addDays, calDate, fmtDay, fmtGreg, fmtHijri, fmtTime, weekday, weekStart } from './time.js';
import { btn, card, field, h, icon, iconBtn, input, select, sheet, svg } from './ui.js';
import * as planner from './planner.js';
import { habitForm } from './manage.js';

let seg = 'day', picked = null;
export const where = () => store.s.welcomed + seg + (picked || '');
export const follow = () => { picked = null; planner.follow(); };
export const countdown = ms => { const t = Math.max(0, Math.ceil(ms / 1000)), hh = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60); return t >= 86400 ? `${Math.floor(t / 86400)} يوم و${Math.floor(t % 86400 / 3600)} س` : hh ? `${hh} س و${m} د` : m ? `${m} د` : `${t} ث`; };

export function nextBar(onclick) {
  const el = h('button', { type: 'button', class: 'next', 'data-tick': true, onclick }), a = h('b'), b = h('span');
  el.append(b, a);
  let occ, at = 0;
  el.tick = now => {
    if (!occ || now >= occ.startAt || now - at > 6e4) { occ = nextItem(store.s.schedule, now, calDate(now), store.s.settings.offsets); at = now; }
    a.textContent = occ ? `بعد ${countdown(occ.startAt - now)}` : '';
    b.textContent = occ ? `الجاي: ${occ.title} · ${occ.date === calDate(now) ? '' : fmtDay(occ.date) + ' '}${fmtTime(occ.start)}` : 'ما فيه شي جاي في جدولك هالأسبوع';
  };
  return el;
}

function ring(day) {
  const { done, total, pct } = dayStats(day), R = 52, C = 2 * Math.PI * R, gap = total > 1 ? 7 : 0, seg = C / (total || 1);
  return h('div', { class: 'ring', role: 'img', 'aria-label': pct === null ? 'ما فيه عادات اليوم' : `أنجزت ${done} من ${total}` },
    svg('svg', { viewBox: '0 0 120 120' }, Array.from({ length: total || 1 }, (_, i) => svg('circle', { cx: 60, cy: 60, r: R, class: 'seg' + (i < done ? ' on' : ''), 'stroke-dasharray': `${seg - gap} ${C - seg + gap}`, 'stroke-dashoffset': -(i * seg + gap / 2) }))),
    h('div', null, h('strong', null, pct === null ? '—' : pct + '%'), h('small', null, `${done} من ${total}`)));
}

function strip(sel) {
  const { s, today } = store;
  return h('div', { class: 'strip', role: 'group', 'aria-label': 'آخر 8 أيام' }, Array.from({ length: 8 }, (_, i) => addDays(today, i - 7)).filter(d => s.days[d]).map(d => {
    const { pct, ok } = dayStats(s.days[d]);
    return h('button', { type: 'button', 'data-k': 'd' + d, 'aria-pressed': String(d === sel), 'aria-label': `${fmtDay(d)} ${pct ?? 0}%`, onclick: () => { picked = d === today ? null : d; store.render(); } }, h('small', null, fmtDay(d).replace('ال', '').slice(0, 5)), h('b', null, +d.slice(8)), h('i', { class: ok ? 'ok' : pct ? 'some' : '' }));
  }));
}

function habitsCard(d) {
  const day = store.s.days[d], daily = day.habits.filter(x => x.kind === 'daily'), weekly = day.habits.filter(x => x.kind === 'weekly'), ws = weekStart(d);
  const text = x => day.pressure && x.min ? x.min : x.title;
  return [
    card('عادات اليوم', daily.length ? daily.map(x => {
      const on = !!(day.marks[x.id] || []).length;
      return h('button', { type: 'button', class: 'habit', role: 'checkbox', 'aria-checked': String(on), 'data-k': 'h' + x.id, onclick: () => mutate(s => toggleHabit(s.days[d], x.id)) }, h('span', { class: 'box' }, icon('check')), h('span', null, text(x), day.pressure && x.min && h('small', null, x.title)));
    }) : [h('p', { class: 'empty' }, 'ما فيه عادات شغّالة.'), d === store.today && btn('أضف عادة', () => habitForm(), 'primary')]),
    weekly.length > 0 && card('عدّاد الأسبوع', h('p', { class: 'hint' }, 'ما يدخل في نسبة اليوم.'), weekly.map(x => {
      const n = weeklyCount(store.s.days, x.id, ws), here = (day.marks[x.id] || []).length;
      return h('div', { class: 'line' }, h('span', null, text(x), ' ', h('b', { class: n >= x.target ? 'good' : '' }, `${n} من ${x.max > x.target ? `${x.target}–${x.max}` : x.target}`)),
        h('span', { class: 'stepper' }, iconBtn('minus', `نقّص ${x.title}`, () => mutate(s => bumpWeekly(s.days[d], x.id, -1)), { disabled: !here, 'data-k': 'w-' + x.id }), iconBtn('plus', `زِد ${x.title}`, () => mutate(s => bumpWeekly(s.days[d], x.id, 1)), { 'data-k': 'w+' + x.id })));
    })),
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
  return card('أولويات اليوم', list.map(p => check(p.text, p.done, 'p' + p.id, () => mutate(s => { const x = s.days[store.today].priorities.find(y => y.id === p.id); x.done = !x.done; }), () => form(p), s.goals.find(g => g.id === p.goalId)?.title)),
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
  const last = s.reviews[addDays(ws, -7)]?.a[2], next = s.reviews[ws]?.a[2];
  const pr = next ? ['أولوية الأسبوع الجاي', next] : last && ['أولوية هذا الأسبوع', last];
  if (pr) out.push(h('section', { class: 'card focus-week' }, h('small', null, pr[0]), h('b', null, pr[1])));
  return out;
}

// ===== أول تشغيل: يكتب عاداته ومحاوره بنفسه، أو يتخطى =====
let typed = null;
function setup() {
  typed ||= { habits: ['', '', ''], pillars: ['', '', ''] };
  const group = (key, title, examples) => {
    const box = h('div', { class: 'stack' }), add = i => box.append(input('text', typed[key][i], { 'aria-label': `${title} ${i + 1}`, placeholder: examples[i] || '', oninput: e => { typed[key][i] = e.target.value; } }));
    typed[key].forEach((_, i) => add(i));
    return card(title, box, btn('سطر ثاني', () => { typed[key].push(''); add(typed[key].length - 1); box.lastChild.focus(); }, 'small', { 'aria-label': 'سطر ثاني في ' + title }));
  };
  const done = save => {
    const names = k => [...new Set(typed[k].map(x => x.trim()).filter(isName))], v = save && { habits: names('habits'), pillars: names('pillars') };
    typed = null;
    mutate(s => { s.welcomed = true; if (v) { v.habits.forEach(title => addHabit(s, { title, min: '', kind: 'daily', target: 1, max: 0 }, Date.now())); s.pillars.push(...v.pillars.filter(p => !s.pillars.includes(p))); } });
  };
  return h('div', { class: 'page setup' }, h('h1', null, 'يا هلا فيك'), h('p', null, 'اكتب عاداتك ومحاور حياتك، أو تخطّى وضيفها بعدين. كل شي تكتبه يبقى في جهازك بس.'),
    group('habits', 'عاداتك اليومية', ['مثال: قراءة 20 دقيقة', 'مثال: مشي 15 دقيقة', 'مثال: شرب ماء كافي']), group('pillars', 'محاور حياتك', ['مثال: الصحة', 'مثال: التعلّم', 'مثال: العائلة']),
    h('div', { class: 'stack' }, btn('ابدأ', () => done(true), 'primary'), btn('تخطّي', () => done(false))));
}

export function view() {
  if (!store.s.welcomed) return setup();
  const { s, today } = store, d = picked && s.days[picked] && canCorrect(picked, today) ? picked : today, past = d !== today;
  const tabs = h('div', { class: 'seg-tabs', role: 'tablist' }, [['day', 'يومي'], ['plan', 'جدولي']].map(([k, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(seg === k), 'data-k': 'seg' + k, onclick: () => { seg = k; if (k === 'plan') planner.follow(); store.render(); } }, t)));
  if (seg === 'plan') return h('div', { class: 'page plan' }, tabs, planner.view());
  const st = streak(s.days, today), pressure = s.settings.pressure;
  return h('div', { class: 'page' }, tabs,
    h('header', { class: 'date' }, h('h1', null, fmtDay(d)), h('p', null, `${fmtGreg(d)} · ${fmtHijri(d)}`), !past && calDate(Date.now()) !== today && h('p', { class: 'hint' }, 'يومك لسه مستمر، والجديد يبدأ مع الفجر.')),
    !past && notices(),
    strip(d),
    past && h('div', { class: 'card notice' }, h('p', null, 'تعدّل على يوم سابق. العادات زي ما كانت في وقتها.'), btn('ارجع لليوم', () => { picked = null; store.render(); }, 'small')),
    h('section', { class: 'card orbit' }, ring(s.days[d]), h('div', { class: 'orbit-side' },
      h('div', { class: 'streak' + (st.frozen ? ' frozen' : '') }, h('b', null, st.count), h('span', null, st.frozen ? 'السلسلة مجمّدة، اليوم يرجّعها' : 'سلسلة الأيام')),
      !past && h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(pressure), 'data-k': 'pressure', onclick: () => mutate(s => { s.settings.pressure = !pressure; }) }, h('i'), h('span', null, 'وضع الضغط', h('small', null, pressure ? 'النسخ الصغيرة تكفي' : 'لليوم الزحمة'))))),
    !past && nextBar(() => { seg = 'plan'; planner.follow(); store.render(); }),
    habitsCard(d), !past && [priorities(), tasks()]);
}
