// Finds towns in the bundled list, on this device. No outside search, so nobody learns what is typed.
import { distanceKm } from './geo.js';

const PLAIN = { ø: 'o', ł: 'l', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', ð: 'd', þ: 'th' };
export const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[øłđßæœıðþ]/g, c => PLAIN[c]).replace(/['’.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Names people still type, and the name in the list.
export const ALSO = { bangalore: 'Bengaluru', bombay: 'Mumbai', madras: 'Chennai', calcutta: 'Kolkata', mysore: 'Mysuru', vizag: 'Vishakhapatnam', visakhapatnam: 'Vishakhapatnam',
  cochin: 'Kochi', trivandrum: 'Thiruvananthapuram', pondicherry: 'Puducherry', shimla: 'Simla', bhubaneshwar: 'Bhubaneswar', gurugram: 'Gurgaon', baroda: 'Vadodara', kiev: 'Kyiv',
  saigon: 'Ho Chi Minh City', nyc: 'New York', 'new york city': 'New York', la: 'Los Angeles', sf: 'San Francisco', 'washington dc': 'Washington, D.C.' };

/** Prepares the bundled list for searching. */
export const makeIndex = ({ areas, list }) => list.map(([name, lat, lng, pop, area]) => { const n = name.replace(/\s+/g, ' '), a = areas[area] || ''; return { name: n, area: a, lat, lng, pop, key: fold(n), full: fold(n + ' ' + a) }; });
const bare = ({ name, area, lat, lng }) => ({ name, area, lat, lng });

/** Best matches first: the whole name, then names that start with it, then a later word. Bigger towns win a tie. */
export function findPlaces(index, text, most = 6) {
  const q = fold(text); if (q.length < 2) return [];
  const wanted = [q]; for (const [old, now] of Object.entries(ALSO)) if (old === q || (q.length > 3 && old.startsWith(q))) wanted.push(fold(now));
  const hits = [];
  for (const p of index) {
    let best = 9;
    wanted.forEach((w, k) => { best = Math.min(best, p.key === w ? k ? 0.5 : 0 : k ? 9 : p.full === w ? 0 : p.key.startsWith(w) ? 1 : p.full.startsWith(w) ? 1 : p.key.includes(' ' + w) ? 2 : 9); });
    if (best < 9) hits.push([best, p]);
  }
  return hits.sort((a, b) => a[0] - b[0] || b[1].pop - a[1].pop).slice(0, most).map(h => bare(h[1]));
}
/** "Old Faithful 44.4605, -110.8281" or just the two numbers, as Google Maps copies them. */
export function readSpot(index, text) {
  const m = /^(?:(.*?)[\s,(]+)?([+-]?\d{1,2}\.\d+)\s*°?\s*([NS])?\s*,\s*([+-]?\d{1,3}\.\d+)\s*°?\s*([EW])?\s*\)?\s*$/i.exec(text); if (!m) return null;
  const lat = +m[2] * (/s/i.test(m[3] || '') ? -1 : 1), lng = +m[4] * (/w/i.test(m[5] || '') ? -1 : 1);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (!lat && !lng)) return null;
  let near = null, far = 60; for (const p of index) { if (Math.abs(p.lat - lat) > 0.6) continue; const d = distanceKm(lat, lng, p.lat, p.lng); if (d < far) { far = d; near = p; } }
  return { name: (m[1] || '').trim() || (near ? 'Near ' + near.name : `${lat.toFixed(2)}, ${lng.toFixed(2)}`), area: near?.area || '', lat, lng };
}
/** What typed text means without picking from the list: coordinates, or a name that only one place has. */
export function settle(index, text) {
  const spot = readSpot(index, text); if (spot) return spot;
  const q = fold(text), hits = findPlaces(index, text, 50).filter(p => fold(p.name) === q || fold(p.name + ' ' + p.area) === q || fold(ALSO[q] || '') === fold(p.name));
  return hits.length === 1 ? hits[0] : null;
}
