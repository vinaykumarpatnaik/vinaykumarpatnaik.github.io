// Enter in a field must not submit the form and reload the page.
document.querySelectorAll('form').forEach(f => f.addEventListener('submit', e => e.preventDefault()));

'use strict';

/* ---------- constants ---------- */
const MARKET_CODES = ['US','CA','MX','BR','UK','DE','FR','ES','IT','AU','JP','SG'];
const BATCH_SIZE = 500;        // SKUs per batch
const MAX_RETRIES = 3;         // per batch
const BACKOFF_MS = 300;        // doubles on every retry
const TIMEOUT_MS = 2000;       // simulated client timeout
const SWEEP = [1, 2, 4, 8, 16, 32];
const PLAYBACK_MS = 5000;      // wall-clock length of the animation

/* ---------- seeded data ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function makeMarkets(seed) {
  const rand = mulberry32(seed);
  return MARKET_CODES.map((code, index) => {
    const skus = 19501 + Math.floor(rand() * 40500);          // 40 to 120 batches
    const batches = [];
    for (let i = 0, left = skus; left > 0; i++, left -= BATCH_SIZE) {
      // Each batch carries its own scripted API behaviour, so the outcome
      // does not depend on the order in which workers happen to send it.
      const attempts = [];
      for (;;) {
        const r = rand();
        const ms = 150 + Math.floor(rand() * 451);             // 150 to 600 ms
        if (attempts.length < MAX_RETRIES && r < 0.04) {
          attempts.push({ ms: 40 + Math.floor(ms / 6), status: 429 });
        } else if (attempts.length < MAX_RETRIES && r < 0.06) {
          attempts.push({ ms: TIMEOUT_MS, status: 'timeout' });
        } else {
          attempts.push({ ms, status: 200 });
          break;
        }
      }
      batches.push({ market: index, id: i, skus: Math.min(BATCH_SIZE, left), attempts });
    }
    return { code, index, skus, batches };
  });
}

/* ---------- virtual clock ---------- */
// A macrotask yield. Every pending promise callback runs before it resolves,
// so when it returns all tasks are parked on a sleep or a semaphore.
const settle = (() => {
  if (typeof MessageChannel === 'undefined') return () => new Promise(r => setTimeout(r, 0));
  const ch = new MessageChannel(), q = [];
  ch.port1.onmessage = () => q.shift()();
  return () => new Promise(r => { q.push(r); ch.port2.postMessage(0); });
})();

class VirtualClock {
  constructor() { this.now = 0; this.seq = 0; this.heap = []; }
  sleep(ms) {
    return new Promise(resolve => this.push({ t: this.now + ms, seq: this.seq++, resolve }));
  }
  less(a, b) { return a.t < b.t || (a.t === b.t && a.seq < b.seq); }
  push(e) {
    const h = this.heap; let i = h.push(e) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(h[i], h[p])) break;
      [h[i], h[p]] = [h[p], h[i]]; i = p;
    }
  }
  pop() {
    const h = this.heap, top = h[0], last = h.pop();
    if (h.length) {
      h[0] = last;
      for (let i = 0;;) {
        let m = i; const l = 2 * i + 1, r = l + 1;
        if (l < h.length && this.less(h[l], h[m])) m = l;
        if (r < h.length && this.less(h[r], h[m])) m = r;
        if (m === i) break;
        [h[i], h[m]] = [h[m], h[i]]; i = m;
      }
    }
    return top;
  }
  // Wake sleepers one at a time in time order, jumping the clock forward.
  async drain() {
    await settle();
    while (this.heap.length) {
      const e = this.pop();
      this.now = e.t;
      e.resolve();
      await settle();
    }
  }
}

