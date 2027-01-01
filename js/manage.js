// الإعدادات والعادات والأهداف وإعداد الجدول
import { APP_NAME, VERSION } from './config.js';
import { addGoal, addHabit, behind, bumpWeekly, editGoal, editHabit, FIELDS, goalProgress, isName, newState, parseImport, removeItem, renameLabel, reorder, STATUS, summary, systemStats, toggleHabit, uid } from './core.js';
import { accountCard, signedIn } from './cloud.js';
import { copySemester, TYPES } from './schedule.js';
import { makeIcs, prefs } from './reminders.js';
import { download, exportBackup, mutate, replaceState, store } from './store.js';
import { addDays, calDate, fmtGreg, fmtShort, fmtTime, parseHM, prayerTimes, PRAYERS } from './time.js';
import { askReason, btn, card, chips, confirmSheet, field, h, icon, iconBtn, input, select, sheet, toast } from './ui.js';

let sub = '', adv = false;
export const home = () => { sub = ''; };
export const where = () => sub;
const open = p => { sub = p; store.render(); };
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const err = () => h('p', { class: 'error', role: 'alert' });
const day = d => d ? fmtGreg(d) : '—';
const reasonField = () => { const i = input('text', ''); return [i, field('سبب التغيير (اختياري)', i)]; };

const PAGES = { remind: ['التذكيرات', remindPage], habits: ['العادات', habitsPage], lists: ['المحاور والوسوم', listsPage], sched: ['الفصول والإجازات', schedPage] };
export function view() {
  if (PAGES[sub]) return h('div', { class: 'page' }, h('div', { class: 'row' }, iconBtn('prev', 'رجوع', () => open('')), h('h1', null, PAGES[sub][0])), PAGES[sub][1]());
  const { s } = store, set = s.settings;
  const link = (p, sub) => h('button', { type: 'button', class: 'link-row', onclick: () => open(p) }, h('span', null, h('b', null, PAGES[p][0]), h('small', null, sub)), h('span', { 'aria-hidden': 'true' }, '‹'));
  const times = prayerTimes(calDate(Date.now()), set.offsets);
  const th = input('number', set.threshold, { min: 1, max: 100, inputmode: 'numeric', onchange: e => { const v = Math.round(num(e.target.value) ?? 0); if (v < 1 || v > 100) { e.target.value = set.threshold; return toast('اكتب رقم من 1 إلى 100'); } mutate(s => { s.settings.threshold = v; }); } });
  const backup = card('النسخ الاحتياطي', h('p', null, 'آخر نسخة: ', h('b', null, set.lastBackup ? day(set.lastBackup) : 'ما فيه للحين')), h('p', { class: 'hint' }, (signedIn() ? 'حتى مع المزامنة، النسخة تحميك لو مسحت شي بالغلط.' : 'بياناتك في هذا الجهاز بس.') + ' احفظ الملف في مكان خاص فيك.'),
      h('div', { class: 'stack' }, btn('صدّر نسخة', exportBackup, 'primary'), btn('استورد نسخة', importFlow), btn('امسح كل شي', resetFlow, 'danger')));
  return h('div', { class: 'page' }, h('h1', null, 'المزيد'),
    accountCard(),
    h('section', { class: 'card flush' }, link('habits', `${s.habits.filter(x => x.status === 'active').length} شغّالة`), h('button', { type: 'button', class: 'link-row', onclick: () => document.dispatchEvent(new CustomEvent('goto', { detail: 'focus' })) }, h('span', null, h('b', null, 'التركيز'), h('small', null, 'مؤقت المذاكرة ودقايقك')), h('span', { 'aria-hidden': 'true' }, '‹')), link('remind', 'تنبيهات من تقويم جوالك'), link('lists', 'محاور أهدافك ووسوم التركيز'), link('sched', 'الفصول، الإجازات، القوالب')),
    card('المظهر', chips('المظهر', [['dark', 'داكن'], ['light', 'فاتح']], set.theme, v => mutate(s => { s.settings.theme = v; }))),
    backup,
    h('details', { class: 'card', open: adv, ontoggle: e => { adv = e.target.open; } }, h('summary', null, h('h2', null, 'مواقيت الصلاة ونسبة النجاح')),
      field('نسبة نجاح اليوم %', th, 'اليوم ينحسب ناجح لو وصلتها. التغيير من اليوم وطالع.'),
      h('h3', null, 'المواقيت في جدة'), h('p', { class: 'hint' }, 'لو مسجدك يختلف، عدّل بالدقايق (30 بالكثير).'),
      Object.keys(PRAYERS).map(k => {
        const by = n => mutate(s => { const o = s.settings.offsets; o[k] = Math.max(-30, Math.min(30, o[k] + n)); });
        return h('div', { class: 'line' }, h('span', null, PRAYERS[k] + ' ', h('b', null, fmtTime(times[k]))),
          h('span', { class: 'stepper' }, iconBtn('minus', `قدّم ${PRAYERS[k]} دقيقة`, () => by(-1), { 'data-k': k + '-' }), h('b', { dir: 'ltr' }, (set.offsets[k] > 0 ? '+' : '') + set.offsets[k]), iconBtn('plus', `أخّر ${PRAYERS[k]} دقيقة`, () => by(1), { 'data-k': k + '+' })));
      })),
    h('p', { class: 'hint center' }, `${APP_NAME} — نسخة ${VERSION}`));
}

