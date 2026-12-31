// Trips typed in by hand: checking them, keeping them, backing them up, and laying them out in time.
// Nothing here touches the page or the network, so Node can test all of it.
import { distanceKm } from './geo.js';

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const LIMITS = { trips: 500, stops: 12, days: 366, name: 60, note: 1000, links: 5, url: 2000, bytes: 16 * 1024 * 1024 };
export const WAYS = ['air', 'road', 'rail', 'foot'];     // same order as MODES in build.js
export const FIRST_DAY = '1950-01-01', LAST_DAY = '2100-12-31';
const KMH = [750, 75, 110, 12];

/** Whole days since 1970 for "2026-03-05", or null when there is no such day. */
export function dayNo(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s) || s < FIRST_DAY || s > LAST_DAY) return null;
  const t = Date.parse(s + 'T00:00:00Z'); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s ? t / DAY : null;
}

// ---------- checking ----------
const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v) ? v : null;
// Control characters and the marks that flip text direction could make a name pretend to be something else.
const tidy = v => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITS.name).trim() : '';
/** A note keeps its line breaks, and loses what tidy takes out of a name. */
export const cleanNote = v => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, LIMITS.note).replace(/[\ud800-\udbff]$/, '').trim() : '';
/** A web address and an optional name for it, or null. Only http and https: anything else, such as javascript:, could run or open something here. */
export function cleanLink(v) {
  const o = obj(v), typed = typeof o?.url === 'string' ? o.url.trim() : ''; if (!typed || typed.length > LIMITS.url || /[\s\u0000-\u001f]/.test(typed)) return null;
  const full = /^https?:\/\//i.test(typed) ? typed : /^[^/:?#@]+\.[^/:?#@]+(:\d+)?([/?#]|$)/.test(typed) ? 'https://' + typed : null; if (!full) return null;
  let u; try { u = new URL(full); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !u.hostname.includes('.') || u.href.length > LIMITS.url) return null;
  const name = tidy(o.name); return name ? { url: u.href, name } : { url: u.href };
}
/** The site a link really goes to, shown beside its name so that a name cannot hide it. */
export const siteOf = link => new URL(link.url).hostname.replace(/^www\./, '');
const round = n => Math.round(n * 1e4) / 1e4;
export function cleanPlace(v) {
  const p = obj(v), name = tidy(p?.name); if (!p || !name) return null;
  if (typeof p.lat !== 'number' || typeof p.lng !== 'number' || !(Math.abs(p.lat) <= 90) || !(Math.abs(p.lng) <= 180) || (p.lat === 0 && p.lng === 0)) return null;
  return { name, area: tidy(p.area), lat: round(p.lat), lng: round(p.lng) };
}
export const placeText = p => p.area && p.area !== p.name ? `${p.name}, ${p.area}` : p.name;
const same = (a, b) => distanceKm(a.lat, a.lng, b.lat, b.lng) < 0.5;

/** Returns { trip } with only known fields, or { error, at } where "at" names the field to fix. */
export function checkTrip(raw) {
  const o = obj(raw), no = (at, error) => ({ at, error }); if (!o) return no('from', 'This trip could not be read.');
  const from = cleanPlace(o.from); if (!from) return no('from', 'Choose the town you left from.');
  const a = dayNo(o.start), b = dayNo(o.end);
  if (a === null) return no('start', 'Choose the day you left.');
  if (b === null) return no('end', 'Choose the day you got back.');
  if (b < a) return no('end', 'You got back before you left. Check the two dates.');
  if (b - a >= LIMITS.days) return no('end', 'A trip can be up to a year long. Split a longer one in two.');
  const list = Array.isArray(o.stops) ? o.stops : []; if (!list.length) return no('stop-0', 'Add at least one place you went to.');
  if (list.length > LIMITS.stops) return no('stop-' + LIMITS.stops, `A trip can have up to ${LIMITS.stops} places. Split a longer one in two.`);
  const stops = []; let last = a;
  for (const [i, s] of list.entries()) {
    const p = cleanPlace(s); if (!p) return no('stop-' + i, 'Choose a place from the list.');
    const before = stops[i - 1];
    if (before ? same(before, p) : same(from, p)) return no('stop-' + i, before ? `${p.name} is there twice in a row. Remove one.` : `The trip already starts and ends at ${p.name}. Choose where you went.`);
    if (i && s.on !== undefined && s.on !== '') {
      const d = dayNo(s.on); if (d === null || d < a || d > b) return no('on-' + i, 'That day is outside the trip. Choose one between leaving and getting back.');
      if (d < last) return no('on-' + i, `You reached ${p.name} before the place above it. Check the days or the order.`);
      p.on = s.on; last = d;
    }
    if (WAYS.includes(s.by)) p.by = s.by;
    stops.push(p);
  }
  if (stops.length > 1 && same(stops[stops.length - 1], from)) return no('stop-' + (stops.length - 1), `The trip ends back in ${from.name} by itself, so leave out this last place.`);
  // A link that is no good is left out. It never costs the person the trip.
  const note = cleanNote(o.note), links = (Array.isArray(o.links) ? o.links.slice(0, LIMITS.links) : []).map(cleanLink).filter(Boolean);
  return { trip: { id: typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) ? o.id : crypto.randomUUID(), from, start: o.start, end: o.end, stops,
    edited: Number.isFinite(o.edited) && o.edited > 0 && o.edited < Date.now() + DAY ? Math.round(o.edited) : 0, ...(note && { note }), ...(links.length && { links }) } };
}
/** The trip whose dates clash with this one. Coming home and leaving again on one day is fine, unless either was a day trip. */
export function clash(trip, list) {
  const long = t => t.start !== t.end;
  return list.find(o => o.id !== trip.id && trip.start <= o.end && o.start <= trip.end &&
    !(long(trip) && long(o) && (trip.end === o.start || o.end === trip.start))) || null;
}
export const byDate = list => [...list].sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.end < b.end ? -1 : a.end > b.end ? 1 : 0);

