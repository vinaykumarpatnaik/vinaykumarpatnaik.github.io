// Opening hours, always worked out on the shop's own clock.
// A "stamp" is minutes on that clock since 1 January 1970, so days and midnight are easy to cross.
export const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY = 1440;

// "11:30-15:00, 17:00-01:00" becomes [{open:690, close:900}, {open:1020, close:1500}].
export function parseHours(text) {
  if (typeof text !== 'string') throw new Error('write hours like "11:30-21:00", or "closed"');
  if (/^\s*closed\s*$/i.test(text)) return [];
  const list = text.split(',').map(part => {
    const m = /^\s*(\d{1,2}):(\d{2})\s*[-\u2013]\s*(\d{1,2}):(\d{2})\s*$/.exec(part);
    if (!m) throw new Error(`"${part.trim().slice(0, 30)}" is not clear. Use the 24-hour clock, like "11:30-21:00", or "closed"`);
    const [h1, m1, h2, m2] = m.slice(1).map(Number);
    if (h1 > 23 || m1 > 59 || h2 > 24 || m2 > 59 || (h2 === 24 && m2)) throw new Error(`"${part.trim()}" has a time that does not exist`);
    const open = h1 * 60 + m1;
    let close = h2 * 60 + m2;
    if (open === close) throw new Error('opening and closing time are the same. For all day write "00:00-24:00"');
    if (close < open) close += DAY; // closes after midnight
    return { open, close };
  }).sort((a, b) => a.open - b.open);
  for (let i = 1; i < list.length; i++) if (list[i].open < list[i - 1].close) throw new Error('two opening times overlap');
  return list;
}

export const dayNumber = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return NaN;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === iso ? d.getTime() / 864e5 : NaN;
};
export const isoDay = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const weekday = n => DAYS[(((n + 3) % 7) + 7) % 7]; // 1 January 1970 was a Thursday

export function shopNow(date, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(date).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) / 6e4;
}

export function hoursOn(shop, day) {
  return shop.specialDates[isoDay(day)] ?? shop.hours[weekday(day)];
}

// Opening periods as stamps, joined where one ends exactly as the next begins.
function periods(shop, from, to) {
  const out = [];
  for (let d = from; d <= to; d++) {
    for (const h of hoursOn(shop, d)) {
      const open = d * DAY + h.open, close = d * DAY + h.close, last = out.at(-1);
      if (last && open <= last.close) last.close = Math.max(last.close, close);
      else out.push({ open, close });
    }
  }
  return out;
}

// { open:true, until } or { open:false, next }. "until" is null when it does not close within a week.
export function status(shop, date) {
  const now = shopNow(date, shop.timeZone), today = Math.floor(now / DAY);
  const list = periods(shop, today - 1, today + 60);
  const current = list.find(p => p.open <= now && now < p.close);
  if (current) return { open: true, now, until: current.close - now > 7 * DAY ? null : current.close };
  return { open: false, now, next: list.find(p => p.open > now)?.open ?? null };
}

// Times a customer may choose. "asap" is offered only if the food can be ready before closing.
export function orderTimes(shop, date) {
  const { minutesNeeded, slotMinutes, daysAhead } = shop.ordering;
  const now = shopNow(date, shop.timeZone), today = Math.floor(now / DAY), earliest = now + minutesNeeded;
  const list = periods(shop, today - 1, today + daysAhead);
  const slots = [];
  for (const p of list) {
    for (let t = Math.ceil(Math.max(p.open, earliest) / slotMinutes) * slotMinutes; t < p.close; t += slotMinutes) slots.push(t);
  }
  return { asap: list.some(p => p.open <= now && earliest < p.close), slots };
}

const plain = s => s.replace(/[\u00A0\u202F\u2009]/g, ' ');
const fmt = (stamp, locale, options) =>
  plain(new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC', calendar: 'gregory' }).format(new Date(stamp * 6e4)));
export const showTime = (stamp, locale) => fmt(stamp, locale, { hour: 'numeric', minute: '2-digit' });
export const showDay = (stamp, locale) => fmt(stamp, locale, { weekday: 'short', day: 'numeric', month: 'short' });
export const showWeekday = (day, locale, width = 'long') => fmt(day * DAY, locale, { weekday: width });

export function relativeDay(stamp, now, locale) {
  const gap = Math.floor(stamp / DAY) - Math.floor(now / DAY);
  return gap === 0 ? 'today' : gap === 1 ? 'tomorrow' : gap < 7 ? 'on ' + showWeekday(Math.floor(stamp / DAY), locale) : 'on ' + showDay(stamp, locale);
}

export function describeHours(list, locale) {
  if (!list.length) return 'Closed';
  return list.map(h => (h.open === 0 && h.close === DAY ? 'All day' : `${showTime(h.open, locale)} to ${showTime(h.close, locale)}`)).join(', ');
}
