// ملف تقويم (.ics) بتنبيهات: الجوال نفسه يذكّر، حتى والتطبيق مقفل. بدون DOM.
import { occurrences } from './schedule.js';
import { addDays, calDate, instant, parseHM, weekday } from './time.js';

const stamp = ms => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
const esc = t => t.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
// السطر 75 بايت بالكثير. 18 حرف × 4 بايت يكفي لأي لغة
const fold = l => [...l].reduce((a, c, i) => a + (i && i % 18 === 0 ? '\r\n ' : '') + c, '');
export const prefs = s => ({ before: 10, review: true, days: 30, ...s.settings.remind });

export function makeIcs(s, now) {
  const { before, review, days } = prefs(s), today = calDate(now), last = addDays(today, days - 1), until = stamp(instant(last, 1439)), events = [];
  const add = (uid, title, start, min, alarm, extra = []) => events.push(['BEGIN:VEVENT', `UID:${uid}@madar2027`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + min * 6e4)}`, `SUMMARY:${esc(title)}`, ...extra,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:-PT${alarm}M`, 'END:VALARM', 'END:VEVENT']);
  // العناصر تنفرد يوم يوم، عشان الإجازات والاستثناءات ووقت الصلاة تطلع صح
  if (before >= 0) for (let d = today; d <= last; d = addDays(d, 1)) for (const o of occurrences(s.schedule, d, s.settings.offsets))
    if (o.startAt > now && !s.schedule.status[o.key]) add(`${o.key.replace('@', '-')}-${d}`, o.title, o.startAt, o.dur, before, o.location ? [`LOCATION:${esc(o.location)}`] : []);
  const next = (min, ok = () => true) => { let d = today; while (!ok(d) || instant(d, min) <= now) d = addDays(d, 1); return instant(d, min); };
  for (const h of s.habits) if (h.status === 'active' && h.remind) add('habit-' + h.id, h.title, next(parseHM(h.remind)), 15, 0, [`RRULE:FREQ=DAILY;UNTIL=${until}`]);
  if (review) add('review', 'مراجعة الأسبوع', next(17 * 60, d => weekday(d) === 5), 15, 0, [`RRULE:FREQ=WEEKLY;UNTIL=${until}`]);
  return { count: events.length, text: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//madar2027//AR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:مدار', ...events.flat(), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n' };
}