function importFlow() {
  const f = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
    let r;
    try { r = parseImport(await f.files[0].text()); } catch (e) { return void sheet('ما قدرنا نستورد', () => [h('p', null, e.message), h('p', { class: 'hint' }, 'بياناتك الحالية ما تغيّر فيها شي.')]); }
    sheet('راجع قبل الاستبدال', close => [
      h('p', null, 'تاريخ النسخة: ', h('b', null, r.exportedAt ? day(calDate(r.exportedAt)) : 'غير معروف')),
      h('table', null, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'الملف'), h('th', null, 'الحالي'))),
        h('tbody', null, Object.entries(summary(r.state)).map(([k, v]) => h('tr', null, h('td', null, k), h('td', null, v), h('td', null, summary(store.s)[k]))))),
      h('p', { class: 'warn' }, 'الاستيراد يستبدل كل بياناتك الحالية.'),
      h('div', { class: 'stack' }, btn('صدّر الحالي أول', exportBackup), btn('استبدل الحالي', () => { store.locked = null; store.clearUndo(); replaceState(r.state); close(); toast('تم الاستيراد'); }, 'danger'), btn('إلغاء', () => close())),
    ]);
  } });
  f.click();
}
async function resetFlow() {
  if (!await confirmSheet('تمسح كل بياناتك؟', 'عاداتك وأهدافك وجدولك ومراجعاتك كلها بتنمسح من ' + (signedIn() ? 'حسابك وكل أجهزتك' : 'هذا الجهاز') + '. الأفضل تصدّر نسخة أول.', 'كمّل')) return;
  if (!await confirmSheet('آخر تأكيد', 'ما فيه تراجع بعد هذي الخطوة.', 'امسح نهائيًا')) return;
  store.locked = null; store.clearUndo(); replaceState(newState(Date.now())); toast('بدينا من جديد');
}

// ===== سجل التغييرات =====
const show = (f, v) => v === null || v === '' ? '—' : f === 'status' ? STATUS[v] || v : f === 'kind' ? (v === 'daily' ? 'يومية' : 'أسبوعية') : String(v);
const history = id => {
  const l = store.s.log.filter(x => x.id === id).reverse();
  return l.length > 0 && h('details', null, h('summary', null, `سجل التغييرات (${l.length})`), l.map(x => h('div', { class: 'log' }, h('small', null, fmtShort(calDate(x.at))), ` ${FIELDS[x.field]}: `, x.field === 'created' ? show('', x.to) : `من ${show(x.field, x.from)} إلى ${show(x.field, x.to)}`, x.reason && h('small', null, ` (${x.reason})`))));
};
async function setStatus(kind, item, status) {
  const pausing = status !== 'active';
  const r = pausing ? await askReason(`${status === 'paused' ? 'توقيف مؤقت' : 'أرشفة'}: ${item.title}`, 'تأكيد') : { reason: '' };
  if (!r) return;
  mutate(s => { const list = kind === 'goal' ? s.goals : s.habits; (kind === 'goal' ? editGoal : editHabit)(s, list.find(x => x.id === item.id), { status }, r.reason, Date.now()); });
}
async function remove(kind, item, close) {
  if (!await confirmSheet(`حذف «${item.title}»؟`, 'ينحذف مع سجل تغييراته، ويختفي من اليوم وطالع. أرقام الأيام السابقة تبقى. لو تبي ترجع له بعدين، الأرشفة أنسب.', 'احذف')) return;
  close(); mutate(s => removeItem(s, kind, item.id), 'انحذف');
}
const order = (kind, item, same) => [iconBtn('up', `ارفع ${item.title}`, () => mutate(s => reorder(s, kind, item.id, -1, same, Date.now())), { 'data-k': 'up' + item.id }), iconBtn('down', `نزّل ${item.title}`, () => mutate(s => reorder(s, kind, item.id, 1, same, Date.now())), { 'data-k': 'dn' + item.id })];

const tools = (kind, x, same, close) => h('div', { class: 'row wrap' }, x.status === 'active' && order(kind, x, same),
  x.status === 'active' ? btn('وقّف مؤقتًا', () => { close(); setStatus(kind, x, 'paused'); }, 'small') : btn('رجّع التشغيل', () => { close(); setStatus(kind, x, 'active'); }, 'small primary'),
  x.status !== 'archived' && btn('أرشف', () => { close(); setStatus(kind, x, 'archived'); }, 'small'));

