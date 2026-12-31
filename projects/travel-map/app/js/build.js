// Turns Timeline items into a clean track, distances, trips and a privacy-safe path to draw.
import { distanceKm, greatCircle, lngStep, mercX, mercY, offsetPoint, shapeAt, wrapLng } from './geo.js';

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, USA = 'United States of America';
export const RULES = {
  tripKm: 80,          // a trip is time spent further than this from home
  tripMinHours: 1,     // ...for at least this long
  mergeHours: 3,       // a shorter stop near home does not end a trip
  maxKmh: 1200,        // faster than an airliner: a GPS mistake
  spikeKmh: 250,       // out-and-back faster than this in a moment: a GPS mistake
  placeKm: 0.25,       // visits this close count as one place
};
export const MODES = ['air', 'road', 'rail', 'foot'];
const MODE_OF = [[/FLY/i, 0], [/MOTORCYCL/i, 1], [/TRAIN|SUBWAY|TRAM|FERRY|BOAT|SAIL|FUNICULAR|GONDOLA|RAIL/i, 2],
  [/WALK|RUN|FOOT|CYCL|HIK|SKI|SWIM|SKAT|ROW|KAYAK|WHEELCHAIR|SNOW/i, 3], [/VEHICLE|DRIV|BUS|TAXI|CAR/i, 1]];
export const modeOf = type => (MODE_OF.find(([r]) => r.test(type)) || [0, -1])[1];
function guessMode(km, hours) {
  const v = km / Math.max(hours, 1 / 60);
  return km > 800 || (km > 200 && v > 250) ? 0 : v < 8 && km < 5 ? 3 : 1;
}
const guessOffset = lng => Math.round(lng / 15) * 60;
export const localDay = (t, off) => Math.floor((t + off * MIN) / DAY);

/** Groups visits into places and returns them, longest total stay first. */
export function rankPlaces(visits, from = -Infinity, to = Infinity) {
  const cells = new Map(), places = [], G = 200;
  for (const v of visits) {
    const ms = Math.min(v.e, to) - Math.max(v.s, from); if (ms <= 0) continue;
    const [lat, lng] = v.at, cy = Math.floor(lat * G), cx = Math.floor(lng * G); let hit = null;
    for (let y = cy - 1; y <= cy + 1 && !hit; y++) for (let x = cx - 2; x <= cx + 2 && !hit; x++)
      hit = (cells.get(y + ':' + x) || []).find(p => distanceKm(p.at[0], p.at[1], lat, lng) < RULES.placeKm) || null;
    if (!hit) {
      hit = { at: [lat, lng], ms: 0, home: false }; places.push(hit);
      const k = cy + ':' + cx; if (cells.has(k)) cells.get(k).push(hit); else cells.set(k, [hit]);
    }
    hit.ms += ms; hit.home ||= v.home;
  }
  return places.sort((a, b) => b.ms - a.ms);
}

/** Takes the days of typed trips out of the file, so nothing is counted twice. Marks each trip that replaced something. */
function cutOut(visits, moves, loose, typed) {
  const days = [...typed].sort((a, b) => a.s - b.s), until = []; days.forEach((t, k) => { until[k] = Math.max(t.e, until[k - 1] ?? -Infinity); });
  const over = (a, b) => {
    let lo = 0, hi = days.length; while (lo < hi) { const m = (lo + hi) >> 1; if (until[m] > a) hi = m; else lo = m + 1; }
    const hit = []; for (; lo < days.length && days[lo].s < b; lo++) if (days[lo].e > a) { days[lo].replaces = true; hit.push(days[lo]); }
    return hit;
  };
  const left = visits.flatMap(v => {
    const parts = [], { off } = v, offEnd = v.offEnd ?? off; let from = v.s;
    for (const t of over(v.s, v.e)) { if (t.s > from) parts.push({ ...v, s: from, e: t.s, off, offEnd: off }); from = Math.max(from, t.e); }
    if (from === v.s && !parts.length) return [v];
    if (from < v.e) parts.push({ ...v, s: from, off: offEnd }); return parts;
  });
  return { visits: left.sort((a, b) => a.s - b.s), moves: moves.filter(m => !over(m.s, m.e).length), loose: loose.filter(r => !over(r[0], r[0] + 1).length) };
}