/* ---------- simulated pricing API ---------- */
class FakePricingApi {
  constructor(clock) { this.clock = clock; }
  async putPrices(batch, attempt) {
    const scripted = batch.attempts[attempt];
    await this.clock.sleep(scripted.ms);
    if (scripted.status !== 200) {
      const err = new Error('Upload failed: ' + scripted.status);
      err.status = scripted.status;
      err.retryable = true;
      throw err;
    }
    return { accepted: batch.skus };
  }
}

/* ---------- the core: semaphore, retry, worker (shown in the excerpt) ---------- */
class Semaphore {
  constructor(permits) {
    this.permits = permits;
    this.inUse = 0;
    this.peak = 0;
    this.waiters = [];   // FIFO queue of resolve functions
  }
  acquire() {
    if (this.inUse < this.permits) {
      this.inUse++;
      this.peak = Math.max(this.peak, this.inUse);
      return Promise.resolve();
    }
    return new Promise(resolve => this.waiters.push(resolve));
  }
  release() {
    const next = this.waiters.shift();
    if (next) next();   // hand the permit straight to the oldest waiter
    else this.inUse--;
  }
}

async function uploadWithRetry(api, batch, log) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api.putPrices(batch, attempt);
    } catch (err) {
      if (!err.retryable || attempt >= MAX_RETRIES) throw err;
      log.retry(batch, err.status);
      // 429 or timeout: back off and keep the permit
      await api.clock.sleep(BACKOFF_MS * 2 ** attempt);
    }
  }
}

async function worker(queue, globalPermits, api, log) {
  while (queue.next < queue.batches.length) {
    const batch = queue.batches[queue.next++];
    await globalPermits.acquire();
    log.start(batch);
    try {
      await uploadWithRetry(api, batch, log);
      log.done(batch);
    } finally {
      globalPermits.release();
    }
  }
}

async function uploadConcurrently(markets, permits, perMarket, api, log) {
  const globalPermits = new Semaphore(permits);
  const queues = markets.map(m => ({ batches: m.batches, next: 0 }));
  const workers = [];
  for (let w = 0; w < perMarket; w++) {       // per-market limit = workers per market
    for (const queue of queues) workers.push(worker(queue, globalPermits, api, log));
  }
  await Promise.all(workers);
  return globalPermits;
}

async function uploadSequentially(markets, api, log) {
  for (const market of markets) {
    for (const batch of market.batches) {
      log.start(batch);
      await uploadWithRetry(api, batch, log);
      log.done(batch);
    }
  }
}

/* ---------- running a simulation ---------- */
async function simulate(markets, mode, permits, perMarket) {
  const clock = new VirtualClock();
  const api = new FakePricingApi(clock);
  const events = [];
  let retries = 0, skus = 0, sem = null;
  const log = {
    start: b => events.push({ t: clock.now, k: 's', m: b.market }),
    done: b => { skus += b.skus; events.push({ t: clock.now, k: 'd', m: b.market }); },
    retry: (b, status) => { retries++; events.push({ t: clock.now, k: 'r', m: b.market, status }); }
  };
  let failed = null;
  const job = (mode === 'seq'
    ? uploadSequentially(markets, api, log)
    : uploadConcurrently(markets, permits, perMarket, api, log).then(s => { sem = s; })
  ).catch(e => { failed = e; });
  await clock.drain();
  await job;
  if (failed) throw failed;
  return { total: clock.now, events, retries, skus, peak: sem ? sem.peak : 1 };
}

/* ---------- formatting ---------- */
const $ = id => document.getElementById(id);
const nf = new Intl.NumberFormat('en-US');
const secs = ms => (ms / 1000).toFixed(1) + ' s';
function minSec(ms) {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60);
  return m ? m + ' min ' + (s % 60) + ' s' : s + ' s';
}
const times = x => (x >= 100 ? x.toFixed(0) : x.toFixed(1)) + '×';

