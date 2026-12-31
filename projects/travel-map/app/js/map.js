// Draws the map, the route and the camera on any canvas: the page, the picture and the video.
import { decodeSteps, mercX, mercY, unmercY, wrapLng } from './geo.js';

const UNIT = 1000;                 // one world is 1000 units wide, which keeps canvas numbers comfortable
const OUTRO = 2.5, EASE = 0.8;     // seconds
const smooth = f => { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };

/** Reads the colours from tokens.css, so nothing here needs changing when the style does. */
export function readTheme(scheme) {
  const probe = document.createElement('span'); probe.hidden = true; document.body.append(probe);
  if (scheme) probe.style.colorScheme = scheme;
  const get = n => { probe.style.color = `var(${n})`; return getComputedStyle(probe).color; };
  const names = { sea: '--map-sea', land: '--map-land', border: '--map-border', state: '--map-state', label: '--map-label', soft: '--map-soft', route: '--route', past: '--route-past', marker: '--marker',
    canvas: '--canvas', ink: '--ink', inkSoft: '--ink-soft', hairline: '--hairline', blue: '--blue-text' };
  const t = Object.fromEntries(Object.entries(names).map(([k, n]) => [k, get(n)]));
  t.font = getComputedStyle(document.documentElement).getPropertyValue('--font').trim();
  probe.remove(); return t;
}

function trace(path, pts, close) {
  pts.forEach(([lng, lat], i) => { const x = mercX(lng) * UNIT, y = mercY(lat) * UNIT; if (i) path.lineTo(x, y); else path.moveTo(x, y); });
  if (close) path.closePath();
}
function boxOf(pts) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lng, lat] of pts) { const x = mercX(lng), y = mercY(lat); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return b;
}
function* layerSteps(topology) {
  const m = yield* decodeSteps(topology), land = [], borders = [];
  for (const s of m.shapes) for (const p of s.polys) { const path = new Path2D(); p.rings.forEach(r => trace(path, r, true)); land.push({ path, box: boxOf(p.rings.flat()) }); yield; }
  for (const l of m.borders) { const path = new Path2D(); trace(path, l); borders.push({ path, box: boxOf(l) }); yield; }
  return { land, borders };
}
/** Runs steps a few milliseconds at a time, so slow phones never freeze. Not setTimeout: hidden tabs hold that back. */
export async function inSlices(steps, ms = 5) {
  for (let from = performance.now(); ;) {
    const r = steps.next(); if (r.done) return r.value;
    if (performance.now() - from < ms) continue;
    await new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
    from = performance.now();
  }
}
const layer = topology => inSlices(layerSteps(topology));
/** The small map comes first; the detailed one follows when a file is opened. */
export async function loadMap(detailed) {
  const get = async f => { const r = await fetch('data/' + f); if (!r.ok) throw new Error('map'); return r.json(); };
  if (!detailed) return { low: await layer(await get('world-low.json')) };
  const [high, states] = await Promise.all(['world.json', 'states.json'].map(get));
  return { high: await layer(high), states: (await layer(states)).borders };
}

/** Prepares a built year for drawing. */
export function makeScene(year) {
  const { x, y, trips } = year, n = x.length, chunks = [];
  const tripOf = new Int16Array(n).fill(-1); trips.forEach((t, k) => tripOf.fill(k, t.s + 1, t.e + 1));
  for (let i = 1; i < n;) {
    const air = year.mode[i] === 0, trip = tripOf[i]; let j = i;
    if (year.gap[i]) { i++; continue; }
    const path = new Path2D(); path.moveTo(x[i - 1] * UNIT, y[i - 1] * UNIT);
    while (j < n && j - i < 400 && (year.mode[j] === 0) === air && tripOf[j] === trip && !year.gap[j]) { path.lineTo(x[j] * UNIT, y[j] * UNIT); j++; }
    chunks.push({ path, from: i, to: j - 1, air, trip }); i = j;
  }
  const box = (a, b) => { const r = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = a; i <= b; i++) { r[0] = Math.min(r[0], x[i]); r[1] = Math.min(r[1], y[i]); r[2] = Math.max(r[2], x[i]); r[3] = Math.max(r[3], y[i]); } return r; };
  // Camera scenes: each trip gets its own framing, the time between trips a view around home.
  const S = year.seconds, scenes = [], homeBox = i => { const hx = year.home.x + Math.round(x[i] - year.home.x); return [hx, year.home.y, hx, year.home.y]; };
  let at = 0;
  const add = (to, b, span) => { if (to > at + 1e-6) { scenes.push({ from: at, to, box: b, span }); at = to; } };
  trips.forEach(t => { add(year.w[t.s] * S, homeBox(t.s), 900); add(year.w[t.e] * S, box(t.s, t.e), 420); });
  add(S, homeBox(n - 1), 900); scenes.push({ from: S, to: S + OUTRO, box: box(0, n - 1), span: 420 });
  return { year, chunks, tripOf, scenes, length: S + OUTRO };
}