// ===== التذكيرات =====
function remindPage() {
  const p = prefs(store.s), set = patch => mutate(s => { s.settings.remind = { ...prefs(s), ...patch }; }), habits = store.s.habits.filter(x => x.status === 'active' && x.kind === 'daily');
  const send = async () => {
    const { count, text } = makeIcs(store.s, Date.now()), name = 'madar-reminders.ics';
    if (!count) return toast('ما فيه شي نذكّرك فيه. أضف وقت لعادة أو عنصر في التقويم');
    const f = new File([text], name, { type: 'text/calendar' });
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    download(name, text, 'text/calendar');
  };
  return [h('p', { class: 'hint' }, 'التنبيه يطلع من تقويم جوالك، فيوصلك حتى والتطبيق مقفل.'),
    card('مواعيدك ومحاضراتك', chips('التنبيه قبل الموعد', [[-1, 'بدون'], [0, 'وقتها'], [10, 'قبل 10 د'], [30, 'قبل 30 د'], [60, 'قبل ساعة']], p.before, v => set({ before: v }))),
    card('عاداتك', habits.length ? habits.map(x => field(x.title, input('time', x.remind, { onchange: e => mutate(s => editHabit(s, s.habits.find(y => y.id === x.id), { remind: e.target.value }, '', Date.now())) }))) : h('p', { class: 'empty' }, 'ما فيه عادات يومية شغّالة.'), habits.length > 0 && h('p', { class: 'hint' }, 'خلّ الوقت فاضي لو ما تبغى تذكير.')),
    card('مراجعة الجمعة الساعة 5 العصر', chips('مراجعة الجمعة', [[true, 'ذكّرني'], [false, 'لا']], p.review, v => set({ review: v }))),
    card('المدة', chips('مدة التذكيرات', [[14, 'أسبوعين'], [30, 'شهر'], [90, '3 شهور']], p.days, v => set({ days: v }))),
    btn('أضفها لتقويم جوالي', send, 'primary wide'),
    card('مهم', h('p', null, 'وأنت تضيفها، اختر تقويم جديد وسمّه «مدار». لو تغيّر جدولك، احذف تقويم «مدار» وأضفها من جديد، عشان ما تتكرر التنبيهات.'))];
}

