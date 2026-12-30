// Reads the three Google Timeline export shapes. Sources for the field names are in the README.
//   android: { "semanticSegments": [ ... ] }   coordinates "47.1°, 27.5°", absolute times
//   iphone:  [ ... ]                            coordinates "geo:47.1,27.5", minutes after startTime
//   takeout: { "timelineObjects": [ ... ] }     whole numbers, degrees x 10,000,000
// The file is cut into its list items while it streams, so a 100 MB file never sits in memory as one
// string, and the bulky rawSignals part is skipped without being decoded.
import { distanceKm } from './geo.js';

export const MAX_BYTES = 1024 * 1024 * 1024;
const MAX_ITEM = 8 * 1024 * 1024;
const LISTS = new Set(['semanticSegments', 'timelineObjects']);
const T_MIN = Date.UTC(2005, 0, 1), T_MAX = Date.UTC(2100, 0, 1);

export class TimelineFileError extends Error {}

/** Feed it bytes with push(); it calls onItem(text, listName) for every object in the wanted list. */
export class ItemSplitter {
  constructor(onItem) {
    Object.assign(this, { onItem, depth: 0, inStr: false, esc: false, root: 0, listDepth: -1, list: '',
      key: null, lastKey: '', keys: [], parts: [], size: 0, item: false, skipped: 0, dec: new TextDecoder() });
  }
  push(buf) {
    let start = this.item ? 0 : -1, i = 0;
    if (!this.root) {
      while (i < buf.length && (buf[i] <= 32 || buf[i] === 0xEF || buf[i] === 0xBB || buf[i] === 0xBF)) i++;
      if (i === buf.length) return;
      if (buf[i] === 0x50 && buf[i + 1] === 0x4B) throw new TimelineFileError('That is a zip file. Unzip it first, then choose the .json file inside.');
      if (buf[i] !== 0x7B && buf[i] !== 0x5B) throw new TimelineFileError('That is not a JSON file. Choose the .json file that Google Maps exported.');
      this.root = buf[i];
      if (this.root === 0x5B) { this.listDepth = 1; this.list = 'array'; }
    }
    for (; i < buf.length; i++) {
      const c = buf[i];
      if (this.inStr) {
        if (this.esc) this.esc = false;
        else if (c === 0x5C) this.esc = true;
        else if (c === 0x22) { this.inStr = false; if (this.key) { this.lastKey = String.fromCharCode(...this.key); this.key = null; } }
        else if (this.key && this.key.length < 64) this.key.push(c);
        continue;
      }
      if (c === 0x22) { this.inStr = true; if (this.depth === 1 && this.listDepth !== 1) this.key = []; }
      else if (c === 0x7B || c === 0x5B) {
        if (this.depth === this.listDepth && c === 0x7B) { this.item = true; start = i; }
        this.depth++;
        if (c === 0x5B && this.depth === 2 && this.root === 0x7B) {
          if (this.keys.length < 50) this.keys.push(this.lastKey);
          if (LISTS.has(this.lastKey)) { this.listDepth = 2; this.list = this.lastKey; }
        }
      } else if (c === 0x7D || c === 0x5D) {
        this.depth--;
        if (this.item && this.depth === this.listDepth) { this.take(buf, start, i + 1); this.emit(); start = -1; }
        else if (this.root === 0x7B && this.depth < this.listDepth) this.listDepth = -1;
      }
    }
    if (this.item) this.take(buf, start, buf.length);
  }
  take(buf, a, b) {
    this.size += b - a;
    if (this.size > MAX_ITEM) this.parts = []; else this.parts.push(buf.slice(a, b));
  }
  emit() {
    if (this.size > MAX_ITEM) this.skipped++;
    else {
      let all = this.parts[0];
      if (this.parts.length > 1) { all = new Uint8Array(this.size); let o = 0; for (const p of this.parts) { all.set(p, o); o += p.length; } }
      this.onItem(this.dec.decode(all), this.list);
    }
    this.item = false; this.parts = []; this.size = 0;
  }
  /** True when the file closed every bracket it opened. */
  get complete() { return this.root !== 0 && this.depth === 0 && !this.inStr; }
}

const num = v => typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v) ? v : null;
const word = v => typeof v === 'string' ? v.slice(0, 80) : '';

const good = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 &&
  !(Math.abs(lat) < 1e-4 && Math.abs(lng) < 1e-4) ? [lat, lng] : null;