/** Where the traveller is at a playback time in seconds. */
export function stateAt(scene, sec) {
  const { year } = scene, { w } = year, n = w.length, p = Math.min(1, Math.max(0, sec / year.seconds));
  let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (w[m] < p) lo = m + 1; else hi = m; }
  const i = Math.max(1, lo), f = w[i] > w[i - 1] ? Math.max(0, Math.min(1, (p - w[i - 1]) / (w[i] - w[i - 1]))) : 1, mix = a => a[i - 1] + (a[i] - a[i - 1]) * f;
  const done = p >= 1;
  return { i, f, done, x: mix(year.x), y: mix(year.y), km: done ? year.stats.km : mix(year.km), local: mix(year.t) + year.off[i] * 60000, trip: done ? -1 : scene.tripOf[i],
    air: !done && year.mode[i] === 0 && year.x[i] !== year.x[i - 1], angle: Math.atan2(year.y[i] - year.y[i - 1], year.x[i] - year.x[i - 1]) };
}

function fit(s, w, h, pad) {
  const [a, b, c, d] = s.box, aw = Math.max(40, w - pad.l - pad.r), ah = Math.max(40, h - pad.t - pad.b), cy = (b + d) / 2;
  const perKm = 1 / (40075 * Math.cos(unmercY(cy) * Math.PI / 180)), min = s.span * perKm;
  const scale = Math.max(Math.min(aw / Math.max(c - a, min * Math.min(1, aw / ah)), ah / Math.max(d - b, min * Math.min(1, ah / aw))), 60);
  return { x: (a + c) / 2 - (pad.l - pad.r) / 2 / scale, y: cy - (pad.t - pad.b) / 2 / scale, scale };
}
export function cameraAt(scene, sec, w, h, pad, { whole = false, cuts = false } = {}) {
  const list = scene.scenes, last = list[list.length - 1];
  if (whole) return fit(last, w, h, pad);
  let k = list.findIndex(s => sec < s.to); if (k < 0) k = list.length - 1;
  const s = list[k], here = fit(s, w, h, pad); if (cuts) return here;
  const blend = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, scale: Math.exp(Math.log(a.scale) + (Math.log(b.scale) - Math.log(a.scale)) * f) });
  if (s === last) return k ? blend(fit(list[k - 1], w, h, pad), here, smooth((sec - s.from) / (OUTRO * 0.8))) : here;
  // Ease across the join between two scenes; both halves meet in the middle.
  const half = j => Math.min(EASE, (list[j].to - list[j].from) / 2, (list[j - 1].to - list[j - 1].from) / 2);
  if (k > 0 && sec - s.from < half(k)) return blend(fit(list[k - 1], w, h, pad), here, smooth(0.5 + (sec - s.from) / half(k) / 2));
  if (k + 1 < list.length - 1 && s.to - sec < half(k + 1)) return blend(here, fit(list[k + 1], w, h, pad), smooth(0.5 - (s.to - sec) / half(k + 1) / 2));
  return here;
}
export const IDLE_CAMERA = (w, h) => ({ x: 0.53, y: 0.4, scale: Math.max(w * 1.02, h * 1.25) });

