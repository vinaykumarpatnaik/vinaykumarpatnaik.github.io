// Words and numbers, shared by the page, the picture and the video.
import { KM_PER_MILE } from './geo.js';
import { placeName } from './map.js';
const DAY = 864e5, day = o => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o });
const full = day({ month: 'long', day: 'numeric', year: 'numeric' }), short = day({ month: 'short', day: 'numeric' }), onlyDay = day({ day: 'numeric' });

export const count = n => Math.round(n).toLocaleString('en-US');
export const unitWord = u => u === 'mi' ? 'miles' : 'kilometers';
export const distNumber = (km, u) => { const v = u === 'mi' ? km / KM_PER_MILE : km; return v > 0 && v < 10 ? v.toFixed(1) : count(v); };
export const dist = (km, u) => `${distNumber(km, u)} ${u}`;
export const longDate = ms => full.format(ms);
export const dayDate = d => full.format(d * DAY);
export function span(a, b) {
  const x = new Date(a * DAY), y = new Date(b * DAY); if (a === b) return short.format(x);
  const same = x.getUTCMonth() === y.getUTCMonth() && x.getUTCFullYear() === y.getUTCFullYear();
  return same ? `${short.format(x)}–${onlyDay.format(y)}` : `${short.format(x)} – ${short.format(y)}`;
}
export const plural = (n, one, many = one + 's') => `${count(n)} ${n === 1 ? one : many}`;
export const uniq = l => [...new Set(l.filter(Boolean))];
export const listOf = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
// A stop with no known town is left out when a named stop already covers that state or country.
const named = t => t.places.filter(p => p.city || !t.places.some(q => q.city && q.state === p.state && q.country === p.country));
export const tripTitle = t => listOf(uniq(named(t).map(placeName))) || 'Away from home';
export const tripWhere = t => { const names = uniq(named(t).map(placeName)); return uniq(t.places.map(p => p.state || p.country)).filter(n => !names.includes(n)).join(', '); };
/** "2026", or "" when the dates cover more than one year. */
export const yearLabel = s => { const a = new Date(s.d0 * DAY).getUTCFullYear(), b = new Date(s.d1 * DAY).getUTCFullYear(); return a === b ? String(a) : ''; };
export function roundEarth(km) {
  const n = km / 40075;
  if (n >= 1) return { n, figure: n.toFixed(1), line: 'times around the Earth.' };
  return { n, figure: Math.max(1, Math.round(n * 100)) + '%', line: 'of the way around the Earth.' };
}
