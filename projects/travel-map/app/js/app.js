import { drawMap, IDLE_CAMERA, loadMap, makeScene, readTheme, stateAt } from './map.js';
import { KM_PER_MILE } from './geo.js';
import { MODES } from './build.js';
import { count, dayDate, dist, distNumber, listOf, longDate, plural, roundEarth, span, tripTitle, tripWhere, unitWord, yearLabel } from './format.js';
import { download, makePicture, makeVideo, videoType } from './save.js';
import { makeSample } from './sample.js';
import { makeAsk } from './ask.js';
import { ownTrips } from './own.js';
import { dayNo } from './trips.js';

const $ = id => document.getElementById(id), DAY = 864e5, SHOW = 12;
const calm = matchMedia('(prefers-reduced-motion: reduce)'), dark = matchMedia('(prefers-color-scheme: dark)'), phone = matchMedia('(max-width: 820px)');
const canvas = $('map'), ctx = canvas.getContext('2d', { alpha: false });
let map = null, theme = readTheme(), scene = null, sec = 0, playing = false, speed = 1, whole = false, unit = 'mi';
let sample = false, busy = false, waiting = null, frameAsked = false, last = 0, holdTill = 0, shownTrip = -2, allTrips = false, stopVideo = null;

const ask = makeAsk(() => new Worker('js/worker.js', { type: 'module' }));

// ---------- opening a file ----------
const show = (el, text) => { el.textContent = text || ''; el.hidden = !text; };
async function open(files, isSample) {
  if (busy || !files.length) return;
  if (stopVideo) stopVideo.abort();
  busy = true; pause(); show($('problem')); show($('notice'));
  $('sample').disabled = true;
  $('drop').hidden = false; $('drop-title').textContent = isSample ? 'Making up a year.' : 'Reading your file.'; $('drop-note').textContent = 'One moment.';
  $('progress').hidden = false; $('progress').value = 0; setStage(false);
  try {
    const detail = map?.high ? null : loadMap(true);
    detail?.catch(() => {});
    const r = await ask({ type: 'load', files, trips: isSample ? [] : own.list() }, p => { $('progress').value = p; });
    if (detail) await detail.then(m => { map = { ...map, ...m }; }, () => {});
    sample = isSample; allTrips = false; own.mark(r.replaced);
    const notes = [...r.problems];
    if (r.junk + r.dropped) notes.push(`${plural(r.junk + r.dropped, 'unusable entry', 'unusable entries')} skipped.`);
    if (!r.named) notes.push('Place names could not be loaded. Reload the page to try again.');
    setDates(r); await rebuild(true); show($('notice'), notes.join(' '));
    $('stage').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    if (calm.matches) seek(scene.length); else { seek(0); play(); }
  } catch (err) {
    show($('problem'), err.message); idle();
    if (scene) setStage(true);
  } finally { busy = false; $('progress').hidden = true; $('sample').disabled = false; ask2draw(); if (waiting) { const w = waiting; waiting = null; showOwn(w.trip); } }
}
const idle = () => { $('drop-title').textContent = words0.drop; $('drop-note').textContent = words0.note; };
/** Sets the two dates to the year worth showing, or to everything there is. */
function setDates(r, keep) {
  const from = r.year ? Date.UTC(r.year, 0, 1) / DAY : r.range[0], to = r.year ? Date.UTC(r.year, 11, 31) / DAY : r.range[1];
  for (const id of ['from', 'to']) { $(id).min = iso(Math.min(r.range[0], from)); $(id).max = iso(Math.max(r.range[1], to)); }
  if (!keep) { $('from').value = iso(from); $('to').value = iso(to); }
}

// ---------- trips typed by hand ----------
const own = ownTrips({ changed: trip => showOwn(trip), show: trip => showOwn(trip, true), calm: () => calm.matches });
const words0 = { title: $('title').textContent, lede: $('lede').textContent, drop: $('drop-title').textContent, note: $('drop-note').textContent, doc: document.title };
/** Redraws the map after a change. With a trip, the dates move to its year when it would not be seen. */
async function showOwn(trip, look) {
  if (busy) { waiting = { trip }; return; }
  if (stopVideo) stopVideo.abort();
  busy = true; pause();
  try {
    const detail = map?.high ? null : loadMap(true).then(m => { map = { ...map, ...m }; ask2draw(); }, () => {});
    // The made-up year never mixes with real trips.
    const forget = sample && (!trip || own.list().some(t => t.id === trip.id)); if (sample && !own.list().length && !trip) return;
    const start = trip ? dayNo(trip.start) : null, from = dayOf('from'), to = dayOf('to'), year = trip ? +trip.start.slice(0, 4) : null;
    const r = await ask({ type: 'trips', trips: own.list(), forget, want: year }); if (forget) { sample = false; show($('notice')); } own.mark(r.replaced);
    if (r.empty) { scene = null; shownTrip = -2; idle(); show($('problem')); $('title').textContent = words0.title; $('lede').textContent = words0.lede; document.title = words0.doc; buttons(); setStage(false); ask2draw(); return; }
    const keep = !!scene && !forget && from !== null && to !== null && from <= to && (start === null || (start >= from && start <= to));
    setDates(r, keep); if (!(await rebuild(!keep, true))) { setDates(r); await rebuild(true); }
    if (trip) seekTo(scene.year.trips.find(t => t.id === trip.id), look); else if (!keep) seek(scene.length);
    await detail;
  } catch (e) { show($('problem'), e.message); }
  finally { busy = false; if (waiting) { const w = waiting; waiting = null; showOwn(w.trip); } }
}
/** Moves the map to one trip: plays it, or shows it whole when motion is off or nobody asked to watch. */
function seekTo(t, look) {
  if (!t) return; const y = scene.year;
  if (look) $('stage').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  if (look && !calm.matches) { seek(y.w[t.s] * y.seconds + 0.01); play(); } else seek(y.w[t.e] * y.seconds - 0.01);
}