function drawBase(ctx, map, cam, w, h, theme, px) {
  ctx.fillStyle = theme.sea; ctx.fillRect(0, 0, w, h);
  if (!map) return;
  const x0 = cam.x - w / 2 / cam.scale, x1 = cam.x + w / 2 / cam.scale, y0 = cam.y - h / 2 / cam.scale, y1 = cam.y + h / 2 / cam.scale;
  const set = cam.scale / px > 2600 && map.high || map.low, u = cam.scale / UNIT;
  for (let k = Math.floor(x0) - 1; k <= Math.floor(x1) + 1; k++) {
    const seen = o => o.box[2] + k >= x0 && o.box[0] + k <= x1 && o.box[3] >= y0 && o.box[1] <= y1;
    ctx.save(); ctx.translate(w / 2 + (k - cam.x) * cam.scale, h / 2 - cam.y * cam.scale); ctx.scale(u, u);
    ctx.fillStyle = ctx.strokeStyle = theme.land; ctx.lineWidth = 0.6 * px / u; ctx.lineJoin = 'round';
    for (const o of set.land) if (seen(o)) { ctx.fill(o.path, 'evenodd'); ctx.stroke(o.path); }
    if (map.states && cam.scale / px > 2200) { ctx.strokeStyle = theme.state; ctx.lineWidth = 0.8 * px / u; for (const o of map.states) if (seen(o)) ctx.stroke(o.path); }
    ctx.strokeStyle = theme.border; ctx.lineWidth = 0.8 * px / u; for (const o of set.borders) if (seen(o)) ctx.stroke(o.path);
    ctx.restore();
  }
  // The map projection ends before the south pole; carry the ice on to the edge.
  if (y1 > mercY(-84)) { ctx.fillStyle = theme.land; const y = h / 2 + (mercY(-84) - cam.y) * cam.scale - px; ctx.fillRect(0, y, w, h - y); }
}
const cache = new WeakMap();

/** Draws one full frame. px is how many canvas pixels make one normal screen pixel. */
export function drawMap(ctx, map, scene, sec, w, h, { theme, px = 1, pad, whole, cuts, camera, avoid = [] }) {
  const cam = camera || cameraAt(scene, sec, w, h, pad, { whole, cuts });
  // The land is kept as a picture while the camera stands still, which saves most of the work.
  const key = [cam.x, cam.y, cam.scale, w, h, !!map, !!map?.high, theme.land].join(); let c = cache.get(ctx);
  if (!c) cache.set(ctx, c = { key: '', last: '', canvas: document.createElement('canvas') });
  if (c.key === key) ctx.drawImage(c.canvas, 0, 0);
  else {
    drawBase(ctx, map, cam, w, h, theme, px);
    if (c.last === key) { c.canvas.width = w; c.canvas.height = h; c.canvas.getContext('2d').drawImage(ctx.canvas, 0, 0); c.key = key; }
  }
  c.last = key;
  if (!scene) return cam;

  const { year } = scene, s = stateAt(scene, sec), u = cam.scale / UNIT;
  const toX = x => w / 2 + (x - cam.x) * cam.scale, toY = y => h / 2 + (y - cam.y) * cam.scale;
  const left = cam.x - w / 2 / cam.scale, right = cam.x + w / 2 / cam.scale, near = x => x + Math.round(cam.x - x);

  for (const z of year.zones) {
    const x = toX(near(z.x)), y = toY(z.y), r = Math.max(4 * px, z.km / 40075 / Math.cos(z.lat * Math.PI / 180) * cam.scale);
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = theme.border; ctx.fill();
  }
  let minX = Infinity, maxX = -Infinity; for (const b of scene.scenes) { minX = Math.min(minX, b.box[0]); maxX = Math.max(maxX, b.box[2]); }
  ctx.lineCap = ctx.lineJoin = 'round';
  const width = air => (air ? 1.4 : 2.6) * px;
  for (let k = Math.ceil(left - maxX); k <= Math.floor(right - minX); k++) {
    ctx.save(); ctx.translate(w / 2 + (k - cam.x) * cam.scale, h / 2 - cam.y * cam.scale); ctx.scale(u, u);
    const strokeAll = current => {
      ctx.strokeStyle = current ? theme.route : theme.past;
      for (const c2 of scene.chunks) {
        if (c2.from > s.i || (s.done || (c2.trip >= 0 && c2.trip === s.trip)) !== current) continue;
        ctx.lineWidth = width(c2.air) / u;
        if (c2.to < s.i || s.done) { ctx.stroke(c2.path); continue; }
        ctx.beginPath(); ctx.moveTo(year.x[c2.from - 1] * UNIT, year.y[c2.from - 1] * UNIT);
        for (let i = c2.from; i < s.i; i++) ctx.lineTo(year.x[i] * UNIT, year.y[i] * UNIT);
        ctx.lineTo(s.x * UNIT, s.y * UNIT); ctx.stroke();
      }
    };
    strokeAll(false); strokeAll(true); ctx.restore();
  }
  drawLabels(ctx, scene, s, { toX, toY, near, theme, px, w, h, avoid });
  if (!s.done) drawTraveller(ctx, toX(s.x), toY(s.y), s, theme, px);
  return cam;
}

