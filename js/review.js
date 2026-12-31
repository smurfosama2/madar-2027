import { applyDone, behind, canCorrect, dayStats, duties, QUESTIONS, setWhy, toggleHabit, undoDone, weekStats, whyWeek } from './core.js';
import { mutate, save, store } from './store.js';
import { addDays, fmtShort, weekday, weekStart } from './time.js';
import { btn, card, chips, field, h, icon, input, sheet, toast } from './ui.js';
import { goalRow } from './manage.js';

let which = null, openQ = false;
const range = ws => `${fmtShort(ws)} – ${fmtShort(addDays(ws, 6))}`;
const statsView = st => [
  h('div', { class: 'stats' }, h('div', null, h('b', null, st.avg + '%'), 'متوسط العادات'), h('div', null, h('b', null, `${st.ok} من ${st.days}`), 'أيام ناجحة'), h('div', null, h('b', null, Object.values(st.focus).reduce((a, b) => a + b, 0)), 'دقيقة تركيز')),
  st.weekly.map(w => h('div', { class: 'line' }, h('span', null, w.title), h('b', null, `${w.count} من ${w.max > w.target ? `${w.target}–${w.max}` : w.target}`))),
  Object.entries(st.focus).map(([t, m]) => h('div', { class: 'line' }, h('span', null, t ? 'تركيز ' + t : 'تركيز بدون وسم'), h('b', null, `${m} دقيقة`))),
];

const REASONS = ['نسيت', 'ما كان عندي وقت', 'تعبان', 'كسلت', 'انشغلت بالجوال', 'ظرف طارئ'];
let dayPick = 0; // 0 اليوم، 1 أمس
const askWhy = (d, x) => sheet('ليش ما سويتها؟', close => {
  const save = r => { close(); mutate(s => setWhy(s.days[d], x.key, x.title, r)); }, own = input('text', REASONS.includes(x.why) ? '' : x.why, { placeholder: 'مثال: طولت في المعمل' });
  return [h('p', null, h('b', null, x.title)), h('p', { class: 'hint' }, 'جاوب بصراحة، محد يشوفها غيرك.'), chips('أسباب سريعة', REASONS.map(r => [r, r]), x.why, save),
    h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); const r = own.value.trim(); if (r) save(r); else own.focus(); } }, field('أو اكتب السبب', own), h('button', { class: 'btn primary' }, 'احفظ السبب')), x.why && btn('امسح السبب', () => save(''))];
});
function toggleDuty(d, x) {
  mutate(s => {
    if (x.kind === 'habit') toggleHabit(s.days[d], x.key);
    else if (x.kind === 'priority') { const p = s.days[d].priorities.find(p => 'p-' + p.id === x.key); p.done = !p.done; }
    else if (x.done) undoDone(s, x.occ, Date.now()); else applyDone(s, x.occ, Date.now());
  });
}
function dayCard() {
  const { s, today } = store, yes = addDays(today, -1), d = dayPick && s.days[yes] ? yes : today, list = duties(s, d, Date.now()), left = list.filter(x => !x.done);
  return card(d === today ? 'محاسبة اليوم' : 'محاسبة أمس',
    s.days[yes] && chips('اليوم اللي تحاسب عليه', [[0, 'اليوم'], [1, 'أمس']], d === today ? 0 : 1, v => { dayPick = v; store.render(); }),
    list.length ? [h('p', { class: 'hint' }, left.length ? `سويت ${list.length - left.length} من ${list.length}. اضغط «ليش؟» عند اللي ما سويته.` : 'كفو، سويت كل شي عليك.'),
      [...left, ...list.filter(x => x.done)].map(x => h('div', { class: 'duty' }, h('button', { type: 'button', class: 'box-btn', role: 'checkbox', 'aria-checked': String(x.done), 'aria-label': 'سويتها: ' + x.title, 'data-k': 'du' + x.key, onclick: () => toggleDuty(d, x) }, h('span', { class: 'box' }, icon('check'))),
        h('div', { class: x.done ? 'off' : '' }, x.title, x.why && h('small', null, 'السبب: ' + x.why)), !x.done && btn(x.why ? 'عدّل' : 'ليش؟', () => askWhy(d, x), 'small', { 'data-k': 'why' + x.key, 'aria-label': `ليش ما سويت: ${x.title}` })))]
      : h('p', { class: 'empty' }, 'ما فيه شي تحاسب عليه للحين. أضف عادة أو موعد.'));
}
function whyCard(ws) {
  const l = whyWeek(store.s, ws, Date.now());
  return l.length > 0 && card('وش عطّلك هذا الأسبوع؟', l.slice(0, 6).map(x => h('div', { class: 'line' }, h('span', null, x.reason, h('small', { class: 'sub' }, x.titles.join('، '))), h('b', null, x.n === 1 ? 'مرة' : x.n === 2 ? 'مرتين' : x.n <= 10 ? `${x.n} مرات` : `${x.n} مرة`))));
}
const WD = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
// كل عادة صف، وكل يوم دائرة تنضغط (لآخر 7 أيام)
function board(ws) {
  const { s, today } = store, days = WD.map((_, i) => addDays(ws, i)), habits = new Map();
  for (const d of [...days].reverse()) for (const x of s.days[d]?.habits || []) if (x.kind === 'daily' && !habits.has(x.id)) habits.set(x.id, x.title);
  if (!habits.size) return h('p', { class: 'empty' }, 'أضف عادات من «المزيد» وتشوف أسبوعك كله هنا.');
  return h('div', { class: 'board' }, h('div', { class: 'cells' }, days.map((d, i) => h('span', { class: d === today ? 'is-today' : '' }, h('small', null, WD[i]), h('b', null, +d.slice(8)), h('i', { class: s.days[d] && dayStats(s.days[d]).ok ? 'ok' : '' })))),
    [...habits].map(([id, title]) => {
      const has = d => s.days[d]?.habits.some(x => x.id === id), on = d => !!(s.days[d]?.marks[id] || []).length;
      return h('div', { class: 'board-row' }, h('div', null, h('b', null, title), h('small', null, `${days.filter(d => has(d) && on(d)).length} من ${days.filter(d => has(d) && d <= today).length}`)),
        h('div', { class: 'cells' }, days.map((d, i) => h('button', { type: 'button', role: 'checkbox', 'aria-checked': String(on(d)), disabled: !has(d) || !canCorrect(d, today), 'data-k': 'b' + d + id, 'aria-label': `${title}، ${WD[i]}`, onclick: () => mutate(s => toggleHabit(s.days[d], id)) }, h('span', { class: 'box' }, icon('check'))))));
    }));
}
const verdict = (st, prev) => !st.days ? 'أول ما تعلّم عاداتك تطلع نتيجتك هنا.' : !prev.days ? `التزامك ${st.avg}%.` : st.avg === prev.avg ? 'نفس مستوى الأسبوع اللي قبله.' : st.avg > prev.avg ? `أحسن من الأسبوع اللي قبله بـ ${st.avg - prev.avg}%.` : `أقل من الأسبوع اللي قبله بـ ${prev.avg - st.avg}%. وش أكثر شي عطّلك؟`;

