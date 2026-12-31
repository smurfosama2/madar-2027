import { behind, QUESTIONS, weekStats } from './core.js';
import { mutate, save, store } from './store.js';
import { addDays, fmtShort, weekday, weekStart } from './time.js';
import { btn, card, chips, h, toast } from './ui.js';
import { goalRow } from './manage.js';

let which = null;
const range = ws => `${fmtShort(ws)} – ${fmtShort(addDays(ws, 6))}`;
const statsView = st => [
  h('div', { class: 'stats' }, h('div', null, h('b', null, st.avg + '%'), 'متوسط العادات'), h('div', null, h('b', null, `${st.ok} من ${st.days}`), 'أيام ناجحة'), h('div', null, h('b', null, Object.values(st.focus).reduce((a, b) => a + b, 0)), 'دقيقة تركيز')),
  st.weekly.map(w => h('div', { class: 'line' }, h('span', null, w.title), h('b', null, `${w.count} من ${w.max > w.target ? `${w.target}–${w.max}` : w.target}`))),
  Object.entries(st.focus).map(([t, m]) => h('div', { class: 'line' }, h('span', null, t ? 'تركيز ' + t : 'تركيز بدون وسم'), h('b', null, `${m} دقيقة`))),
];

export function view() {
  const { s, today } = store, cur = weekStart(today), last = addDays(cur, -7), wd = weekday(today);
  const hasLast = Object.keys(s.days).some(d => weekStart(d) === last);
  const def = wd < 5 && hasLast && !s.reviews[last] ? last : cur;
  const ws = which && [cur, last].includes(which) ? which : def;
  const saved = s.reviews[ws], draft = s.draft[ws] || saved?.a || ['', '', ''];
  const goals = s.goals.filter(g => g.status === 'active');
  const areas = QUESTIONS.map((q, i) => h('label', { class: 'field' }, h('span', { class: 'question' }, q), h('textarea', {
    rows: i === 2 ? 2 : 3, maxlength: 2000, value: draft[i],
    oninput: e => { (s.draft[ws] ||= [...draft])[i] = e.target.value; save(); }, // مسودة تنحفظ مع الكتابة
  })));
  return h('div', { class: 'page' }, h('h1', null, 'المراجعة الأسبوعية'),
    hasLast && chips('الأسبوع', [[cur, 'هذا الأسبوع'], [last, 'الأسبوع اللي فات']], ws, v => { which = v; store.render(); }),
    h('p', { class: 'hint' }, range(ws) + (wd < 5 && ws === cur ? '. موعد المراجعة الجمعة، بس تقدر تكتب من الحين.' : '')),
    card('أرقام الأسبوع', statsView(weekStats(s, ws, today))),
    h('section', { class: 'card' }, h('h2', null, 'وقفة مع النفس'), areas,
      btn(saved ? 'حدّث المراجعة' : 'احفظ المراجعة', () => {
        const a = areas.map(l => l.querySelector('textarea').value.trim());
        if (!a.some(Boolean)) return toast('اكتب ولو سطر واحد');
        mutate(s => { s.reviews[ws] = { a, at: Date.now(), stats: weekStats(s, ws, today) }; delete s.draft[ws]; });
        toast('انحفظت مراجعتك');
      }, 'primary wide')),
    card('هل فيه هدف يحتاج تعديل؟', goals.length ? goals.sort((a, b) => behind(b, today) - behind(a, today)).map(g => goalRow(g, true)) : h('p', { class: 'empty' }, 'ما عندك أهداف شغّالة. تقدر تضيفها من الإعدادات.')),
    card('الأرشيف', Object.keys(s.reviews).length ? Object.keys(s.reviews).sort().reverse().map(k => h('details', null, h('summary', null, range(k)),
      statsView(s.reviews[k].stats), QUESTIONS.map((q, i) => [h('h3', null, q), h('p', { class: 'answer' }, s.reviews[k].a[i] || '—')]))) : h('p', { class: 'empty' }, 'مراجعاتك المحفوظة بتجتمع هنا.')));
}