/** Puts every usable position in time order: rows of [t, lat, lng, off, order]. */
function collect(segments, typed) {
  let visits = segments.filter(s => s.kind === 'visit' && s.level === 0).sort((a, b) => a.s - b.s);
  let moves = segments.filter(s => s.kind === 'move').sort((a, b) => a.s - b.s), loose = [];
  for (const s of segments) if (s.path) for (const [t, la, lo] of s.path) loose.push([t, la, lo, s.off ?? guessOffset(lo), 1.5]);
  if (typed.length) ({ visits, moves, loose } = cutOut(visits, moves, loose, typed));
  const rows = [], add = (t, p, off, order) => rows.push([t, p[0], p[1], off ?? guessOffset(p[1]), order]);
  for (const v of visits) { add(v.s, v.at, v.off, 3); add(v.e, v.at, v.offEnd ?? v.off, 0); }
  for (const m of moves) { add(m.s, m.a, m.off, 1); add(m.e, m.b, m.offEnd ?? m.off, 2); }
  loose.sort((a, b) => a[0] - b[0]);
  // While parked at a place, phone positions wander. Keep only the place itself.
  let i = 0;
  for (const r of loose) {
    while (i < visits.length && visits[i].e < r[0]) i++;
    const v = visits[i];
    if (v && r[0] >= v.s && distanceKm(v.at[0], v.at[1], r[1], r[2]) < 1) continue;
    rows.push(r);
  }
  rows.sort((a, b) => a[0] - b[0] || a[4] - b[4]);
  return { rows, visits, moves };
}

/** Drops impossible positions. Returns the kept rows and how many were dropped. */
export function dropJumps(rows) {
  const kept = []; let dropped = 0;
  const km = (a, b) => distanceKm(a[1], a[2], b[1], b[2]);
  const kmh = (a, b) => km(a, b) / Math.max((b[0] - a[0]) / HOUR, 1 / 60);
  for (let i = 0; i < rows.length; i++) {
    const p = rows[i], last = kept[kept.length - 1], next = rows[i + 1];
    if (last) {
      const d = km(last, p);
      if (next && d > 5 && kmh(last, p) > RULES.spikeKmh && kmh(p, next) > RULES.spikeKmh && km(last, next) < 0.2 * (d + km(p, next))) { dropped++; continue; }
      if (d > 2 && kmh(last, p) > RULES.maxKmh) {
        // Trust the new position only when the next ones agree with it and not with the old one.
        let withNew = 0, withOld = 0;
        for (let k = i + 1; k <= i + 4 && k < rows.length; k++) { if (km(p, rows[k]) < km(last, rows[k])) withNew++; else withOld++; }
        if (withNew <= withOld) { dropped++; continue; }
        p.gap = true;
      }
    }
    kept.push(p);
  }
  return { kept, dropped };
}

/** Clean track with a distance and a travel type for each step. typed: trips entered by hand, from layOut(). */
export function makeTrack(segments, typed = []) {
  for (const t of typed) t.replaces = false;
  const { rows, visits, moves } = collect(segments, typed), jumps = dropJumps(rows), { dropped } = jumps; let { kept } = jumps;
  if (typed.length) kept = kept.concat(...typed.map(t => t.rows)).sort((a, b) => a[0] - b[0]);
  const n = kept.length, step = new Float64Array(n), mode = new Int8Array(n).fill(-1);
  // A typed trip brings its own distances, measured between towns. The way from its town to the recorded home is never
  // counted: exact distances from the true home to known towns would give the home away.
  if (typed.length) for (let i = 0; i < n; i++) {
    const p = kept[i], q = kept[i - 1]; if (!q || (!p.trip && !q.trip)) continue;
    mode[i] = p.trip && p.trip === q.trip ? p.way : 1; if (p.trip !== q.trip) p.gap = true;
  }
  for (let i = 1; i < n; i++) step[i] = kept[i].gap ? 0 : kept[i].trip ? kept[i].km : distanceKm(kept[i - 1][1], kept[i - 1][2], kept[i][1], kept[i][2]);
  // Google's own journey distance follows roads, so prefer it when it is believable.
  let i = 1;
  for (const m of moves) {
    while (i < n && kept[i][0] <= m.s) i++;
    let j = i, sum = 0; const type = modeOf(m.type);
    while (j < n && kept[j][0] <= m.e) { sum += step[j]; mode[j] = type; j++; }
    const straight = distanceKm(m.a[0], m.a[1], m.b[0], m.b[1]);
    if (sum > 0 && m.km >= 0.9 * straight && m.km <= 2 * Math.max(sum, straight) + 2) for (let k = i; k < j; k++) step[k] *= m.km / sum;
    i = j;
  }
  for (let k = 1; k < n; k++) if (mode[k] < 0) mode[k] = guessMode(step[k], (kept[k][0] - kept[k - 1][0]) / HOUR);
  if (n) mode[0] = 1;
  return { rows: kept, step, mode, dropped, visits, moves, typed };
}