const e7 = (v, limit) => { let n = num(v); if (n > limit * 1e7) n -= 2 ** 32; return n / 1e7; };

/** Accepts "geo:1.5,2.5", "1.5°, 2.5°", {latLng: ...} and the E7 whole-number forms. Returns [lat, lng] or null. */
export function readPlace(v) {
  if (typeof v === 'string') {
    const m = /^\s*(?:geo:)?\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*(?:[;?].*)?$/i.exec(v);
    return m ? good(+m[1], +m[2]) : null;
  }
  const o = obj(v);
  if (!o) return null;
  if (o.latLng !== undefined) return typeof o.latLng === 'string' ? readPlace(o.latLng) : null;
  const la = o.latitudeE7 ?? o.latE7 ?? o.centerLatE7, lo = o.longitudeE7 ?? o.lngE7 ?? o.centerLngE7;
  return la === undefined || lo === undefined ? null : good(e7(la, 90), e7(lo, 180));
}

/** Returns { t: UTC milliseconds, off: minutes ahead of UTC or null when the file does not say }. */
export function readTime(v, offsetMinutes) {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,9}))?)?\s*(Z|[+-]\d\d:?\d\d)?$/i.exec(v.trim());
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31 || +m[4] > 24 || +m[5] > 59) return null;
  let t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0), +((m[7] || '0') + '00').slice(0, 3));
  let off = null;
  if (m[8] && m[8].toUpperCase() !== 'Z') {
    const d = m[8].replace(':', ''); off = (d[0] === '-' ? -1 : 1) * (+d.slice(1, 3) * 60 + +d.slice(3, 5));
    if (Math.abs(off) > 900) return null;
    t -= off * 60000;
  }
  const given = num(offsetMinutes);
  if (off === null && Math.abs(given) <= 900) { off = given; if (!m[8]) t -= off * 60000; }
  return t > T_MIN && t < T_MAX ? { t, off } : null;
}
function takeoutTime(d, key) {
  const o = obj(d); if (!o) return null;
  const s = readTime(o[key]); if (s) return s;
  const ms = num(o[key + 'Ms']); return ms > T_MIN && ms < T_MAX ? { t: ms, off: null } : null;
}

const HOME = /^(TYPE_)?(INFERRED[_ ])?HOME$/i;

/** One list item to { kind, s, e, off, ... } or null when it is not usable. */
export function readItem(item) {
  const o = obj(item); if (!o) return null;
  if (o.activitySegment || o.placeVisit) return readTakeout(o);
  const s = readTime(o.startTime, o.startTimeTimezoneUtcOffsetMinutes), e = readTime(o.endTime, o.endTimeTimezoneUtcOffsetMinutes);
  if (!s || !e || e.t < s.t) return null;
  const base = { s: s.t, e: e.t, off: s.off, offEnd: e.off };
  const visit = obj(o.visit), act = obj(o.activity);
  if (visit) {
    const c = obj(visit.topCandidate), at = c && readPlace(c.placeLocation);
    if (!at) return null;
    return { kind: 'visit', ...base, at, level: num(visit.hierarchyLevel) || 0, home: HOME.test(word(c.semanticType)) };
  }
  if (act) {
    const a = readPlace(act.start), b = readPlace(act.end);
    if (!a || !b) return null;
    const km = num(act.distanceMeters) / 1000;
    return { kind: 'move', ...base, a, b, km: km >= 0 ? km : NaN, type: word(obj(act.topCandidate)?.type), path: [] };
  }
  if (Array.isArray(o.timelinePath)) {
    const path = [];
    for (const p of o.timelinePath) {
      const at = obj(p) && readPlace(p.point); if (!at) continue;
      const abs = readTime(p.time), mins = num(p.durationMinutesOffsetFromStartTime);
      const t = abs ? abs.t : mins >= 0 && mins < 1e5 ? s.t + mins * 60000 : NaN;
      if (Number.isFinite(t)) path.push([t, at[0], at[1]]);
    }
    return path.length ? { kind: 'path', ...base, path } : null;
  }
  return null;
}

/** Things a normal export holds that are not journeys, such as trip memories. They are no fault in the file. */
const isExtra = item => { const o = obj(item); return !!o && (!!obj(o.timelineMemory) || (Array.isArray(o.timelinePath) && !o.timelinePath.length)); };