const iso = d => new Date(d * DAY).toISOString().slice(0, 10), dayOf = id => { const v = $(id).valueAsNumber; return Number.isFinite(v) ? v / DAY : null; };
function setStage(on) { for (const id of ['readout', 'now', 'bar', 'legend', 'results', 'year']) $(id).hidden = !on; $('drop').hidden = on; $('sample-tag').hidden = !on || !sample; }

let building = 0;
async function rebuild(fresh, quiet) {
  const from = dayOf('from'), to = dayOf('to'), mine = ++building;
  if (from === null || to === null) return;
  if (from > to) { show($('problem'), 'The "From" date is after the "To" date. Swap them to see the map.'); return; }
  const r = await ask({ type: 'build', opts: { from, to, hide: $('hide').checked, hideKm: radiusKm(), round: +$('round').value } });
  if (mine !== building) return true;
  if (!r.year) { const m = 'Nothing was recorded between those dates. Choose a wider range.'; if (quiet) return false; if (fresh) throw new Error(m); show($('problem'), m); return false; }
  show($('problem'));
  const at = scene && !fresh ? sec / scene.length : 1;
  scene = makeScene(r.year); sec = Math.min(scene.length, at * scene.length); shownTrip = -2;
  fill(); setStage(true); ask2draw(); return true;
}
let timer = 0; const later = () => { clearTimeout(timer); timer = setTimeout(() => rebuild().catch(e => show($('problem'), e.message)), 250); };