/** The year to show first: the wanted one, if any, or the latest with something to draw. Dates after this year come last. */
export function pickYear(rows, want, thisYear = new Date().getFullYear()) {
  const count = new Map();
  for (const r of rows) { const y = new Date(localDay(r[0], r[3]) * DAY).getUTCFullYear(); count.set(y, (count.get(y) || 0) + 1); }
  const years = [...count].filter(([, n]) => n > 1).map(([y]) => y).sort((a, b) => b - a);
  return years.includes(want) ? want : years.find(y => y <= thisYear) ?? years[0] ?? null;
}

export function dataRange(segments, typed = []) {
  let a = Infinity, b = -Infinity;
  for (const t of typed) { a = Math.min(a, t.d0); b = Math.max(b, t.d1); }
  for (const s of segments) {
    const p = s.at || s.a || [s.path[0][1], s.path[0][2]], off = s.off ?? guessOffset(p[1]);
    a = Math.min(a, localDay(s.s, off)); b = Math.max(b, localDay(s.e, s.offEnd ?? off));
  }
  return [a, b];
}

/** The spot whose surroundings are hidden, moved off centre so the circle does not point at the door. */
export function hideZone(at, radiusKm, random = Math.random) {
  return { at: offsetPoint(at[0], at[1], radiusKm * (0.25 + 0.35 * random()), 360 * random()), km: radiusKm };
}

export function nameOf(at, atlas) {
  if (!atlas) return { city: '', state: '', country: '' };
  const country = shapeAt(atlas.world, at[0], at[1]) || '';
  const state = country === USA ? shapeAt(atlas.states, at[0], at[1]) || '' : '';
  const area = atlas.places.areas.indexOf(state || country); let city = '', best = 0;
  for (const [n, la, lo, pop, where] of atlas.places.list) {
    if (where !== area || Math.abs(la - at[0]) > 0.5) continue;
    const d = distanceKm(at[0], at[1], la, lo); if (d > 45) continue;
    const score = Math.sqrt(pop) / (d + 6) ** 1.5; if (score > best) { best = score; city = n; }
  }
  return { city, state, country: country === USA ? 'United States' : country };
}

/**
 * opts: { from, to (local day numbers, inclusive), hide, hideKm, round (0, 1 or 10 km) }
 * Everything returned is already masked. The caller never receives the real home position.
 */