// ===== العادات =====
function habitsPage() {
  const list = store.s.habits, sec = (title, items, empty) => (items.length || empty) && card(title, items.length ? items : h('p', { class: 'empty' }, empty));
  const row = x => h('button', { type: 'button', class: 'link-row', onclick: () => habitForm(x) }, h('span', null, h('b', null, x.title), h('small', null, [x.kind === 'weekly' && `${x.max > x.target ? `${x.target}–${x.max}` : x.target} بالأسبوع`, x.remind && fmtTime(parseHM(x.remind)), x.min && 'في الضغط: ' + x.min].filter(Boolean).join(' · '))), h('span', { 'aria-hidden': 'true' }, '‹'));
  const by = f => list.filter(f).map(row);
  return [h('p', { class: 'hint' }, 'اضغط على العادة عشان تعدّلها أو توقفها.'),
    btn('اختر عادات جاهزة', pickHabits, 'primary wide'), btn('أضف عادة', () => habitForm(), 'wide', { 'aria-label': 'أضف عادة' }),
    sec('اليومية', by(x => x.status === 'active' && x.kind === 'daily'), 'ما فيه عادات يومية شغّالة.'),
    sec('الأسبوعية', by(x => x.status === 'active' && x.kind === 'weekly'), 'ما فيه عادات أسبوعية شغّالة.'),
    sec('موقّفة مؤقتًا', by(x => x.status === 'paused')), sec('المؤرشفة', by(x => x.status === 'archived'))];
}
// أمثلة عامة يختار منها. ما ينضاف شي إلا اللي يضغطه. الرقم = مرات بالأسبوع
const LIBRARY = {
  'عبادة': [['الصلوات في وقتها'], ['ورد القرآن'], ['أذكار الصباح'], ['أذكار المساء'], ['السنن الرواتب'], ['قيام الليل'], ['صدقة', 1]],
  'صحة': [['نادي', 3], ['كارديو', 1], ['مشي 30 دقيقة'], ['شرب ماء كافي'], ['أكل صحي'], ['نوم بدري']],
  'تعلّم': [['مذاكرة ساعة'], ['قراءة 20 دقيقة'], ['تدريب إنجليزي'], ['مراجعة المحاضرات']],
  'حياتي': [['وقت مع الأهل'], ['بدون سوشال ميديا'], ['ترتيب الغرفة'], ['كلمت شخص جديد'], ['تخطيط بكرة']],
};
const times = n => n === 1 ? 'مرة بالأسبوع' : n === 2 ? 'مرتين بالأسبوع' : `${n} مرات بالأسبوع`;
// sel: Map العنوان ← { time, w }
export function habitPicker(sel, first = {}, mine = false) { // mine: يقدر يختار من عاداته الحالية بعد
  const own0 = mine ? store.s.habits.filter(x => x.status === 'active') : [], had = new Set(store.s.habits.map(x => x.title)), box = h('div', { class: 'stack' }), picked = h('div', { class: 'picked' });
  const own = input('text', '', { 'aria-label': 'عادة من عندك', placeholder: 'مثال: سقي الزرع', enterkeyhint: 'done' });
  const draw = () => {
    box.querySelectorAll('[data-t]').forEach(b => b.setAttribute('aria-pressed', String(sel.has(b.dataset.t))));
    picked.replaceChildren(...(sel.size ? [h('h3', null, `اخترت ${sel.size}. حدد الوقت اللي يناسبك (اختياري)`)] : []), ...[...sel].map(([t, v]) => h('div', { class: 'pick-row' }, h('b', null, t),
      v.id ? h('small', null, 'من عاداتك') : v.w ? h('small', null, times(v.w)) : input('time', v.time, { 'aria-label': 'وقت ' + t, onchange: e => { v.time = e.target.value; } }), iconBtn('close', 'شيل ' + t, () => { sel.delete(t); draw(); }))));
  };
  const addOwn = () => { const t = own.value.trim(); if (!t) return own.focus(); if (!isName(t) || had.has(t) || sel.has(t)) return toast('العادة موجودة عندك'); sel.set(t, { time: '' }); own.value = ''; draw(); };
  const taken = new Set(Object.values(first).flat().map(x => x[0]));
  box.append(...[['من عاداتك', own0.map(x => [x.title, 0, x.id])], ...[...Object.entries(first), ...Object.entries(LIBRARY).map(([g, l]) => [g, l.filter(([t]) => !taken.has(t))])].map(([g, items]) => [g, items.filter(([t]) => !had.has(t))])].filter(x => x[1].length).map(([g, items]) => h('div', { class: 'stack tight' }, h('h3', null, g), h('div', { class: 'chips' }, items.map(([t, w, id]) =>
    h('button', { type: 'button', class: 'chip', 'data-t': t, 'aria-pressed': 'false', onclick: () => { if (sel.has(t)) sel.delete(t); else sel.set(t, { time: '', w, id }); draw(); } }, t))))),
  h('h3', null, 'ما لقيتها؟ اكتبها'), h('form', { class: 'row', onsubmit: e => { e.preventDefault(); addOwn(); } }, own, h('button', { class: 'icon-btn solid', 'aria-label': 'أضف العادة اللي كتبتها' }, icon('plus'))), picked);
  draw();
  box.flush = () => { if (own.value.trim()) addOwn(); }; // لو كتب عادة وما ضغط +
  return box;
}
export const addPicked = (s, sel) => sel.forEach((v, title) => addHabit(s, { title, min: '', kind: v.w ? 'weekly' : 'daily', target: v.w || 1, max: 0, remind: v.time || '' }, Date.now()));
export const pickHabits = () => sheet('اختر عاداتك', close => {
  const sel = new Map(), box = habitPicker(sel);
  return [box, h('div', { class: 'save-bar' }, btn('أضف اللي اخترته', () => { box.flush(); if (!sel.size) return toast('اختر عادة وحدة على الأقل'); close(); mutate(s => addPicked(s, sel)); }, 'primary'))];
}, { safe: true });
export function habitForm(x) {
  sheet(x ? 'تعديل عادة' : 'عادة جديدة', close => {
    const title = input('text', x?.title, { placeholder: 'مثال: قراءة 20 دقيقة' }), min = input('text', x?.min, { placeholder: 'مثال: قراءة 5 دقايق' }), target = input('number', x?.kind === 'weekly' ? x.target : 1, { min: 1, max: 50, inputmode: 'numeric' }), max = input('number', x?.max || '', { min: 1, max: 50, inputmode: 'numeric' });
    const [reason, rf] = reasonField(), e = err();
    let kind = x?.kind || 'daily';
    const time = input('time', x?.remind), tf = h('div', { hidden: kind === 'weekly' }, field('الوقت (اختياري)', time));
    const wk = h('div', { class: 'two', hidden: kind !== 'weekly' }, field('كم مرة بالأسبوع', target), field('إلى (اختياري)', max));
    return h('form', { class: 'stack', novalidate: true, onsubmit: ev => {
      ev.preventDefault();
      const t = kind === 'weekly' ? Math.round(num(target.value) ?? 0) : 1, m = kind === 'weekly' ? Math.round(num(max.value) ?? 0) : 0;
      if (!title.value.trim()) return void (e.textContent = 'اكتب اسم العادة');
      if (t < 1 || t > 50 || m > 50 || (m && m < t)) return void (e.textContent = 'راجع عدد المرات');
      const f = { title: title.value.trim(), min: min.value.trim(), kind, target: t, max: m }, at = kind === 'daily' ? time.value : '';
      if (at !== (x?.remind || '')) f.remind = at;
      mutate(s => x ? editHabit(s, s.habits.find(y => y.id === x.id), f, reason.value.trim(), Date.now()) : addHabit(s, f, Date.now()));
      close();
    } }, field('العادة', title), field('النسخة الصغيرة', min, 'تظهر لك في وضع الضغط'), chips('النوع', [['daily', 'يومية'], ['weekly', 'أسبوعية']], kind, v => { kind = v; wk.hidden = v !== 'weekly'; tf.hidden = !wk.hidden; }), tf, wk, x && rf, e, h('button', { class: 'btn primary' }, 'احفظ'), x && tools('habit', x, y => y.status === 'active' && y.kind === x.kind, close), x && btn('احذف العادة', () => remove('habit', x, close), 'danger'), x && history(x.id));
  }, { safe: true });
}

