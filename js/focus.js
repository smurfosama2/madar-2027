import { advanceFocus, focusLeft, pauseFocus, resumeFocus, startFocus, stopFocus } from './core.js';
import { mutate, store } from './store.js';
import { fmtShort, fmtTime, minuteOf, pad, weekStart } from './time.js';
import { btn, card, chips, h, svg, toast } from './ui.js';
import { openSetup } from './manage.js';

let tag = null, len = 25, audio;
const REST = { 25: 5, 50: 10 };
const clock = ms => { const t = Math.ceil(ms / 1000); return pad(Math.floor(t / 60)) + ':' + pad(t % 60); };

const wakeAudio = () => { try { audio ||= new AudioContext(); audio.resume(); } catch { /* الصوت اختياري */ } };
function beep() {
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([200, 100, 200]);
  if (!audio) return;
  for (const t of [0, 0.3, 0.6]) { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 660; g.gain.value = 0.15; o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.18); }
}
// ترجّع true لو خلصت مرحلة
export function advance(now) {
  const c = store.s.focus.current;
  if (!c || c.left != null || now < c.endAt) return false;
  let phase; const min = c.work;
  mutate(s => { phase = advanceFocus(s, now); });
  beep();
  toast(phase === 'work' ? `كفو! انحسبت لك ${min} دقيقة` : 'خلصت الراحة. جاهز للي بعدها؟');
  return true;
}
export function begin(t, minutes) {
  tag = t; len = minutes; wakeAudio();
  mutate(s => startFocus(s, t, minutes, REST[minutes], Date.now()));
  document.dispatchEvent(new CustomEvent('goto', { detail: 'focus' }));
}

function dial(c) {
  const R = 130, C = 2 * Math.PI * R, total = c ? (c.phase === 'work' ? c.work : c.rest) * 6e4 : 1;
  const arc = svg('circle', { cx: 150, cy: 150, r: R, class: 'dial-arc ' + (c?.phase || ''), 'stroke-dasharray': C });
  const time = h('strong', { class: 'dial-time', role: 'timer' });
  const el = h('div', { class: 'dial', 'data-tick': true }, svg('svg', { viewBox: '0 0 300 300', 'aria-hidden': 'true' }, svg('circle', { cx: 150, cy: 150, r: R, class: 'dial-bg' }), arc),
    h('div', { class: 'dial-mid' }, h('span', null, c ? (c.phase === 'work' ? c.tag || 'تركيز' : 'راحة') : tag || 'تركيز'), time, h('small', null, c?.left != null ? 'موقّف' : c ? `تخلص ${fmtTime(minuteOf(c.endAt))}` : `راحة ${REST[len]} دقايق بعدها`)));
  el.tick = now => { const left = c ? focusLeft(c, now) : len * 6e4; time.textContent = clock(left); arc.setAttribute('stroke-dashoffset', c ? C * (1 - left / total) : 0); };
  return el;
}

export function view() {
  const { s, today } = store, c = s.focus.current;
  if (!s.tags.includes(tag)) tag = s.tags[0] || '';
  const ws = weekStart(today), week = s.focus.sessions.filter(x => weekStart(x.day) === ws), now = Date.now();
  const sum = l => l.reduce((a, x) => a + x.min, 0);
  return h('div', { class: 'page' }, h('h1', null, 'التركيز'),
    dial(c),
    c ? h('div', { class: 'row center' },
      c.left != null ? btn('كمّل', () => { wakeAudio(); mutate(s => resumeFocus(s, Date.now())); }, 'primary big') : btn('وقّف مؤقتًا', () => mutate(s => pauseFocus(s, Date.now())), 'big'),
      btn(c.phase === 'work' ? 'إنهاء' : 'تخطي الراحة', () => {
        const work = c.phase === 'work'; const min = mutate(s => stopFocus(s, Date.now()));
        if (work) toast(min ? `انحسبت لك ${min} دقيقة` : 'أقل من دقيقة، ما انحسبت');
      }, 'big')) : [
      s.tags.length > 0 && chips('الوسم', s.tags.map(t => [t, t]), tag, v => { tag = v; store.render(); }),
      chips('المدة', [[25, '25 / 5'], [50, '50 / 10']], len, v => { len = v; store.render(); }),
      btn('عدّل الوسوم', () => openSetup('lists'), 'small'),
      btn('ابدأ التركيز', () => begin(tag, len), 'primary big wide')],
    h('p', { class: 'hint' }, 'المؤقت يكمل صح حتى لو قفلت الشاشة. التنبيه الصوتي يطلع بس والتطبيق مفتوح.'),
    card('هذا الأسبوع',
      h('div', { class: 'stats' }, h('div', null, h('b', null, sum(week.filter(x => x.day === today))), 'دقيقة اليوم'), h('div', null, h('b', null, sum(week)), 'دقيقة الأسبوع')),
      [...new Set(week.map(x => x.tag))].map(t => h('div', { class: 'line' }, h('span', null, t || 'بدون وسم'), h('b', null, `${sum(week.filter(x => x.tag === t))} دقيقة`))),
      week.length ? h('details', null, h('summary', null, `الجلسات (${week.length})`), week.slice().reverse().map(x => h('div', { class: 'line' }, h('span', null, `${x.tag || 'تركيز'} — ${fmtShort(x.day)}، ${fmtTime(minuteOf(x.at))}`), h('span', null, `${x.min} د`)))) : h('p', { class: 'empty' }, 'أول جلسة لك بتظهر هنا.')));
}