// ---------- words around the map ----------
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + name); s.append(u); return s;
}
function buttons() {
  $('sample').hidden = sample && !!scene;
}
const BY = { air: 'mostly by air', road: 'mostly by road', rail: 'mostly by rail or boat', foot: 'mostly on foot or by bike' };
function fill() {
  const { stats: s, trips } = scene.year, y = yearLabel(s);
  $('title').textContent = sample ? `A made-up ${y || 'year'}.` : y ? `Your ${y}.` : 'Your travels.';
  document.title = sample ? 'Made-up sample, on a map' : y ? `Your ${y}, on a map` : 'Your travels, on a map';
  $('lede').textContent = [plural(s.trips, 'trip'), plural(s.awayDays, 'day') + ' away', s.countries.length ? plural(s.countries.length, 'country', 'countries') : ''].filter(Boolean).join(', ') + '.';
  buttons();
  $('radius-row').hidden = !$('hide').checked; $('radius-out').textContent = `${$('radius').value} ${unit}`;
  $('legend').textContent = 'Thin line: flight. Thick line: road, rail, boat or foot.' + (scene.year.zones.length ? ' The grey spot is the hidden home area.' : '');
  canvas.setAttribute('aria-label', `Map of ${plural(s.trips, 'trip')} covering about ${dist(s.km, unit)}. The trips are listed below.`);

  $('trips').replaceChildren(...trips.map((t, k) => {
    const li = make('li'), b = make('button', 'trip'), d = make('span', 'detail'), where = tripWhere(t); b.type = 'button'; li.hidden = !allTrips && k >= SHOW;
    d.append(icon(MODES[t.mode]), make('span', '', [plural(t.d1 - t.d0 + 1, 'day') + ', ' + BY[MODES[t.mode]], where].filter(Boolean).join('. ')), make('span', 'on', 'On the map'));
    b.append(make('span', 'when', span(t.d0, t.d1)), make('span', 'name', tripTitle(t)), make('span', 'far', dist(t.km, unit)), d);
    b.addEventListener('click', () => seekTo(t, true));
    li.append(b); return li;
  }));
  $('no-trips').hidden = trips.length > 0; $('trips').hidden = !trips.length; $('more').hidden = allTrips || trips.length <= SHOW; $('more').textContent = `Show all ${trips.length} trips`;

  const e = roundEarth(s.km), open = trips.some(t => t.open); $('earth').textContent = e.figure;
  $('earth-line').textContent = `${e.line} ${!trips.length ? 'A year close to home counts too.' : open ? 'And the last trip is still going.' : trips.length === 1 ? 'And then you came home.' : 'And you came home every time.'}`;
  $('year-h').textContent = sample ? 'A made-up year, end to end.' : y ? `Your ${y}, end to end.` : 'Your travels, end to end.';
  rings(e.n);
  const longest = trips.reduce((a, t) => !a || t.km > a.km ? t : a, null), m = s.byMode, row = (a, b, c, wide) => {
    const d = make('div', wide ? 'wide' : ''), dd = make('dd'); dd.append(make('strong', '', b)); if (c) dd.append(make('span', '', c)); d.append(make('dt', '', a), dd); return d; };
  $('facts').replaceChildren(...[
    row('In all', `About ${dist(s.km, unit)}`, `${dayDate(s.d0)} to ${dayDate(s.d1)}`), row('Farthest', `${dist(s.farKm, unit)} from home`, s.farName && 'Near ' + s.farName),
    m[0] > 0 && row('By air', dist(m[0], unit)), m[1] > 0 && row('By road', dist(m[1], unit)), m[2] > 0 && row('Rail or boat', dist(m[2], unit)), m[3] > 0 && row('Foot or bike', dist(m[3], unit)),
    row('Away', plural(s.awayDays, 'day'), `Over ${plural(s.trips, 'trip')}`), longest && row('Longest trip', tripTitle(longest), dist(longest.km, unit), true),
    s.countries.length && row('Countries', count(s.countries.length), listOf(s.countries), true), s.states.length && row('US states', count(s.states.length), listOf(s.states), true)].filter(Boolean));
}
/** One ring for each time around the Earth, and part of a ring for what is left. */
function rings(n) {
  const NS = 'http://www.w3.org/2000/svg', all = Math.min(12, Math.ceil(n)), out = [];
  for (let i = 0; i < all; i++) {
    const e = document.createElementNS(NS, 'ellipse'), part = Math.min(1, n - i);
    e.setAttribute('rx', 102 + (all > 6 ? 0 : i * 5)); e.setAttribute('ry', 30); e.setAttribute('transform', `rotate(${-24 + i * (180 / Math.max(all, 4))})`);
    e.setAttribute('pathLength', '100'); if (part < 1) e.setAttribute('stroke-dasharray', `${Math.max(1, part * 100)} 100`); out.push(e);
  }
  $('rings').replaceChildren(...out); $('globe-t').textContent = `A globe with ${n.toFixed(1)} blue rings, one for each time around`;
}

// ---------- drawing and playing ----------
function ask2draw() { if (!frameAsked) { frameAsked = true; requestAnimationFrame(frame); } }
function frame(now) {
  frameAsked = false;
  if (playing) {
    if (calm.matches) { if (now >= holdTill) { step(); holdTill = now + 1800 / speed; } }
    else sec = Math.min(scene.length, sec + Math.min(0.1, (now - last) / 1000) * speed);
    last = now; if (sec >= scene.length) pause(); else ask2draw();
  }
  const r = canvas.getBoundingClientRect(), px = Math.min(2, devicePixelRatio || 1), w = Math.round(r.width * px), h = Math.round(r.height * px);
  if (!w || !h) return;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const small = phone.matches, live = scene && !$('bar').hidden;
  if (!live) { drawMap(ctx, map, null, 0, w, h, { theme, px, camera: IDLE_CAMERA(w, h) }); return; }
  const pad = small ? { l: 34, r: 34, t: 150, b: 220 } : { l: 70, r: 70, t: 170, b: sample ? 160 : 120 }; for (const k in pad) pad[k] *= px;
  const avoid = small ? [[0, 0, w, 135 * px], [0, h - 205 * px, w, h]] : [[0, 0, 520 * px, 150 * px], [w - 420 * px, 0, w, 96 * px], [0, h - 96 * px, w, h]];
  if (sample && !small) avoid.push([0, h - 145 * px, 190 * px, h]);
  drawMap(ctx, map, scene, sec, w, h, { theme, px, pad, whole, cuts: calm.matches, avoid });
  words();
}
/** With reduced motion, playing moves from trip to trip instead of gliding. */
function step() {
  const y = scene.year, stops = y.trips.map(t => y.w[t.e] * y.seconds - 0.01), next = stops.find(s => s > sec + 0.02);
  sec = next ?? scene.length;
}
function words() {
  const s = stateAt(scene, sec), t = scene.year.trips[s.trip];
  $('km').textContent = distNumber(s.km, unit); $('km-note').textContent = `${unitWord(unit)} ${s.done ? 'in all, estimated' : 'so far'}`;
  const date = longDate(s.local), where = s.done ? plural(scene.year.stats.trips, 'trip') : t ? `Trip ${s.trip + 1} of ${scene.year.trips.length}` : 'Around home';
  $('date').textContent = date; $('where').textContent = where;
  $('scrub').value = Math.round(sec / scene.length * 1000); $('scrub').setAttribute('aria-valuetext', `${date}, ${dist(s.km, unit)}`);
  if (s.trip !== shownTrip) { shownTrip = s.trip; [...$('trips').children].forEach((li, k) => { const b = li.firstChild; if (k === s.trip) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); }
}
function seek(s) { sec = Math.max(0, Math.min(scene.length, s)); ask2draw(); }
function play() { if (!scene) return; if (sec >= scene.length - 0.01) sec = 0; playing = true; last = performance.now(); holdTill = 0; button(); ask2draw(); }
function pause() { playing = false; button(); }
function button() { $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); $('play-icon').setAttribute('href', playing ? '#i-pause' : '#i-play'); }