// ===== الأهداف =====
// أمثلة عامة: النتيجة، ومعها نظام مقترح
const TEMPLATES = [
  { title: 'أقرأ 10 كتب', target: 10, unit: 'كتاب', who: 'شخص يقرأ كل يوم', system: [['قراءة 20 دقيقة']] },
  { title: 'أعدّل جسمي', who: 'شخص يهتم بصحته', system: [['نادي', 3], ['أكل صحي'], ['نوم بدري'], ['كارديو', 1]] },
  { title: 'أقوّي إنجليزيتي', who: 'شخص يتعلم كل يوم', system: [['تدريب إنجليزي'], ['أسمع مقطع إنجليزي']] },
  { title: 'أرفع معدلي', who: 'طالب يذاكر أول بأول', system: [['مذاكرة ساعة'], ['مراجعة المحاضرات']] },
  { title: 'أدّخر مبلغ', unit: 'ريال', who: 'شخص يعرف وين تروح فلوسه', system: [['أسجل مصاريفي'], ['أحوّل للادخار', 1]] },
  { title: 'أختم القرآن', target: 1, unit: 'ختمة', who: 'شخص له ورد ثابت', system: [['ورد القرآن']] },
];
const simple = g => g.target === 1 && !g.unit; // هدف بدون رقم: تحقق أو لا
export function goalsView() {
  const list = store.s.goals, of = st => list.filter(g => g.status === st), rest = [['موقّفة مؤقتًا', of('paused')], ['المؤرشفة', of('archived')]];
  return h('div', { class: 'page' }, h('h1', null, 'أهدافك'), h('p', { class: 'hint' }, 'النتيجة تقول لك وين رايح، والنظام هو اللي يوصلك. ركّز على النظام كل يوم.'),
    !list.length && card('كيف تحطها؟', h('p', null, h('b', null, 'النتيجة: '), 'أقرأ 10 كتب'), h('p', null, h('b', null, 'النظام: '), 'أقرأ 20 دقيقة كل يوم بعد المغرب')),
    of('active').map(goalCard), btn('أضف هدف', () => goalForm(), 'primary wide'),
    rest.map(([t, l]) => l.length > 0 && card(t, l.map(goalRow))));
}
function goalCard(g) {
  const { list, pct } = systemStats(store.s, g, store.today), day = store.s.days[store.today];
  return h('section', { class: 'card goal' }, goalRow(g),
    btn(simple(g) ? (g.current ? 'رجّعه غير محقق' : 'تحقق الهدف') : 'حدّث النتيجة', () => simple(g) ? mutate(s => editGoal(s, s.goals.find(x => x.id === g.id), { current: g.current ? 0 : 1 }, '', Date.now())) : resultSheet(g), 'small', { 'aria-label': 'حدّث نتيجة ' + g.title }),
    h('div', { class: 'system' }, h('div', { class: 'card-head' }, h('h3', null, 'النظام'), pct !== null && h('b', { class: pct >= 70 ? 'good' : '' }, `ماشي عليه ${pct}%`)),
      list.length ? list.map(({ h: x, n, of }) => {
        const on = !!(day.marks[x.id] || []).length, wk = x.kind === 'weekly';
        return h('button', { type: 'button', class: 'habit', role: 'checkbox', 'aria-checked': String(wk ? n >= of : on), 'aria-label': wk ? `زِد ${x.title}` : x.title, 'data-k': 'g' + g.id + x.id, onclick: () => mutate(s => wk ? bumpWeekly(s.days[store.today], x.id, 1) : toggleHabit(s.days[store.today], x.id), wk ? `انحسبت «${x.title}»` : undefined) },
          h('span', { class: 'box' }, icon(wk && n < of ? 'plus' : 'check')), h('span', null, x.title, h('small', null, wk ? `${n} من ${of} هذا الأسبوع` : `${n} من ${of} ${of === 1 ? 'يوم' : 'أيام'}${x.remind ? ' · ' + fmtTime(parseHM(x.remind)) : ''}`)));
      }) : h('p', { class: 'hint' }, 'وش بتسوي كل يوم عشان توصل؟ اختر عادة أو ثنتين.'),
      btn(list.length ? 'عدّل النظام' : 'حط النظام', () => systemSheet(g.id), list.length ? 'small' : 'primary', { 'aria-label': `${list.length ? 'عدّل' : 'حط'} نظام ${g.title}` })));
}
const resultSheet = g => sheet('وين وصلت؟', close => {
  const i = input('text', g.current, { inputmode: 'decimal' }), e = err();
  return h('form', { class: 'stack', onsubmit: ev => { ev.preventDefault(); const v = num(i.value); if (v === null) return void (e.textContent = 'اكتب رقم'); close(); mutate(s => editGoal(s, s.goals.find(x => x.id === g.id), { current: v }, '', Date.now())); } }, field(`${g.title}: من ${g.target} ${g.unit}`, i), e, h('button', { class: 'btn primary' }, 'احفظ'));
});
function systemSheet(id, tpl) {
  const g = store.s.goals.find(x => x.id === id);
  sheet('النظام اللي يوصلك', close => {
    const linked = (g.system || []).map(i => store.s.habits.find(x => x.id === i)).filter(Boolean), sel = new Map(linked.filter(x => x.status === 'active').map(x => [x.title, { id: x.id }])), who = input('text', g.who ?? tpl?.who, { placeholder: 'مثال: شخص يقرأ كل يوم' }), box = habitPicker(sel, tpl ? { 'مقترح لهدفك': tpl.system } : {}, true);
    return [h('p', { class: 'hint' }, `النتيجة: ${g.title}. اختر عادات صغيرة تقدر عليها حتى في أسوأ يوم.`), field('مين تبغى تصير؟ (اختياري)', who), box,
      h('div', { class: 'save-bar' }, btn('احفظ النظام', () => {
        box.flush(); close();
        mutate(s => {
          const ids = linked.filter(x => x.status !== 'active').map(x => x.id); // الموقّفة تبقى مربوطة وترجع مع تشغيلها
          sel.forEach((v, t) => { if (!v.id) addPicked(s, new Map([[t, v]])); ids.push(v.id || s.habits.at(-1).id); });
          Object.assign(s.goals.find(x => x.id === id), { system: ids, who: who.value.trim() });
        });
      }, 'primary'))];
  }, { safe: true });
}
export function goalRow(g) {
  const p = Math.round(goalProgress(g) * 100), late = behind(g, store.today), sys = systemStats(store.s, g, store.today).pct;
  return h('div', { class: 'item' }, h('button', { type: 'button', class: 'link-row', onclick: () => goalForm(g) }, h('span', null, h('b', null, g.title), h('small', null, [simple(g) ? (g.current ? 'تحقق' : 'ما تحقق للحين') : `${g.current} من ${g.target} ${g.unit}`, g.deadline && fmtShort(g.deadline), g.pillar, g.who, sys !== null && `النظام ${sys}%`].filter(Boolean).join(' · '))), h('b', { class: 'good' }, p + '%')),
    h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'تقدم ' + g.title, 'aria-valuenow': p, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: p + '%' } })),
    late && h('div', { class: 'offer' }, h('p', null, 'الهدف يحتاج وتيرة أسرع من الحالية. إيش يناسبك؟'), h('div', { class: 'row wrap' },
      btn('خفّف المستهدف', () => goalForm(g, 'target'), 'small'), btn('مدّد الموعد', () => goalForm(g, 'deadline'), 'small'), btn('وقّفه مؤقتًا', () => setStatus('goal', g, 'paused'), 'small'),
      btn('خلّه زي ما هو', () => { mutate(s => { s.goals.find(x => x.id === g.id).snooze = addDays(store.today, 7); }); toast('تمام، نسألك عنه بعد أسبوع'); }, 'small'))));
}
function goalForm(g, focusOn) {
  sheet(g ? 'تعديل هدف' : 'هدف جديد', close => {
    const f = {
      title: input('text', g?.title, { placeholder: 'مثال: أقرأ 12 كتاب' }), pillar: select([['', 'بدون محور'], ...store.s.pillars.map(p => [p, p])], g?.pillar), target: input('text', g && simple(g) ? '' : g?.target, { inputmode: 'decimal' }), unit: input('text', g?.unit, { placeholder: 'كتاب، كيلو، ساعة…' }),
      current: input('text', g?.current ?? 0, { inputmode: 'decimal' }), deadline: input('date', g?.deadline), quarter: select([1, 2, 3, 4].map(q => [q, `الربع ${q}`]), g?.quarter || Math.ceil(+store.today.slice(5, 7) / 3)),
    };
    const [reason, rf] = reasonField(), e = err();
    let tpl = null;
    if (focusOn) f[focusOn].autofocus = true;
    return h('form', { class: 'stack', novalidate: true, onsubmit: ev => {
      ev.preventDefault();
      const v = { title: f.title.value.trim(), pillar: f.pillar.value, target: !f.target.value.trim() && !f.unit.value.trim() ? 1 : num(f.target.value), unit: f.unit.value.trim(), current: num(f.current.value), deadline: f.deadline.value || null, quarter: +f.quarter.value };
      if (!v.title) return void (e.textContent = 'اكتب عنوان الهدف');
      if (v.target === null || v.current === null) return void (e.textContent = 'المستهدف والقيمة الحالية لازم يكونون أرقام، أو خلّ المستهدف والوحدة فاضيين');
      const made = mutate(s => g ? editGoal(s, s.goals.find(x => x.id === g.id), v, reason.value.trim(), Date.now()) : addGoal(s, v, Date.now()));
      close(); if (!g) systemSheet(made.id, tpl); // بعد النتيجة على طول: النظام
    } }, !g && h('div', { class: 'scroller' }, chips('أمثلة أهداف', TEMPLATES.map((t, i) => [i, t.title]), null, i => { tpl = TEMPLATES[i]; f.title.value = tpl.title; f.target.value = tpl.target ?? ''; f.unit.value = tpl.unit ?? ''; })),
      field('الهدف', f.title, 'النتيجة اللي تبغى توصل لها'), h('div', { class: 'two' }, field('المستهدف', f.target), field('الوحدة', f.unit)), h('p', { class: 'hint' }, 'لو هدفك ما ينقاس برقم، خلّهم فاضيين.'), field('الموعد (اختياري)', f.deadline),
      h('details', { open: !!g }, h('summary', null, 'خيارات أكثر'), h('div', { class: 'stack' }, h('div', { class: 'two' }, field('القيمة الحالية', f.current), field('الربع', f.quarter)), field('المحور', f.pillar), g && rf)), e, h('button', { class: 'btn primary' }, g ? 'احفظ' : 'التالي: النظام'), g && tools('goal', g, y => y.status === 'active', close), g && btn('احذف الهدف', () => remove('goal', g, close), 'danger'), g && history(g.id));
  }, { safe: true });
}