/* ---------- board ---------- */
let rows = [];
function buildBoard(markets, permits) {
  const tb = $('board'); tb.textContent = '';
  rows = markets.map(m => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td class="code"></td><td><div class="bar" aria-hidden="true"><i></i></div></td><td class="num"></td><td class="st"></td>';
    tr.children[0].textContent = m.code;
    tb.appendChild(tr);
    return { fill: tr.querySelector('i'), num: tr.children[2], st: tr.children[3], total: m.batches.length, shown: '' };
  });
  const dots = $('permitDots'); dots.textContent = '';
  for (let i = 0; i < permits; i++) dots.appendChild(document.createElement('i'));
  $('inUseMax').textContent = permits;
}

function paint(state, run, t) {
  const totalBatches = run.totalBatches;
  let concDone = 0;
  rows.forEach((r, i) => {
    const done = state.done[i], fl = state.flying[i];
    concDone += done;
    const s = done === r.total ? 'done' : (fl > 0 || done > 0) ? 'uploading' : 'queued';
    const key = done + s;
    if (key === r.shown) return;
    r.shown = key;
    r.fill.style.width = (100 * done / r.total) + '%';
    r.num.textContent = done + ' / ' + r.total;
    r.st.textContent = s.charAt(0).toUpperCase() + s.slice(1); r.st.dataset.s = s;
  });
  $('inUse').textContent = state.inUse;
  const dots = $('permitDots').children;
  for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i < state.inUse);
  $('clock').textContent = secs(t);
  $('concBar').style.width = (100 * concDone / totalBatches) + '%';
  $('concTxt').textContent = nf.format(concDone) + ' of ' + nf.format(totalBatches) + ' batches' +
    (concDone === totalBatches ? ', finished at ' + secs(run.conc.total) : '');
  $('seqBar').style.width = (100 * state.seqDone / totalBatches) + '%';
  $('seqTxt').textContent = nf.format(state.seqDone) + ' of ' + nf.format(totalBatches) + ' batches' +
    (concDone === totalBatches ? ' at the same moment. It finishes at ' + secs(run.seq.total) + '.' : '');
}