// ---------- controls ----------
$('add').addEventListener('click', () => own.openForm());
$('sample').addEventListener('click', () => open([new File([JSON.stringify(makeSample())], 'made-up-sample.json')], true));
$('play').addEventListener('click', () => playing ? pause() : play());
$('scrub').addEventListener('input', e => { pause(); seek(e.target.value / 1000 * scene.length); });
$('speed').addEventListener('click', () => { speed = { 1: 2, 2: 4, 4: 0.5, 0.5: 1 }[speed]; $('speed').textContent = (speed === 0.5 ? '½' : speed) + '×'; $('speed').setAttribute('aria-label', `Speed: ${speed} times`); });
$('view').addEventListener('click', () => { whole = !whole; $('view').setAttribute('aria-pressed', whole); ask2draw(); });
$('more').addEventListener('click', () => { allTrips = true; const at = SHOW; fill(); shownTrip = -2; ask2draw(); $('trips').children[at]?.firstChild.focus(); });
$('settings').addEventListener('submit', e => e.preventDefault());
const radiusKm = () => +$('radius').value * (unit === 'mi' ? KM_PER_MILE : 1);
$('radius').addEventListener('input', () => { $('radius-out').textContent = `${$('radius').value} ${unit}`; later(); });
for (const id of ['from', 'to', 'round']) $(id).addEventListener('change', later);
$('hide').addEventListener('change', () => { $('radius-row').hidden = !$('hide').checked; later(); });
$('unit').addEventListener('change', e => { const km = radiusKm(); unit = e.target.value; $('radius').value = Math.max(1, Math.round(unit === 'mi' ? km / KM_PER_MILE : km)); fill(); shownTrip = -2; later(); });
$('save-picture').addEventListener('click', async () => {
  $('save-picture').disabled = true;
  try { download(await makePicture(map, scene, unit, sample), fileName('png')); $('save-note').textContent = 'Picture saved to your downloads.'; }
  catch { $('save-note').textContent = 'The picture could not be made. Try again, or take a screenshot of the map.'; }
  $('save-picture').disabled = false;
});
const fileName = ext => `travels-${sample ? 'sample' : yearLabel(scene.year.stats) || 'map'}.${ext}`;
$('save-video').addEventListener('click', async () => {
  if (stopVideo) { stopVideo.abort(); return; }
  pause(); const stop = stopVideo = new AbortController(), b = $('save-video'); b.textContent = 'Stop recording';
  try {
    let shown = -1; const r = await makeVideo(map, scene, { tall: $('shape').value === 'tall', unit, sample, signal: stop.signal, onProgress: p => { const n = Math.floor(p * 20) * 5; if (n !== shown) { shown = n; $('save-note').textContent = `Recording, ${n}%. Keep this tab open.`; } } });
    if (r) { download(r.blob, fileName(r.ext)); $('save-note').textContent = 'Video saved to your downloads.'; } else $('save-note').textContent = 'Recording stopped. Nothing was saved.';
  } catch { $('save-note').textContent = 'The video could not be recorded here. Try Chrome or Safari on a computer, or save the picture.'; }
  stopVideo = null; b.textContent = 'Save video';
});
if (!videoType()) { $('save-video').disabled = true; $('save-note').textContent = 'This browser cannot record video. The picture still works.'; }
new ResizeObserver(ask2draw).observe(canvas);
dark.addEventListener('change', () => { theme = readTheme(); ask2draw(); });
document.fonts?.load('600 13px Figtree').then(ask2draw, () => {});
loadMap().then(m => { map = { ...m, ...map }; ask2draw(); if (own.list().length && !scene && !busy) showOwn(null); }).catch(() => show($('problem'), 'The map could not be loaded. Check the connection and reload the page.'));