function readTakeout(o) {
  const v = obj(o.placeVisit) || obj(o.activitySegment); if (!v) return null;
  const s = takeoutTime(v.duration, 'startTimestamp'), e = takeoutTime(v.duration, 'endTimestamp');
  if (!s || !e || e.t < s.t) return null;
  const base = { s: s.t, e: e.t, off: s.off, offEnd: e.off };
  if (o.placeVisit) {
    const at = readPlace(v.location) || readPlace({ centerLatE7: v.centerLatE7, centerLngE7: v.centerLngE7 });
    return at ? { kind: 'visit', ...base, at, level: 0, home: HOME.test(word(obj(v.location)?.semanticType)) } : null;
  }
  const a = readPlace(v.startLocation), b = readPlace(v.endLocation);
  if (!a || !b) return null;
  let path = [];
  const raw = obj(v.simplifiedRawPath)?.points, way = obj(v.waypointPath)?.waypoints;
  if (Array.isArray(raw)) for (const p of raw) {
    const at = readPlace(p), t = at && takeoutTime(p, 'timestamp'); if (t) path.push([t.t, at[0], at[1]]);
  }
  if (!path.length && Array.isArray(way)) {
    // Waypoints carry no times, so spread them over the journey by distance.
    const pts = way.map(readPlace).filter(Boolean), cum = []; let sum = 0, last = a;
    for (const p of [...pts, b]) { sum += distanceKm(last[0], last[1], p[0], p[1]); cum.push(sum); last = p; }
    path = pts.map((p, i) => [s.t + (sum ? cum[i] / sum : 0) * (e.t - s.t), p[0], p[1]]);
  }
  const km = num(v.distance ?? obj(v.waypointPath)?.distanceMeters ?? obj(v.simplifiedRawPath)?.distanceMeters) / 1000;
  return { kind: 'move', ...base, a, b, km: km >= 0 ? km : NaN, type: word(v.activityType), path };
}

/** Reads several files (anything with size and stream()) into one list. */
export async function readFiles(files, onProgress = () => {}) {
  const segments = [], seen = new Set(), formats = new Set(), problems = [];
  let junk = 0, done = 0; const total = files.reduce((n, f) => n + f.size, 0);
  if (total > MAX_BYTES) throw new TimelineFileError('That is over 1 GB. Choose only the Timeline file, or fewer monthly files.');
  for (const file of files) {
    let fromFile = 0;
    const split = new ItemSplitter((text, list) => {
      let item = null, seg = null; try { item = JSON.parse(text); seg = readItem(item); } catch { /* counted as junk below */ }
      if (!seg) { if (!isExtra(item)) junk++; return; }
      fromFile++;
      const id = `${seg.kind}|${seg.s}|${seg.e}|${seg.at || seg.a || seg.path[0]}`;
      if (seen.has(id)) return;
      seen.add(id); segments.push(seg);
      formats.add(list === 'array' ? 'iphone' : list === 'semanticSegments' ? 'android' : 'takeout');
    });
    try {
      const reader = file.stream().getReader();
      for (;;) {
        const { done: end, value } = await reader.read(); if (end) break;
        for (let i = 0; i < value.length; i += 1 << 20) split.push(value.subarray(i, i + (1 << 20)));
        done += value.length; onProgress(total ? done / total : 1);
      }
      if (!split.root) throw new TimelineFileError('That file is empty. Export your Timeline again.');
      if (!fromFile) throw new TimelineFileError(
        split.keys.includes('locations') ? 'This is the older Records.json file of raw positions. Choose the monthly files in the "Semantic Location History" folder instead.'
        : split.keys.includes('timelineEdits') ? 'This is "Timeline Edits", which holds only your corrections. Export the Timeline from your phone instead.'
        : split.keys.includes('semanticSegments') || split.keys.includes('timelineObjects') || split.root === 0x5B ? 'No trips or visits could be read in that file. Check that Timeline was on, then export it again.'
        : 'That JSON file is not a Google Maps Timeline export. The export steps below show where to find the right one.');
      if (!split.complete) problems.push(`${file.name || 'The file'} ends early, so the last part may be missing. Export it again if dates are missing.`);
    } catch (err) {
      if (files.length === 1 || !(err instanceof TimelineFileError)) throw err;
      problems.push(`${file.name}: ${err.message}`);
    }
    junk += split.skipped;
  }
  if (!segments.length) throw new TimelineFileError(problems[0] || 'Nothing could be read from those files.');
  return { segments, junk, formats: [...formats], problems };
}
