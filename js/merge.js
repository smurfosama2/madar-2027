// دمج ثلاثي: base آخر نسخة متفق عليها، وm تعديلات هذا الجهاز، وt اللي في الحساب. لو نفس الحقل تغيّر في الاثنين ياخذ الأحدث
const J = JSON.stringify, obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const WHOLE = new Set(['timing', 'link', 'current', 'base', 'stats', 'a']); // أجزاؤها مرتبطة، فما تنخلط
export function merge3(base, m, t, mineNewer, whole = false) {
  const b = J(base), x = J(m), y = J(t);
  if (x === y || y === b) return m;
  if (x === b) return t;
  if (m === undefined) return t; // محذوف هنا ومعدّل هناك: نخلي المعدّل
  if (t === undefined) return m;
  const win = mineNewer ? m : t;
  if (whole) return win;
  if (obj(m) && obj(t)) {
    const o = {}, old = obj(base) ? base : {};
    for (const k of new Set([...Object.keys(win), ...Object.keys(m), ...Object.keys(t)])) {
      const v = k === 'draft' ? drafts(old[k], m[k], t[k], mineNewer) : merge3(old[k], m[k], t[k], mineNewer, WHOLE.has(k));
      if (v !== undefined) o[k] = v;
    }
    return o;
  }
  if (Array.isArray(m) && Array.isArray(t)) {
    const old = Array.isArray(base) ? base : [], lists = [old, m, t], byId = lists.every(l => l.every(e => obj(e) && typeof e.id === 'string') && new Set(l.map(e => e.id)).size === l.length);
    const keyed = l => { const n = {}; return new Map(l.map(e => { const k = byId ? e.id : J(e); n[k] = (n[k] || 0) + 1; return [k + '#' + n[k], e]; })); }; // الرقم يحافظ على المكرر، مثل جلستين نادي بنفس اليوم
    const [B, M, T] = lists.map(keyed), out = [];
    for (const k of new Set([...(mineNewer ? M : T).keys(), ...M.keys(), ...T.keys()])) { const v = merge3(B.get(k), M.get(k), T.get(k), mineNewer); if (v !== undefined) out.push(v); }
    return out;
  }
  return win;
}
function drafts(b = {}, m = {}, t = {}, mine) { // إجابات مرتبة بمكانها، فكل أسبوع وحدة كاملة
  return Object.fromEntries([...new Set([...Object.keys(m), ...Object.keys(t)])].map(k => [k, merge3(b[k], m[k], t[k], mine, true)]).filter(x => x[1] !== undefined));
}
