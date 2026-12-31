// Makes the picture and the video on this device. Both use only the masked route.
import { drawMap, readTheme, stateAt } from './map.js';
import { count, dist, distNumber, listOf, longDate, plural, roundEarth, tripTitle, unitWord, yearLabel } from './format.js';

const text = (ctx, s, x, y, size, weight, color, font, align = 'left') => { ctx.font = `${weight} ${size}px ${font}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y); ctx.textAlign = 'left'; };
function clip(ctx, s, max) { if (ctx.measureText(s).width <= max) return s; while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1); return s.trimEnd() + '…'; }

export async function makePicture(map, scene, unit, sample) {
  await document.fonts.load('800 40px Figtree');
  const W = 1600, H = 2000, M = 80, c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'), t = readTheme('light'), s = scene.year.stats, f = t.font, earth = roundEarth(s.km), y0 = yearLabel(s);
  ctx.fillStyle = t.canvas; ctx.fillRect(0, 0, W, H);
  text(ctx, sample ? 'A year, on a map.' : y0 ? `My ${y0}, on a map.` : 'My travels, on a map.', M, 178, 104, 800, t.ink, f);
  if (sample) text(ctx, 'Made-up sample', W - M, 172, 34, 600, t.inkSoft, f, 'right');
  const mw = W - 2 * M, mh = 960, m = document.createElement('canvas'); m.width = mw; m.height = mh;
  drawMap(m.getContext('2d'), map, scene, scene.length, mw, mh, { theme: t, px: 2, pad: { l: 90, r: 90, t: 90, b: 90 }, whole: true });
  ctx.save(); ctx.beginPath(); ctx.roundRect(M, 250, mw, mh, 56); ctx.clip(); ctx.drawImage(m, M, 250); ctx.restore();
  text(ctx, distNumber(s.km, unit), M, 1395, 170, 800, t.blue, f);
  text(ctx, `${unitWord(unit)}. That is ${earth.figure} ${earth.line}`, M, 1465, 44, 500, t.ink, f);
  const farthest = s.farName ? `${dist(s.farKm, unit)}, near ${s.farName}` : dist(s.farKm, unit);
  const rows = [['Trips', `${count(s.trips)}, over ${plural(s.awayDays, 'day')} away`], ['Countries', s.countries.length ? `${s.countries.length}: ${listOf(s.countries)}` : 'None named'], s.states.length ? ['US states', `${s.states.length}: ${listOf(s.states)}`] : null, ['Farthest', farthest]].filter(Boolean);
  rows.forEach(([a, b], i) => {
    const y = 1540 + i * 92; ctx.fillStyle = t.hairline; ctx.fillRect(M, y, mw, 2);
    text(ctx, a, M, y + 60, 34, 400, t.inkSoft, f);
    let size = 37; do ctx.font = `600 ${--size}px ${f}`; while (size > 24 && ctx.measureText(b).width > mw - 240);
    text(ctx, clip(ctx, b, mw - 240), M + 240, y + 60, size, 600, t.ink, f);
  });
  text(ctx, sample ? 'A made-up year from a demo. Map: Natural Earth.' : `Estimated from ${{ file: 'my own Google Maps Timeline', typed: 'trips I entered', both: 'my own Google Maps Timeline and trips I entered' }[s.source]}. Map: Natural Earth.`, M, H - 50, 28, 400, t.inkSoft, f);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('picture')), 'image/png'));
}

export function videoType() {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  return ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(x => MediaRecorder.isTypeSupported(x)) || null;
}

export function drawVideoFrame(ctx, map, scene, sec, w, h, theme, unit, sample) {
  const k = Math.min(w, h) / 720, m = 48 * k, st = stateAt(scene, sec), f = theme.font, tall = h > w;
  const size = (tall ? 124 : 104) * k, top = m + size * 0.8 + (tall ? 60 * k : 0);
  drawMap(ctx, map, scene, sec, w, h, { theme, px: 1.5 * k, pad: { l: m * 1.6, r: m * 1.6, t: top + 90 * k, b: 110 * k }, avoid: [[0, 0, w, top + 70 * k], [0, h - 90 * k, w, h]] });
  text(ctx, distNumber(st.km, unit), m, top, size, 800, theme.label, f);
  text(ctx, st.done ? `${unitWord(unit)} in all` : `${unitWord(unit)} so far`, m + 4 * k, top + 46 * k, 30 * k, 500, theme.soft, f);
  const trip = scene.year.trips[st.trip];
  text(ctx, longDate(st.local), m, h - m, 34 * k, 700, theme.label, f);
  const note = st.done ? plural(scene.year.stats.trips, 'trip') : trip ? tripTitle(trip) : 'Around home'; ctx.font = `500 30px ${f}`;
  if (tall) { ctx.font = `500 ${30 * k}px ${f}`; text(ctx, clip(ctx, note, w - 2 * m), m, h - m - 48 * k, 30 * k, 500, theme.soft, f); }
  else { ctx.font = `500 ${30 * k}px ${f}`; text(ctx, clip(ctx, note, w * 0.55), w - m, h - m, 30 * k, 500, theme.soft, f, 'right'); }
  if (sample) text(ctx, 'Made-up sample', w - m, m + 24 * k, 24 * k, 600, theme.soft, f, 'right');
}

/** Records about 30 seconds in real time. Resolves to null when cancelled. */
export async function makeVideo(map, scene, { tall, unit, sample, signal, onProgress }) {
  await document.fonts.load('800 40px Figtree');
  const type = videoType(); if (!type) throw new Error('unsupported');
  const c = document.createElement('canvas'); c.width = tall ? 1080 : 1280; c.height = tall ? 1920 : 720;
  const ctx = c.getContext('2d', { alpha: false }), theme = readTheme('light'), secs = Math.min(30, scene.length), rate = scene.length / secs, hold = 1.5;
  const frame = sec => drawVideoFrame(ctx, map, scene, sec, c.width, c.height, theme, unit, sample);
  frame(0);
  const stream = c.captureStream(30), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10_000_000 }), parts = [];
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
  const ended = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = () => no(new Error('recorder')); });
  rec.start(1000);
  await new Promise(done => {
    let played = 0, last = performance.now();
    const tick = now => {
      if (signal.aborted) return done();
      // A hidden tab gets no frames, so pause instead of recording a jump.
      played += Math.min(0.1, (now - last) / 1000); last = now;
      frame(Math.min(scene.length, played * rate)); onProgress(Math.min(1, played / (secs + hold)));
      if (played >= secs + hold) done(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  if (rec.state !== 'inactive') rec.stop();
  await ended; stream.getTracks().forEach(x => x.stop());
  return signal.aborted ? null : { blob: new Blob(parts, { type: type.split(';')[0] }), ext: type.startsWith('video/mp4') ? 'mp4' : 'webm' };
}

export function download(blob, name) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