// ===== المحاور والوسوم =====
function listsPage() {
  const part = (list, title, hint, example) => {
    const names = store.s[list], inp = input('text', '', { 'aria-label': title + ': اسم جديد', placeholder: example, 'data-k': 'new' + list, 'data-keep': '1' });
    const ok = (v, old) => { if (!isName(v)) return toast('اكتب اسم صالح'); if (v !== old && store.s[list].includes(v)) return toast('الاسم موجود'); return true; };
    const edit = n => sheet('تعديل الاسم', close => { const i = input('text', n); return h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); const v = i.value.trim(); if (ok(v, n) !== true) return; mutate(s => renameLabel(s, list, n, v)); close(); } }, field('الاسم', i), h('button', { class: 'btn primary' }, 'احفظ')); }, { safe: true });
    return card(title, h('p', { class: 'hint' }, hint), names.map(n => h('div', { class: 'item' }, h('b', null, n), h('div', { class: 'row wrap' }, btn('تعديل', () => edit(n), 'small'), btn('حذف', () => mutate(s => renameLabel(s, list, n, null), `انحذف «${n}»`), 'small')))),
      h('form', { class: 'row', onsubmit: e => { e.preventDefault(); const v = inp.value.trim(); if (ok(v) !== true) return; inp.value = ''; mutate(s => s[list].push(v)); } }, inp, h('button', { class: 'icon-btn solid', 'aria-label': 'أضف إلى ' + title }, icon('plus'))));
  };
  return [part('pillars', 'المحاور', 'مجالات حياتك اللي ترتّب تحتها أهدافك.', 'مثال: الصحة'), part('tags', 'وسوم التركيز', 'عشان تعرف وين راحت دقايقك.', 'مثال: مشروع')];
}