/* ---------- playback of the recorded run ---------- */
function play(run, token) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const n = run.markets.length;
  const state = { done: new Array(n).fill(0), flying: new Array(n).fill(0), inUse: 0, seqDone: 0 };
  const ev = run.conc.events, seqDone = run.seq.events.filter(e => e.k === 'd');
  let i = 0, j = 0;
  const advance = t => {
    for (; i < ev.length && ev[i].t <= t; i++) {
      const e = ev[i];
      if (e.k === 's') { state.flying[e.m]++; state.inUse++; }
      else if (e.k === 'd') { state.flying[e.m]--; state.inUse--; state.done[e.m]++; }
    }
    while (j < seqDone.length && seqDone[j].t <= t) j++;
    state.seqDone = j;
    paint(state, run, t);
  };
  return new Promise(resolve => {
    if (reduce) { advance(run.conc.total); return resolve(); }
    const speed = run.conc.total / PLAYBACK_MS;
    let t0 = null;
    const frame = now => {
      if (token !== runToken) return resolve();
      if (t0 === null) t0 = now;
      const t = Math.min(run.conc.total, (now - t0) * speed);
      advance(t);
      if (t < run.conc.total) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
}

/* ---------- chart ---------- */
let lastSweep = null;
function drawChart() {
  if (!lastSweep) return;
  const { points, current } = lastSweep;
  const box = $('chart');
  const W = Math.max(260, box.clientWidth), H = 240;
  const L = 46, R = 26, T = 26, B = 40;
  const maxS = Math.max(...points.map(p => p.total)) / 1000;
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(s => maxS / s <= 4);
  const top = Math.ceil(maxS / step) * step;
  const x = i => L + (W - L - R) * (points.length === 1 ? 0.5 : i / (points.length - 1));
  const y = ms => T + (H - T - B) * (1 - ms / 1000 / top);
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-labelledby="chartT"><title id="chartT">' +
    'Total simulated upload time by permit count: ' + points.map(p => p.permits + ' permits ' + secs(p.total)).join(', ') + '</title>';
  for (let v = 0; v <= top; v += step) {
    s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v * 1000) + '" y2="' + y(v * 1000) + '"/>' +
         '<text class="axis" x="' + (L - 8) + '" y="' + (y(v * 1000) + 4) + '" text-anchor="end">' + v + ' s</text>';
  }
  points.forEach((p, i) => {
    s += '<text class="axis" x="' + x(i) + '" y="' + (H - B + 18) + '" text-anchor="middle">' + p.permits + '</text>';
  });
  s += '<text class="axis" x="' + (L + (W - L - R) / 2) + '" y="' + (H - 4) + '" text-anchor="middle">Global permits</text>';
  s += '<path class="line" d="' + points.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.total).toFixed(1)).join(' ') + '"/>';
  points.forEach((p, i) => {
    const cur = p.permits === current, cx = x(i), cy = y(p.total);
    s += '<circle class="dot' + (cur ? ' cur' : '') + '" cx="' + cx + '" cy="' + cy + '" r="' + (cur ? 6 : 5) + '"/>';
    const gap = (W - L - R) / Math.max(1, points.length - 1);
    const lastIdx = points.length - 1, curIdx = points.findIndex(q => q.permits === current);
    const roomy = gap >= 90 || lastIdx - curIdx !== 1;
    if (i === 0 || cur || (i === lastIdx && roomy)) {
      const anchor = i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle';
      const dx = i === 0 ? 10 : i === points.length - 1 ? 4 : 0;
      s += '<text class="lbl" x="' + (cx + dx) + '" y="' + (cy - 12) + '" text-anchor="' + anchor + '">' + secs(p.total) + '</text>';
    }
    s += '<circle class="hit" data-i="' + i + '" cx="' + cx + '" cy="' + cy + '" r="18" tabindex="0" role="img" aria-label="' +
         p.permits + ' permits: ' + secs(p.total) + ', ' + times(p.speedup) + ' faster than sequential"/>' +
         '<circle class="ring" cx="' + cx + '" cy="' + cy + '" r="10"/>';
  });
  s += '</svg><div class="tip" id="tip"></div>';
  box.innerHTML = s;
  const tip = $('tip');
  box.querySelectorAll('.hit').forEach(h => {
    const p = points[+h.dataset.i];
    const show = () => {
      tip.textContent = p.permits + (p.permits === 1 ? ' permit: ' : ' permits: ') + secs(p.total) + ', ' + times(p.speedup);
      const half = tip.offsetWidth / 2;
      tip.style.left = Math.min(W - half, Math.max(half, +h.getAttribute('cx'))) + 'px';
      tip.style.top = (+h.getAttribute('cy') - 14) + 'px';
      tip.classList.add('show'); h.nextElementSibling.classList.add('show');
    };
    const hide = () => { tip.classList.remove('show'); h.nextElementSibling.classList.remove('show'); };
    h.addEventListener('pointerenter', show); h.addEventListener('pointerleave', hide);
    h.addEventListener('focus', show); h.addEventListener('blur', hide);
  });
}

function showSweep(run) {
  lastSweep = { points: run.sweep, current: run.permits };
  drawChart();
  $('sweepTable').innerHTML = run.sweep.map(p =>
    '<tr><td class="num">' + p.permits + '</td><td class="num">' + secs(p.total) + '</td><td class="num">' + times(p.speedup) + '</td></tr>').join('');
  // Where do returns diminish? The first doubling that saves less than 25% of the time.
  let flat = null;
  for (let i = 1; i < run.sweep.length; i++) {
    const a = run.sweep[i - 1], b = run.sweep[i];
    if (b.permits === a.permits * 2 && b.total > a.total * 0.75) { flat = [a, b]; break; }
  }
  const last = run.sweep[run.sweep.length - 1];
  $('chartCap').textContent = 'Same data, per-market limit of ' + run.perMarket + ', simulated at each permit count. The hollow dot is this run. ' +
    (flat
      ? 'Going from ' + flat[0].permits + ' to ' + flat[1].permits + ' permits only cuts the time from ' + secs(flat[0].total) + ' to ' + secs(flat[1].total) +
        ', because the per-market limit and the largest market set the floor.'
      : 'Every doubling still saves at least a quarter of the time, but the gain shrinks: ' + last.permits + ' permits give ' +
        times(last.speedup) + ', not ' + last.permits + '×.');
}

