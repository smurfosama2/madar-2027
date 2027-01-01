import { APP_NAME } from './config.js';
import { init, store, mutate, exportBackup, save } from './store.js';
import { appDay, calDate, weekday, weekStart } from './time.js';
import { btn, h, icon } from './ui.js';
import * as today from './today.js';
import * as planner from './planner.js';
import * as focus from './focus.js';
import * as review from './review.js';
import * as cloud from './cloud.js';
import * as manage from './manage.js';

const TABS = { today: ['اليوم', today.view], calendar: ['التقويم', planner.view], goals: ['الأهداف', manage.goalsView], review: ['المحاسبة', review.view], settings: ['المزيد', manage.view] };
const HIDDEN = { focus: focus.view }; // تنفتح من اليوم والمزيد
const main = document.getElementById('main'), nav = document.getElementById('nav'), banners = document.getElementById('banners');
let tab = 'today', shownKey = '', update = null, seenCal = calDate(Date.now());

export function go(t) {
  tab = t; render(); main.focus({ preventScroll: true });
}
document.addEventListener('goto', e => go(e.detail));

function render() {
  const { s } = store;
  document.documentElement.dataset.theme = s.settings.theme;
  document.querySelector('meta[name=theme-color]').content = s.settings.theme === 'dark' ? '#0f172a' : '#f1f5f9';
  const act = document.activeElement, key = act?.dataset?.k, typed = act?.tagName === 'INPUT' ? act.value : null, y = window.scrollY;
  main.replaceChildren((HIDDEN[tab] || TABS[tab][1])());
  const place = tab + manage.where() + store.s.welcomed;
  window.scrollTo(0, place === shownKey ? y : 0); shownKey = place;
  const back = key && main.querySelector(`[data-k="${CSS.escape(key)}"]`);
  if (back) { if (typed !== null && back.dataset.keep) back.value = typed; back.focus({ preventScroll: true }); }
  const dueReview = weekday(store.today) === 5 && !s.reviews[weekStart(store.today)];
  nav.replaceChildren(...Object.entries(TABS).map(([k, [label]]) => h('button', { type: 'button', 'aria-current': k === tab ? 'page' : undefined, onclick: () => { manage.home(); if (k === 'calendar') planner.follow(); go(k); } },
    icon(k), h('span', null, label), k === 'review' && dueReview && h('i', { class: 'dot', role: 'img', 'aria-label': 'مراجعة الجمعة جاهزة' }))));
  drawBanners();
  tickNodes();
}
function drawBanners() {
  banners.replaceChildren(...[
    update && h('div', { class: 'banner info', role: 'status' }, h('span', null, 'يوجد تحديث'), btn('حدّث الحين', () => { save(); update.postMessage('update'); }, 'primary')),
    store.locked && h('div', { class: 'banner bad', role: 'alert' }, h('span', null, store.locked + ' — التعديلات الحين ما تنحفظ.'), btn('صدّر البيانات', exportBackup)),
    store.saveFailed && h('div', { class: 'banner bad', role: 'alert' }, h('span', null, 'ما قدرنا نحفظ آخر تعديل، يمكن المساحة ممتلئة. صدّر نسخة الحين عشان ما يضيع شي.'), btn('صدّر نسخة', exportBackup), btn('جرّب مرة ثانية', () => { save(); render(); })),
    cloud.needsLogin() && h('div', { class: 'banner info', role: 'status' }, h('span', null, 'المزامنة وقفت. سجّل دخولك مرة ثانية.'), btn('سجّل دخول', cloud.loginSheet, 'primary')),
    store.notice && h('div', { class: 'banner bad', role: 'alert' }, h('span', null, store.notice), btn('تمام', () => { store.notice = null; drawBanners(); })),
  ].filter(Boolean));
}

const tickNodes = () => document.querySelectorAll('[data-tick]').forEach(n => n.tick?.(Date.now()));
function tick() {
  const now = Date.now();
  if (focus.advance(now)) return;
  if (appDay(now, store.s.settings.offsets) !== store.today || calDate(now) !== seenCal) { seenCal = calDate(now); planner.follow(); mutate(() => {}); }
  tickNodes();
}

document.title = APP_NAME;
document.head.append(h('meta', { name: 'apple-mobile-web-app-title', content: APP_NAME }));
init();
store.render = render;
render();
tick();
setInterval(tick, 1000);
cloud.start();
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const offer = w => { if (w && navigator.serviceWorker.controller) { update = w; drawBanners(); } };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {}); // بدون عامل الخدمة التطبيق يشتغل، بس مو أوفلاين
}