// ===== إعداد جدولي =====
function schedPage() {
  const sc = store.s.schedule, row = (x, sub, edit, del) => h('div', { class: 'item' }, h('div', { class: 'item-main' }, h('b', null, x.title), h('small', null, sub)), h('div', { class: 'row wrap' }, btn('تعديل', edit, 'small'), btn('حذف', del, 'small')));
  const r = x => `${fmtShort(x.start)} – ${fmtShort(x.end)}`;
  return [
    card('الفصول الدراسية', h('p', { class: 'hint' }, 'المحاضرات توقف لحالها مع نهاية الفصل.'), sc.semesters.map(x => row(x, `${r(x)} · ${sc.series.filter(y => y.semesterId === x.id).length} عنصر`, () => rangeForm('semesters', x), async () => {
      if (await confirmSheet('حذف الفصل؟', 'عناصره الجاية بتنحذف من جدولك، والأيام السابقة تبقى.', 'احذف')) mutate(s => { const c = s.schedule; c.semesters = c.semesters.filter(y => y.id !== x.id); c.series = c.series.filter(y => y.semesterId !== x.id); }, 'انحذف الفصل');
    })), btn('أضف فصل', () => rangeForm('semesters'), 'wide')),
    card('الإجازات', h('p', { class: 'hint' }, 'تخفي المحاضرات والمعامل وعناصر الفصل بدون ما تحذفها.'), sc.holidays.map(x => row(x, r(x), () => rangeForm('holidays', x), () => mutate(s => { s.schedule.holidays = s.schedule.holidays.filter(y => y.id !== x.id); }, 'انحذفت الإجازة'))), btn('أضف إجازة', () => rangeForm('holidays'), 'wide')),
    card('القوالب السريعة', sc.presets.map(x => row(x, `${TYPES[x.type]} · ${x.dur} دقيقة`, () => presetForm(x), () => mutate(s => { s.schedule.presets = s.schedule.presets.filter(y => y.id !== x.id); }, 'انحذف القالب'))), btn('أضف قالب', () => presetForm(), 'wide')),
  ];
}
export function rangeForm(key, x, done) {
  const sem = key === 'semesters';
  sheet((x ? 'تعديل ' : 'إضافة ') + (sem ? 'فصل' : 'إجازة'), close => {
    const others = store.s.schedule.semesters, today = calDate(Date.now());
    const title = input('text', x?.title ?? (sem ? '' : 'إجازة')), start = input('date', x?.start || today), end = input('date', x?.end), copy = select([['', 'لا، ابدأ فاضي'], ...others.map(o => [o.id, o.title])], ''), e = err();
    return h('form', { class: 'stack', novalidate: true, onsubmit: ev => {
      ev.preventDefault(); ev.stopPropagation();
      const v = { title: title.value.trim(), start: start.value, end: end.value };
      if (!v.title) return void (e.textContent = 'اكتب الاسم');
      if (!v.start || !v.end || v.end < v.start) return void (e.textContent = 'النهاية لازم تكون بعد البداية');
      const id = x?.id || uid(); let n = 0;
      mutate(s => { const l = s.schedule[key]; if (x) Object.assign(l.find(y => y.id === id), v); else l.push({ id, ...v }); if (!x && copy.value) n = copySemester(s.schedule, copy.value, id); });
      close(); if (n) toast(`نسخنا ${n} عنصر للفصل الجديد`); done?.(id);
    } }, field('الاسم', title), h('div', { class: 'two' }, field('من', start), field('إلى', end)), sem && !x && others.length > 0 && field('تنسخ جدول فصل سابق؟', copy), x && h('p', { class: 'hint' }, 'التعديل يأثر على اليوم وطالع بس.'), e, h('button', { class: 'btn primary' }, 'احفظ'));
  }, { safe: true });
}
export const linkOptions = () => [['', 'بدون ربط'], ...store.s.habits.filter(x => x.status === 'active').map(x => ['habit:' + x.id, 'عادة: ' + x.title]), ...store.s.goals.filter(x => x.status === 'active').map(x => ['goal:' + x.id, 'هدف: ' + x.title])];
export const tagSelect = v => select([['', 'بدون'], ...store.s.tags.map(t => [t, t])], v || '');
function presetForm(x) {
  sheet(x ? 'تعديل قالب' : 'قالب جديد', close => {
    const title = input('text', x?.title), dur = input('number', x?.dur || 60, { min: 5, max: 1440, inputmode: 'numeric' }), tag = tagSelect(x?.tag), e = err();
    let type = x?.type || 'personal';
    const cur = x?.link ? `${x.link.type}:${x.link.id}` : '', opts = linkOptions(), known = opts.some(o => o[0] === cur), link = select(known ? opts : [...opts, [cur, 'الربط الحالي (موقّف)']], cur);
    return h('form', { class: 'stack', novalidate: true, onsubmit: ev => {
      ev.preventDefault();
      const d = Math.round(num(dur.value) ?? 0), [lt, id] = link.value.split(':');
      if (!title.value.trim()) return void (e.textContent = 'اكتب اسم القالب');
      if (d < 5 || d > 1440) return void (e.textContent = 'المدة من 5 دقايق إلى 24 ساعة');
      const v = { title: title.value.trim(), type, dur: d, tag: tag.value, link: id ? { type: lt, id, amount: x?.link?.amount || 1 } : null };
      mutate(s => { const l = s.schedule.presets; if (x) Object.assign(l.find(y => y.id === x.id), v); else l.push({ id: uid(), ...v }); }); close();
    } }, field('الاسم', title), chips('النوع', Object.entries(TYPES), type, v => { type = v; }, v => 't-' + v), field('المدة بالدقايق', dur), field('وسم التركيز', tag), field('ربط بعادة أو هدف', link), e, h('button', { class: 'btn primary' }, 'احفظ'));
  }, { safe: true });
}
export const openSetup = p => { sub = p; document.dispatchEvent(new CustomEvent('goto', { detail: 'settings' })); };