/* ---------- one full run ---------- */
let runToken = 0;
const clampInt = (el, lo, hi, dflt) => {
  let v = parseInt(el.value, 10);
  if (!Number.isFinite(v)) v = dflt;
  v = Math.min(hi, Math.max(lo, v));
  el.value = v;
  return v;
};

async function runDemo() {
  const token = ++runToken;
  const permits = clampInt($('permits'), 1, 32, 16);
  const perMarket = clampInt($('perMarket'), 1, 8, 4);
  const seed = clampInt($('seed'), 1, 999999, 42);
  $('permitsOut').textContent = permits;
  ['mSeq', 'mConc', 'mSpeed', 'mPeak', 'mSkus', 'mRetries'].forEach(id => { $(id).textContent = '…'; });
  $('status').textContent = 'Simulating the uploads on the virtual clock.';

  const markets = makeMarkets(seed);
  const totalBatches = markets.reduce((a, m) => a + m.batches.length, 0);
  buildBoard(markets, permits);

  const seq = await simulate(markets, 'seq');
  const conc = await simulate(markets, 'conc', permits, perMarket);
  const counts = SWEEP.includes(permits) ? SWEEP : SWEEP.concat(permits).sort((a, b) => a - b);
  const sweep = [];
  for (const n of counts) {
    const r = n === permits ? conc : await simulate(markets, 'conc', n, perMarket);
    sweep.push({ permits: n, total: r.total, speedup: seq.total / r.total });
  }
  if (token !== runToken) return;

  const run = { markets, totalBatches, permits, perMarket, seed, seq, conc, sweep };
  window.__lastRun = run;
  const speed = conc.total / PLAYBACK_MS;
  $('status').textContent = 'Playing back ' + secs(conc.total) + ' of simulated time at about ' + times(speed).replace('×', '') + ' times real speed.';
  await play(run, token);
  if (token !== runToken) return;

  $('mSeq').textContent = secs(seq.total);
  $('mSeqL').textContent = 'Sequential total, simulated (' + minSec(seq.total).replace(/ /g, '\u00a0') + ')';
  $('mConc').textContent = secs(conc.total);
  $('mSpeed').textContent = times(seq.total / conc.total);
  $('mPeak').textContent = conc.peak + ' / ' + permits;
  $('mSkus').textContent = nf.format(conc.skus);
  $('mSkusL').textContent = 'SKUs priced in ' + nf.format(totalBatches) + ' batches';
  $('mRetries').textContent = nf.format(conc.retries);
  showSweep(run);
  $('status').textContent = 'Run finished. Seed ' + seed + ', ' + permits + ' global permits, ' + perMarket + ' per market: ' +
    secs(conc.total) + ' concurrent against ' + secs(seq.total) + ' sequential, both in simulated time.';
  document.body.dataset.done = String(token);
}

/* ---------- wiring ---------- */
$('hBatch').textContent = BATCH_SIZE;
$('hRetries').textContent = MAX_RETRIES;
$('excerpt').textContent = [Semaphore, uploadWithRetry, worker].map(f => f.toString()).join('\n\n');
$('permitsOut').textContent = $('permits').value;
$('permits').addEventListener('input', () => { $('permitsOut').textContent = $('permits').value; });
['permits', 'perMarket', 'seed'].forEach(id => $(id).addEventListener('change', runDemo));
$('run').addEventListener('click', runDemo);
let rz = 0;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(drawChart, 120); });
runDemo();