// ---------- keeping and backing up ----------
/** Keeps the trips in the browser storage it is given. Text it cannot read is set aside, never overwritten and lost. */
export function makeStore(getStorage, key = 'travel-map.trips') {
  const read = () => {
    let raw = null; try { raw = getStorage().getItem(key); } catch { return { trips: [], changes: 0, backed: 0, lost: 0, works: false }; }
    if (raw === null) return { trips: [], changes: 0, backed: 0, lost: 0, works: true };
    let o = null; try { o = obj(JSON.parse(raw)); } catch { /* set aside below */ }
    const list = o?.version === 1 && Array.isArray(o.trips) ? o.trips : null, r = sift(list || []);
    const lost = list ? r.skipped : 1;
    if (lost) try { const s = getStorage(); if (s.getItem(key + '.unreadable') === null) s.setItem(key + '.unreadable', raw); } catch { /* full */ }
    return { trips: r.trips, changes: Number.isInteger(o?.changes) ? o.changes : 0, backed: Number.isFinite(o?.backed) ? o.backed : 0, lost, works: true };
  };
  /** True when the browser really kept it. */
  const write = ({ trips, changes, backed }) => {
    try { const s = getStorage(), text = JSON.stringify({ version: 1, trips, changes, backed }); s.setItem(key, text); return s.getItem(key) === text; } catch { return false; }
  };
  const wipe = () => { try { const s = getStorage(); s.removeItem(key); s.removeItem(key + '.unreadable'); return true; } catch { return false; } };
  return { key, read, write, wipe };
}
/** Keeps the good trips of a list, leaves out broken ones, doubles and ones whose dates clash. */
function sift(list) {
  const trips = [], ids = new Set(); let skipped = 0;
  for (const raw of list) {
    const { trip } = checkTrip(raw);
    if (!trip || ids.has(trip.id) || trips.length >= LIMITS.trips || clash(trip, trips)) { skipped++; continue; }
    ids.add(trip.id); trips.push(trip);
  }
  return { trips, skipped };
}
export const toBackup = trips => JSON.stringify({ app: 'travel-map', kind: 'trips', version: 1, trips }, null, 1);
export const looksLikeBackup = text => /^\uFEFF?\s*\{\s*"app"\s*:\s*"travel-map"/.test(text);
/** Reads a backup file. Throws an Error with words for the person when it is not one. */
export function readBackup(text) {
  let o = null; try { o = obj(JSON.parse(text.replace(/^\uFEFF/, ''))); } catch { throw new Error('That file is damaged or is not a backup. Choose the travel-trips file you downloaded here.'); }
  if (o?.app !== 'travel-map' || o.kind !== 'trips' || !Array.isArray(o.trips)) throw new Error('That is not a backup of your trips. Choose the travel-trips file you downloaded here.');
  if (o.version !== 1) throw new Error('That backup was made by a newer version of this page. Reload the page and try again.');
  const r = sift(o.trips); if (!r.trips.length) throw new Error(o.trips.length ? 'No trip in that backup could be read.' : 'That backup has no trips in it.');
  return r;
}
/** Adds a backup to what is here. For the same trip the later edit wins; a trip whose dates clash is left out. */
export function mergeTrips(now, incoming) {
  let trips = [...now]; const n = { added: 0, updated: 0, same: 0, clashes: 0 };
  for (const t of incoming) {
    const k = trips.findIndex(x => x.id === t.id);
    if (k >= 0 && t.edited <= trips[k].edited) { n.same++; continue; }
    if (clash(t, trips) || (k < 0 && trips.length >= LIMITS.trips)) { n.clashes++; continue; }
    if (k >= 0) { trips[k] = t; n.updated++; } else { trips.push(t); n.added++; }
  }
  return { trips, ...n };
}

// ---------- laying out in time ----------
const guessOffset = lng => Math.round(lng / 15) * 60;
export const guessWay = km => km > 700 ? 0 : km < 3 ? 3 : 1;
/**
 * Turns trips into positions with times: { id, d0, d1, s, e, rows, stops }. s and e are the start of the first day and the
 * end of the last. Only the days were typed, so the hours are made up: leave in the morning, back in the evening, and time
 * shared evenly between places with no day of their own.
 */
export function layOut(trips) {
  const list = byDate(trips); let free = -Infinity;
  return list.map((t, k) => {
    const d0 = dayNo(t.start), d1 = dayNo(t.end), here = guessOffset(t.from.lng), when = (d, h, off) => d * DAY + h * HOUR - off * MIN;
    const after = k > 0 && list[k - 1].end === t.start, before = k + 1 < list.length && list[k + 1].start === t.end;
    const leave = Math.max(when(d0, after ? 15 : 8, here), free), back = Math.max(when(d1, before ? 11 : 20, here), leave + HOUR);
    free = back + MIN;
    const spots = [t.from, ...t.stops, t.from], n = t.stops.length, km = [0], way = [1], ms = [0];
    for (let i = 1; i <= n + 1; i++) {
      km[i] = distanceKm(spots[i - 1].lat, spots[i - 1].lng, spots[i].lat, spots[i].lng);
      const said = WAYS.indexOf((i <= n ? spots[i] : t.stops[0]).by);    // the way back is like the way out
      way[i] = said >= 0 ? said : guessWay(km[i]); ms[i] = km[i] / KMH[way[i]] * HOUR + (way[i] === 0 ? HOUR : 0);
    }
    const squeeze = Math.min(1, 0.6 * (back - leave) / ms.reduce((a, b) => a + b, 0)); for (let i = 1; i < ms.length; i++) ms[i] *= squeeze;
    // Arrival at each stop: the day that was typed, or evenly between the ones around it.
    const at = Array(n + 2).fill(null); at[1] = leave + ms[1]; at[n + 1] = back - ms[n + 1];
    for (let i = 2; i <= n; i++) if (spots[i].on) {
      const twins = spots.map((s, j) => j > 1 && j <= n && s.on === spots[i].on ? j : 0).filter(Boolean);
      at[i] = when(dayNo(spots[i].on), 9 + 12 * (twins.indexOf(i) + 1) / (twins.length + 1), guessOffset(spots[i].lng));
    }
    const gap = (at[n + 1] - at[1]) / (4 * n);
    for (let i = 2; i <= n; i++) if (at[i] === null) { let j = i; while (at[j] === null) j++; at[i] = at[i - 1] + (at[j] - at[i - 1]) / (j - i + 1); }
    for (let i = 2; i <= n; i++) at[i] = Math.max(at[i], at[i - 1] + gap);
    for (let i = n; i >= 2; i--) at[i] = Math.min(at[i], at[i + 1] - gap);
    const rows = [], put = (time, p, off, more) => rows.push(Object.assign([time, p.lat, p.lng, off, 1], { trip: t.id, km: 0, way: 1 }, more));
    put(leave, t.from, here, { base: true });
    for (let i = 1; i <= n; i++) {
      const go = i === n ? at[n + 1] : at[i + 1] - Math.min(ms[i + 1], 0.8 * (at[i + 1] - at[i])), off = guessOffset(spots[i].lng);
      put(at[i], spots[i], off, { km: km[i], way: way[i], stop: i - 1 }); put(go, spots[i], off, { way: way[i], stop: i - 1 });
    }
    put(back, t.from, here, { base: true, km: km[n + 1], way: way[n + 1] });
    return { id: t.id, d0, d1, s: when(d0, 0, here), e: when(d1 + 1, 0, here), from: t.from, stops: t.stops, rows };
  });
}
