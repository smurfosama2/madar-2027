// تواريخ كنصوص YYYY-MM-DD بتوقيت الرياض (UTC+3 ثابت)
import { LAT, LNG, TZ } from './config.js';

const DAY = 864e5;
export const pad = n => String(n).padStart(2, '0');
const utc = d => Date.parse(d + 'T00:00:00Z');
export const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(utc(s)) && new Date(utc(s)).toISOString().slice(0, 10) === s;
export const addDays = (d, n) => new Date(utc(d) + n * DAY).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
export const weekday = d => new Date(utc(d)).getUTCDay(); // 0 = الأحد
export const weekStart = d => addDays(d, -weekday(d));
export const calDate = now => new Date(now + TZ * 36e5).toISOString().slice(0, 10);
export const minuteOf = now => { const d = new Date(now + TZ * 36e5); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
export const instant = (d, min) => utc(d) - TZ * 36e5 + min * 6e4;

export const hhmm = m => { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
export const parseHM = s => { const m = /^(\d\d):(\d\d)/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
export const fmtTime = m => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60); return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'ص' : 'م'}`; };
export const fmtRange = (a, b) => { const x = fmtTime(a), y = fmtTime(b); return `${x.at(-1) === y.at(-1) ? x.slice(0, -2) : x} – ${y}`; };
export const fmtDur = m => { const h = Math.floor(m / 60), r = m % 60; return [h && `${h} س`, (r || !h) && `${r} د`].filter(Boolean).join(' و'); };

const fmt = o => { const f = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: 'UTC', ...o }); return d => f.format(utc(d)); };
export const fmtDay = fmt({ weekday: 'long' });
export const fmtGreg = fmt({ day: 'numeric', month: 'long', year: 'numeric' });
export const fmtMonth = fmt({ month: 'long', year: 'numeric' });
export const fmtShort = fmt({ day: 'numeric', month: 'short' });
const hijriF = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const hijriN = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', month: 'numeric' });
export const fmtHijri = d => hijriF.format(utc(d));
export const hijriMonth = d => parseInt(hijriN.format(utc(d)), 10);

// ===== المواقيت =====
export const PRAYERS = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI;

function sun(jd) {
  const D = jd - 2451545, g = rad(357.529 + 0.98560028 * D), q = 280.459 + 0.98564736 * D;
  const L = rad(q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)), e = rad(23.439 - 0.00000036 * D);
  const ra = deg(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))) / 15;
  let eqt = (q / 15 - ra) % 24; if (eqt > 12) eqt -= 24; if (eqt < -12) eqt += 24;
  return { decl: Math.asin(Math.sin(e) * Math.sin(L)), eqt };
}

const cache = new Map();
// يرجّع دقائق من منتصف الليل، بدون التعديلات اليدوية
function baseTimes(date) {
  if (cache.has(date)) return cache.get(date);
  const jd0 = utc(date) / DAY + 2440587.5 - LNG / 360, lat = rad(LAT);
  const noon = h => 12 + TZ - LNG / 15 - sun(jd0 + h / 24).eqt;
  const at = (alt, guess, sign) => { // تكرارين يكفون للدقة
    let t = guess;
    for (let i = 0; i < 3; i++) {
      const { decl } = sun(jd0 + t / 24), a = typeof alt === 'function' ? alt(decl) : alt;
      t = noon(t) + sign * deg(Math.acos((Math.sin(rad(a)) - Math.sin(lat) * Math.sin(decl)) / (Math.cos(lat) * Math.cos(decl)))) / 15;
    }
    return t;
  };
  const maghrib = at(-0.833, 18, 1);
  const r = h => Math.round(h * 60);
  const t = {
    fajr: r(at(-18.5, 5, -1)), dhuhr: r(noon(12)),
    asr: r(at(decl => deg(Math.atan(1 / (1 + Math.tan(Math.abs(lat - decl))))), 15, 1)),
    maghrib: r(maghrib), isha: r(maghrib) + (hijriMonth(date) === 9 ? 120 : 90), // أم القرى: ساعتين في رمضان
  };
  cache.set(date, t);
  return t;
}
export const prayerTimes = (date, offsets = {}) => {
  const b = baseTimes(date), o = {};
  for (const k in PRAYERS) o[k] = b[k] + (offsets[k] || 0);
  return o;
};
// يوم التطبيق يبدأ من الفجر
export const appDay = (now, offsets) => { const d = calDate(now); return minuteOf(now) < prayerTimes(d, offsets).fajr ? addDays(d, -1) : d; };