function drawLabels(ctx, scene, s, { toX, toY, near, theme, px, w, h, avoid }) {
  const { year } = scene, taken = avoid.map(b => b.slice()), size = 13 * px, seen = new Set(), list = [];
  year.trips.forEach((t, k) => t.places.forEach(p => { if (p.k <= s.i || s.done) list.push({ ...p, now: k === s.trip, text: placeName(p) }); }));
  if (year.zones.length) list.push({ x: year.zones[0].x, y: year.zones[0].y, text: 'Home area', soft: true, now: s.trip < 0 && !s.done });
  list.sort((a, b) => b.now - a.now);
  ctx.font = `600 ${size}px ${theme.font}`; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const shown = list.map(p => ({ p, x: toX(near(p.x)), y: toY(p.y) })).filter(({ x, y }) => x > 0 && x < w && y > 0 && y < h);
  const r = 5 * px, dots = shown.map(({ x, y }) => [x - r, y - r, x + r, y + r]);
  for (const { p, x, y } of shown) {
    if (!p.soft) { ctx.beginPath(); ctx.arc(x, y, 3 * px, 0, 7); ctx.fillStyle = theme.sea; ctx.fill(); ctx.lineWidth = 1.6 * px; ctx.strokeStyle = p.now || s.done ? theme.label : theme.soft; ctx.stroke(); }
  }
  taken.push(...dots);
  for (const { p, x, y } of shown) {
    if (!p.text || seen.has(p.text)) continue;
    const tw = ctx.measureText(p.text).width;
    // The plane or dot is drawn on top, so a label slides aside while it is close.
    const g = (9 + (s.done ? 0 : 10 * Math.max(0, 1 - Math.hypot(x - toX(s.x), y - toY(s.y)) / (24 * px)))) * px;
    const spots = [[x + g, y], [x - g - tw, y], [x - tw / 2, y - 1.5 * g], [x - tw / 2, y + 1.5 * g]];
    const spot = spots.find(([a, b]) => a > 6 * px && a + tw < w - 6 * px && b > size && b < h - size && !taken.some(r => a < r[2] && a + tw > r[0] && b - size * 0.7 < r[3] && b + size * 0.7 > r[1]));
    if (!spot) continue;
    seen.add(p.text); taken.push([spot[0] - 4 * px, spot[1] - size * 0.7, spot[0] + tw + 4 * px, spot[1] + size * 0.7]);
    ctx.lineWidth = 3.5 * px; ctx.strokeStyle = theme.sea; ctx.strokeText(p.text, spot[0], spot[1]);
    ctx.fillStyle = p.soft || !(p.now || s.done) ? theme.soft : theme.label; ctx.fillText(p.text, spot[0], spot[1]);
  }
}
export const placeName = p => p.city || p.state || p.country || '';

function drawTraveller(ctx, x, y, s, theme, px) {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = theme.marker; ctx.strokeStyle = theme.sea; ctx.lineWidth = 2.5 * px; ctx.lineJoin = 'round';
  ctx.beginPath();
  if (s.air) {
    // A small plane seen from above, nose to the right.
    ctx.rotate(s.angle); const k = px * 1.15; ctx.scale(k, k); ctx.lineWidth /= k;
    [[13, 0], [10, -1.8], [3.5, -1.9], [-3, -11], [-5.6, -11], [-2.4, -1.9], [-8, -1.7], [-10.4, -4.8], [-12.2, -4.8], [-11, 0], [-12.2, 4.8], [-10.4, 4.8], [-8, 1.7], [-2.4, 1.9], [-5.6, 11], [-3, 11], [3.5, 1.9], [10, 1.8]]
      .forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); ctx.closePath();
  } else ctx.arc(0, 0, 6 * px, 0, 7);
  ctx.stroke(); ctx.fill(); ctx.restore();
}
