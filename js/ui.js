// أدوات الواجهة. كل نص من المستخدم يدخل كـ textContent
// (ولا يدخل كـ HTML أبدًا)
import { store } from './store.js';

const fill = (el, kids) => { for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false && k !== '') el.append(k); return el; };
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'open') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return fill(el, kids);
}
export function svg(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return fill(el, kids);
}
const ICONS = {
  today: 'M12 3a9 9 0 1 0 9 9M8.5 12l2.5 2.5L20 5.5', focus: 'M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10v4.2l2.6 1.8M9.5 2.5h5',
  review: 'M6 3h12v18H6zM9.5 8h5M9.5 12h5M9.5 16h3', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  goals: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 11.9v.2',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4',
  plus: 'M12 5v14M5 12h14', next: 'M15 5l-7 7 7 7', prev: 'M9 5l7 7-7 7', check: 'M5 12.5l4.5 4.5L19 7.5', up: 'M6 14l6-6 6 6', down: 'M6 10l6 6 6-6', close: 'M6 6l12 12M18 6L6 18', minus: 'M5 12h14',
};
export const icon = n => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: ICONS[n] }));

export const btn = (label, onclick, cls = '', extra) => h('button', { type: 'button', class: 'btn ' + cls, onclick, ...extra }, label);
export const iconBtn = (name, label, onclick, extra) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onclick, ...extra }, icon(name));
export const card = (title, ...kids) => h('section', { class: 'card' }, title && h('h2', null, title), ...kids);
export const field = (label, input, hint) => (input.setAttribute('aria-label', label), h('label', { class: 'field' }, h('span', null, label), input, hint && h('small', null, hint)));
export const input = (type, value, extra) => h('input', { type, value: value ?? '', maxlength: type === 'text' ? 200 : undefined, ...extra });
export const select = (opts, value, extra) => { const el = h('select', extra, opts.map(([v, t]) => h('option', { value: v }, t))); el.value = String(value ?? ''); return el; };
export const chips = (label, opts, value, onpick, cls) => {
  const el = h('div', { class: 'chips', role: 'group', 'aria-label': label });
  let cur = value;
  const draw = () => el.replaceChildren(...opts.map(([v, t]) => h('button', { type: 'button', class: `chip ${cls ? cls(v) : ''}`, 'aria-pressed': String(v === cur), onclick: e => { cur = v; draw(); el.children[opts.findIndex(o => o[0] === v)].focus({ preventScroll: true }); onpick(v); e.stopPropagation(); } }, t)));
  draw();
  el.set = v => { cur = v; draw(); };
  return el;
};

let sheetN = 0;
// نافذة سفلية. build(close) ترجّع المحتوى. safe = الضغط برا ما يقفلها (نماذج فيها كتابة)
export function sheet(title, build, { safe = false, onclose } = {}) {
  const id = 'sheet' + ++sheetN, dlg = h('dialog', { class: 'sheet', 'aria-labelledby': id });
  const close = v => { dlg.result = v; dlg.close(); };
  dlg.append(h('header', null, h('h2', { id }, title), iconBtn('close', 'إغلاق', () => close())), h('div', { class: 'sheet-body' }, build(close)));
  dlg.addEventListener('close', () => { dlg.remove(); onclose?.(dlg.result); });
  dlg.addEventListener('click', e => { if (e.target === dlg && !safe) close(); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}
export const choose = (title, text, opts) => new Promise(res => sheet(title, close => [
  text && h('p', null, text), h('div', { class: 'stack' }, opts.map(([v, label, cls]) => btn(label, () => close(v), cls))),
], { onclose: res }));
export const confirmSheet = (title, text, yes, cls = 'danger') => choose(title, text, [[true, yes, cls], [false, 'رجوع']]);
export const askReason = (title, yes) => new Promise(res => sheet(title, close => {
  const i = input('text', '');
  return h('form', { class: 'stack', onsubmit: e => { e.preventDefault(); close({ reason: i.value.trim() }); } }, field('السبب (اختياري)', i), h('button', { class: 'btn primary' }, yes));
}, { onclose: res }));

let toastTimer;
export function clearToast() { clearTimeout(toastTimer); document.getElementById('toast').replaceChildren(); }
export function toast(msg, undo) {
  const box = document.getElementById('toast');
  clearTimeout(toastTimer);
  box.replaceChildren(h('div', { class: 'toast' }, h('span', null, msg), undo && btn('تراجع', () => { clearToast(); undo(); }, 'link')));
  // النوافذ المفتوحة تغطي الصفحة، فنرفع الرسالة فوقها
  if (box.showPopover) { try { box.hidePopover(); } catch { /* مقفلة أصلًا */ } box.showPopover(); }
  toastTimer = setTimeout(clearToast, undo ? 9000 : 4500);
}
store.toast = toast;
store.clearUndo = clearToast;