export function view() {
  const { s, today } = store, cur = weekStart(today), last = addDays(cur, -7), wd = weekday(today);
  const hasLast = Object.keys(s.days).some(d => weekStart(d) === last);
  const def = cur;
  const ws = which && [cur, last].includes(which) ? which : def;
  const saved = s.reviews[ws], draft = s.draft[ws] || saved?.a || ['', '', ''];
  const goals = s.goals.filter(g => g.status === 'active');
  const areas = QUESTIONS.map((q, i) => h('label', { class: 'field' }, h('span', { class: 'question' }, q), h('textarea', {
    rows: i === 2 ? 2 : 3, maxlength: 2000, value: draft[i],
    oninput: e => { (s.draft[ws] ||= [...draft])[i] = e.target.value; save(); }, // مسودة تنحفظ مع الكتابة
  })));
  const st = weekStats(s, ws, today);
  return h('div', { class: 'page' }, h('h1', null, 'حاسب نفسك'),
    dayCard(),
    hasLast && chips('الأسبوع', [[cur, 'هذا الأسبوع'], [last, 'الأسبوع اللي فات']], ws, v => { which = v; store.render(); }),
    card('أسبوعك', h('p', { class: 'hint' }, `${range(ws)}. ${verdict(st, weekStats(s, addDays(ws, -7), today))}`), board(ws)),
    whyCard(ws),
    card('الأرقام', statsView(st)),
    h('details', { class: 'card', open: wd >= 5 || ws === last || !!s.draft[ws] || !!openQ, ontoggle: e => { openQ = e.target.open; } }, h('summary', null, h('h2', null, 'مراجعة الأسبوع'), h('small', null, saved ? 'محفوظة' : '3 أسئلة، موعدها الجمعة')), areas,
      btn(saved ? 'حدّث المراجعة' : 'احفظ المراجعة', () => {
        const a = areas.map(l => l.querySelector('textarea').value.trim());
        if (!a.some(Boolean)) return toast('اكتب ولو سطر واحد');
        mutate(s => { s.reviews[ws] = { a, at: Date.now(), stats: weekStats(s, ws, today) }; delete s.draft[ws]; });
        toast('انحفظت مراجعتك');
      }, 'primary wide')),
    card('أهدافك', goals.length ? goals.sort((a, b) => behind(b, today) - behind(a, today)).map(g => goalRow(g)) : h('p', { class: 'empty' }, 'ما عندك أهداف شغّالة. تقدر تضيفها من صفحة الأهداف.')),
    card('الأرشيف', Object.keys(s.reviews).length ? Object.keys(s.reviews).sort().reverse().map(k => h('details', null, h('summary', null, range(k)),
      statsView(s.reviews[k].stats), QUESTIONS.map((q, i) => [h('h3', null, q), h('p', { class: 'answer' }, s.reviews[k].a[i] || '—')]))) : h('p', { class: 'empty' }, 'مراجعاتك المحفوظة بتجتمع هنا.')));
}