export function buildYear(segments, track, opts, atlas, random = Math.random) {
  const all = track.rows; let a = -1, z = -1;
  for (let i = 0; i < all.length; i++) { const d = localDay(all[i][0], all[i][3]); if (d >= opts.from && d <= opts.to) { if (a < 0) a = i; z = i; } }
  if (z - a < 1) return null;
  const rows = all.slice(a, z + 1), step = track.step.slice(a, z + 1), mode = track.mode.slice(a, z + 1), N = rows.length;
  step[0] = 0;
  const t0 = rows[0][0], t1 = rows[N - 1][0], typed = i => rows[i].trip !== undefined;

  // Home: the place with the most hours. Without any visits, fall back to where the time was spent.
  let stays = track.visits;
  let ranked = rankPlaces(stays, t0, t1);
  if (!ranked.length) {
    stays = [];
    for (let i = 1; i < N; i++) if (!typed(i) && !typed(i - 1) && distanceKm(rows[i - 1][1], rows[i - 1][2], rows[i][1], rows[i][2]) < 10)
      stays.push({ at: [rows[i - 1][1], rows[i - 1][2]], s: rows[i - 1][0], e: Math.min(rows[i][0], rows[i - 1][0] + 12 * HOUR), home: false });
    ranked = rankPlaces(stays, t0, t1);
  }
  // Typed trips: which part of each falls in these dates. With nothing recorded, home is the town most trips start from.
  const part = new Map(); rows.forEach((r, k) => { if (r.trip !== undefined) { const q = part.get(r.trip); if (q) q.j = k; else part.set(r.trip, { i: k, j: k }); } });
  const own = track.typed.map(t => ({ ...t, ...part.get(t.id) })).filter(t => t.j > t.i);
  const starts = new Map(); for (const t of own) { const k = [t.from.lat, t.from.lng].join(); starts.set(k, (starts.get(k) || 0) + 1); }
  const base = [...starts].sort((p, q) => q[1] - p[1])[0]?.[0].split(',').map(Number);
  const home = ranked[0]?.at || base || [rows[0][1], rows[0][2]];
  // The town a typed trip starts from is drawn at home itself, so it adds no second spot beside the hidden one.
  const spot = rows.map(r => r.base && distanceKm(home[0], home[1], r[1], r[2]) <= RULES.tripKm ? home : [r[1], r[2]]);
  const fromHome = i => distanceKm(home[0], home[1], spot[i][0], spot[i][1]);

  const zones = [];
  if (opts.hide) {
    const spots = [home, ...rankPlaces(stays).filter((p, k) => k === 0 || p.home).map(p => p.at)];
    // A circle is remembered, so other settings do not give a second hint about the same place. Each radius gets its
    // own random shift: the same shift at two sizes would point straight at the door.
    const known = track.circles ??= [];
    for (const s of spots) {
      // One circle may serve two homes only when both are well inside it.
      let z = known.find(q => q.km === opts.hideKm && (distanceKm(...q.real, ...s) <= RULES.placeKm || distanceKm(...q.at, ...s) <= opts.hideKm * 0.6));
      if (!z) known.push(z = { ...hideZone(s, opts.hideKm, random), real: s });
      if (!zones.includes(z)) zones.push(z);
    }
  }
  const grid = opts.round ? opts.round / 111.2 : 0;
  const snap = (lat, lng) => {
    if (!grid) return [lat, lng];
    const la = Math.round(lat / grid) * grid, gx = grid / Math.max(0.05, Math.cos(la * Math.PI / 180));
    return [Math.max(-90, Math.min(90, la)), wrapLng(Math.round(lng / gx) * gx)];
  };
  const mask = (lat, lng) => snap(...(zones.find(q => distanceKm(q.at[0], q.at[1], lat, lng) <= q.km)?.at || [lat, lng]));

  const cum = new Float64Array(N), byMode = [0, 0, 0, 0];
  for (let i = 1; i < N; i++) { cum[i] = cum[i - 1] + step[i]; byMode[mode[i]] += step[i]; }

  // Trips: unbroken time beyond tripKm from home.
  const runs = [];
  for (let i = 0; i < N; i++) {
    if (typed(i) || fromHome(i) <= RULES.tripKm) continue;
    let j = i; while (j + 1 < N && !typed(j + 1) && fromHome(j + 1) > RULES.tripKm) j++;
    const last = runs[runs.length - 1];
    if (last && rows[i][0] - rows[last.j][0] < RULES.mergeHours * HOUR) last.j = j; else runs.push({ i, j });
    i = j;
  }
  const awayDays = new Set(), trips = [];
  for (const r of runs) {
    if (rows[r.j][0] - rows[r.i][0] < RULES.tripMinHours * HOUR) continue;
    // Include the journey out and back, up to the last and first moment at home.
    let s = r.i, e = r.j;
    while (s > 0 && !typed(s - 1) && (s === r.i || fromHome(s) >= 1) && rows[r.i][0] - rows[s - 1][0] < 12 * HOUR) s--;
    while (e < N - 1 && !typed(e + 1) && (e === r.j || fromHome(e) >= 1) && rows[e + 1][0] - rows[r.j][0] < 12 * HOUR) e++;
    if (s === r.i && s > 0 && !typed(s - 1)) s--;
    const prev = trips[trips.length - 1]; if (prev && s < prev.e) s = prev.e;
    const d0 = localDay(rows[s][0], rows[s][3]), d1 = localDay(rows[e][0], rows[e][3]);
    for (let d = d0; d <= d1; d++) awayDays.add(d);
    const stops = [];
    for (const p of rankPlaces(stays, rows[r.i][0], rows[r.j][0])) {
      if (distanceKm(home[0], home[1], p.at[0], p.at[1]) <= RULES.tripKm) continue;
      const near = stops.find(q => distanceKm(q.at[0], q.at[1], p.at[0], p.at[1]) < 40);
      if (near) near.ms += p.ms; else if (stops.length < 40) stops.push({ at: p.at, ms: p.ms });
    }
    stops.sort((x, y) => y.ms - x.ms);
    let top = stops.filter((p, k) => k === 0 || p.ms >= 6 * HOUR).slice(0, 4);
    if (!top.length) { let m = r.i; for (let k = r.i; k <= r.j; k++) if (fromHome(k) > fromHome(m)) m = k; top = [{ at: [rows[m][1], rows[m][2]] }]; }
    const firstSeen = p => { for (let k = r.i; k <= r.j; k++) if (distanceKm(p.at[0], p.at[1], rows[k][1], rows[k][2]) < 5) return k; return r.j; };
    const places = top.map(p => ({ k: firstSeen(p), at: mask(...p.at), ...nameOf(p.at, atlas) })).sort((x, y) => x.k - y.k);
    const share = [0, 0, 0, 0]; for (let k = s + 1; k <= e; k++) share[mode[k]] += step[k];
    trips.push({ s, e, d0, d1, km: cum[e] - cum[s], mode: share.indexOf(Math.max(...share)), places, open: r.j === N - 1 });
  }
  const hidden = p => zones.some(q => distanceKm(q.at[0], q.at[1], p.lat, p.lng) <= q.km), typedPlaces = [];
  for (const t of own) {
    const d0 = Math.max(t.d0, opts.from), d1 = Math.min(t.d1, opts.to); for (let d = d0; d <= d1; d++) awayDays.add(d);
    // A place inside the hidden area keeps its dot on the hidden spot and loses its name.
    const seen = new Map(); for (let k = t.j; k >= t.i; k--) if (rows[k].stop !== undefined) seen.set(rows[k].stop, k);
    const places = [...seen].sort((x, y) => x[0] - y[0]).map(([n, k]) => ({ p: t.stops[n], k }))
      .map(({ p, k }) => { const n = nameOf([p.lat, p.lng], atlas); typedPlaces.push(n); return { k, at: mask(p.lat, p.lng), ...(hidden(p) ? { city: '', state: '', country: '' } : { ...n, city: p.name }) }; });
    const share = [0, 0, 0, 0]; for (let k = t.i + 1; k <= t.j; k++) share[mode[k]] += step[k];
    trips.push({ s: t.i, e: t.j, d0, d1, km: cum[t.j] - cum[t.i], mode: share.indexOf(Math.max(...share)), places, open: t.j === N - 1 && !rows[t.j].base, id: t.id });
  }
  trips.sort((x, y) => x.s - y.s);

  // Countries and states count only where time was spent, not what was flown over.
  const countries = new Set(), states = new Set();
  if (atlas) for (const p of rankPlaces(stays, t0, t1)) {
    if (p.ms < HOUR / 2) continue;
    const c = shapeAt(atlas.world, p.at[0], p.at[1]); if (c) countries.add(c === USA ? 'United States' : c);
    const s = c === USA && shapeAt(atlas.states, p.at[0], p.at[1]); if (s && s !== 'District of Columbia') states.add(s);
  }
  for (const p of typedPlaces) { if (p.country) countries.add(p.country); if (p.state && p.state !== 'District of Columbia') states.add(p.state); }
  // Measured between masked spots, so this figure cannot be used to work back to the true home.
  let far = 0; for (let i = 1; i < N; i++) if (fromHome(i) > fromHome(far)) far = i;
  const h = mask(...home), farSpot = mask(...spot[far]);

  // Playback time: trips get time for their distance, ordinary days pass quickly.
  const weight = new Float64Array(N);
  for (let i = 1; i < N; i++) weight[i] = (rows[i][0] - rows[i - 1][0]) / DAY * 0.03;
  for (const tr of trips) {
    const secs = Math.min(6, 1.8 + 0.8 * Math.log(1 + tr.km / 300)), ms = rows[tr.e][0] - rows[tr.s][0] || 1;
    for (let k = tr.s + 1; k <= tr.e; k++) weight[k] = secs * (0.75 * (tr.km ? step[k] / tr.km : 0) + 0.25 * (rows[k][0] - rows[k - 1][0]) / ms);
  }

  // The path to draw: masked, thinned, with long hops bent along the great circle.
  const minKm = N > 60000 ? 1.5 : N > 15000 ? 0.6 : 0.15;
  const keep = new Uint8Array(N); keep[0] = keep[N - 1] = 1; for (let i = 0; i < N; i++) if (typed(i)) keep[i] = 1;
  for (const tr of trips) { keep[tr.s] = keep[tr.e] = 1; for (const p of tr.places) keep[p.k] = 1; }
  const X = [], Y = [], T = [], O = [], D = [], M = [], W = [], G = [], map = new Int32Array(N);
  let px = 0, last = null, c = 0, gap = false, prevT = 0, prevD = 0, prevW = 0;
  const put = (la, lo, t, off, d, m, w, g) => {
    px = last ? px + lngStep(last[1], lo) / 360 : mercX(lo); last = [la, lo];
    X.push(px); Y.push(mercY(la)); T.push(t); O.push(off); D.push(d); M.push(m); W.push(w); G.push(g ? 1 : 0);
  };
  for (let i = 0; i < N; i++) {
    c += weight[i]; gap ||= i > 0 && !!rows[i].gap;
    const p = mask(...spot[i]);
    if (last && !gap) {
      const from = last, km = distanceKm(from[0], from[1], p[0], p[1]);
      if (!keep[i] && km < minKm && rows[i][0] - prevT < DAY / 2) { map[i] = X.length - 1; continue; }
      if (km > 200) for (const [la, lo, f] of greatCircle(from[0], from[1], p[0], p[1], Math.min(96, Math.ceil(km / 90))))
        put(la, lo, prevT + (rows[i][0] - prevT) * f, rows[i][3], prevD + (cum[i] - prevD) * f, mode[i], prevW + (c - prevW) * f, false);
    }
    put(p[0], p[1], rows[i][0], rows[i][3], cum[i], mode[i], c, gap); gap = false;
    map[i] = X.length - 1; prevT = rows[i][0]; prevD = cum[i]; prevW = c;
  }
  const total = c || 1; for (let i = 0; i < W.length; i++) W[i] /= total;

  // Someone who never left the hidden area must not have its town named.
  const inside = zones.some(q => distanceKm(q.at[0], q.at[1], ...spot[far]) <= q.km), farName = nameOf(spot[far], inside ? null : atlas);
  if (!inside && rows[far].stop !== undefined) farName.city = own.find(t => t.id === rows[far].trip).stops[rows[far].stop].name;
  return {
    x: Float64Array.from(X), y: Float64Array.from(Y), t: Float64Array.from(T), off: Float64Array.from(O), km: Float64Array.from(D),
    mode: Uint8Array.from(M), w: Float64Array.from(W), gap: Uint8Array.from(G),
    trips: trips.map(tr => ({ s: map[tr.s], e: map[tr.e], d0: tr.d0, d1: tr.d1, km: tr.km, mode: tr.mode, open: tr.open, id: tr.id,
      places: tr.places.map(p => ({ k: map[p.k], x: mercX(p.at[1]), y: mercY(p.at[0]), city: p.city, state: p.state, country: p.country })) })),
    home: { x: mercX(h[1]), y: mercY(h[0]) },
    zones: zones.filter(q => rows.some(r => distanceKm(q.at[0], q.at[1], r[1], r[2]) <= q.km))
      .map(q => { const p = snap(...q.at); return { x: mercX(p[1]), y: mercY(p[0]), km: q.km, lat: p[0] }; }),
    seconds: Math.max(15, Math.min(90, total)),
    stats: { km: cum[N - 1], byMode, trips: trips.length, awayDays: awayDays.size, countries: [...countries].sort(), states: [...states].sort(),
      farKm: distanceKm(h[0], h[1], farSpot[0], farSpot[1]), farName: farName.city || farName.state || farName.country, d0: localDay(rows[0][0], rows[0][3]), d1: localDay(rows[N - 1][0], rows[N - 1][3]), points: N,
      source: !own.length ? 'file' : rows.every((r, i) => typed(i)) ? 'typed' : 'both' },
  };
}
