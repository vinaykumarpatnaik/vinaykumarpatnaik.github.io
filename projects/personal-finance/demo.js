"use strict";
/* ---------- helpers ---------- */
const $ = id => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
function el(tag, attrs, parent){ const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function h(tag, cls, text){ const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const usd0 = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", maximumFractionDigits:0});
const usd2 = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", minimumFractionDigits:2, maximumFractionDigits:2});
const money = v => usd0.format(Math.round(v));
const money2 = v => usd2.format(v);
const pct = (v, d=1) => (v*100).toFixed(d) + "%";
function compact(v){ const a = Math.abs(v); if (a >= 1e6) return "$" + (v/1e6).toFixed(a >= 1e7 ? 0 : 1) + "M"; if (a >= 1e3) return "$" + (v/1e3).toFixed(a >= 1e5 ? 0 : (a >= 1e4 ? 0 : 1)) + "k"; return "$" + Math.round(v); }
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function mulberry32(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- synthetic data ---------- */
const START = Date.UTC(2024, 10, 1); // November 2024; 24 months to October 2026
const MONTHS = 24;
function monthInfo(m){ const d = new Date(Date.UTC(2024, 10 + m, 1)); const y = d.getUTCFullYear(), mo = d.getUTCMonth(); return {y, mo, days: new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), label: d.toLocaleString("en-US", {month:"short", timeZone:"UTC"}), long: d.toLocaleString("en-US", {month:"long", year:"numeric", timeZone:"UTC"})}; }
const MI = Array.from({length: MONTHS}, (_, m) => monthInfo(m));

function generate(seed){
  const rnd = mulberry32(seed);
  const U = (a, b) => a + (b - a) * rnd();
  const I = (a, b) => Math.floor(U(a, b + 1));
  const N = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const amt = (base, sd) => Math.max(1, Math.round(base * Math.exp(N() * sd) * 100) / 100);
  const store = () => "#" + String(I(100, 9899)).padStart(4, "0");
  const tx = [];
  function add(m, day, desc, amount, credit){
    const info = MI[m]; day = Math.min(Math.max(1, Math.round(day)), info.days);
    const t = Date.UTC(info.y, info.mo, day);
    tx.push({t, m, day: Math.round((t - START) / 864e5), desc, amount: Math.round(amount * 100) / 100, credit: !!credit});
  }
  const groc = ["GREENLEAF MARKET", "HARBOR FOODS", "CORNER GROCER", "FRESHWAY FOODS"];
  const dine = ["BLUE FIG CAFE", "NOODLE HOUSE", "LUNA TAQUERIA", "PIER 9 PIZZA", "MORNING BREW CO", "SAFFRON KITCHEN", "THE DAILY BAGEL"];
  const shop = [["NORTHPOINT OUTFITTERS", 85], ["HOMEWARE DEPOT", 60], ["PAGE AND QUILL BOOKS", 28], ["MKTPLACE ORDER", 45]];
  const odd = [["CITY DMV FEES", 64], ["LAKEPORT HARDWARE", 38], ["POST OFFICE", 14], ["SPOTLESS DRY CLEANERS", 26], ["ATM WITHDRAWAL", 80], ["CHECK", 120], ["P2P PAYMENT TO J RIVERA", 45], ["MISC DEBIT", 30]];
  const subs = [
    {d:"STREAMLY", a:15.49, from:0, to:23, up:{m:15, a:17.99}},
    {d:"TUNEBOX MUSIC", a:10.99, from:0, to:23},
    {d:"CLOUDVAULT STORAGE", a:2.99, from:0, to:23},
    {d:"FITLAB GYM", a:45.00, from:2, to:23},
    {d:"DAILY LEDGER NEWS", a:8.00, from:6, to:23},
    {d:"PIXELPLAY GAMES", a:12.99, from:0, to:13}
  ];
  const trips = [{m:6, nights:4}, {m:9, nights:2}, {m:13, nights:5}, {m:20, nights:3}];
  for (let m = 0; m < MONTHS; m++){
    const info = MI[m], dim = info.days;
    // income: semi-monthly net pay with a raise from month 12, yearly bonus each March
    const pay = m < 12 ? 2880 : 3140;
    add(m, 1, "DIRECT DEP PAYROLL", pay, true);
    add(m, 15, "DIRECT DEP PAYROLL", pay, true);
    if (info.mo === 2) add(m, 20, "DIRECT DEP BONUS", m < 12 ? 5800 : 6600, true);
    add(m, dim, "INTEREST PAID", U(3, 12), true);
    // rent rises at lease renewal
    add(m, 1, "ACH DEBIT ELMWOOD PROPERTY MGMT RENT", m < 12 ? 2150 : 2240);
    // utilities: electric is seasonal, internet and phone are fixed
    const season = 1 + 0.45 * Math.cos((info.mo - 0.5) / 12 * 2 * Math.PI) + 0.25 * Math.max(0, Math.cos((info.mo - 7) / 12 * 2 * Math.PI));
    add(m, U(8, 11), "CITY POWER AND LIGHT AUTOPAY", amt(62 * season, 0.08));
    add(m, U(11, 13), "BRIGHTWAVE INTERNET " + store(), 65.00);
    add(m, U(18, 20), "NIMBUS MOBILE BILL PMT", 45.00);
    // groceries
    for (let k = I(8, 10); k--;) add(m, U(1, dim), "POS PURCHASE " + pick(groc) + " " + store(), amt(60, 0.45));
    // dining, including card readers that send no usable merchant name
    for (let k = I(16, 22); k--;){
      if (rnd() < 0.08) add(m, U(1, dim), "SQ *VENDOR " + I(1000, 9999), amt(14, 0.5));
      else add(m, U(1, dim), pick(["SQ *", "TST* ", ""]) + pick(dine) + (rnd() < 0.5 ? " LAKEPORT" : ""), amt(22, 0.55));
    }
    // transport
    add(m, U(1, 3), "METRO TRANSIT PASS", 98.00);
    for (let k = I(5, 8); k--;) add(m, U(1, dim), "ZIPRIDE TRIP " + I(100000, 999999), amt(17, 0.45));
    for (let k = I(2, 4); k--;) add(m, U(1, dim), "CITYBIKE RIDE", amt(4, 0.3));
    // subscriptions, with a little day-to-day jitter
    subs.forEach((s, i) => { if (m >= s.from && m <= s.to){ const a = s.up && m >= s.up.m ? s.up.a : s.a; add(m, 3 + i * 4 + U(-1, 1), s.d + " " + store(), a); } });
    if (info.mo === 4) add(m, 22, "CODEPAD PRO ANNUAL", 99.00);
    // shopping
    for (let k = I(3, 6); k--;){ const s = pick(shop); add(m, U(1, dim), (rnd() < 0.5 ? "ONLINE PMT " : "POS PURCHASE ") + s[0], amt(s[1], 0.6)); }
    // health
    for (let k = I(0, 2); k--;) add(m, U(1, dim), "WELLCARE PHARMACY " + store(), amt(24, 0.5));
    // irregular one-offs
    for (let k = I(2, 4); k--;){ const o = pick(odd); add(m, U(1, dim), o[0] === "CHECK" ? "CHECK " + I(1001, 1199) : o[0], amt(o[1], 0.5)); }
    if (m === 8) add(m, 17, "DENTAL ARTS CLINIC", 380.00);
    if (m === 17) add(m, 9, "ONLINE PMT HOMEWARE DEPOT", amt(900, 0.1));
    // travel
    const trip = trips.find(t => t.m === m);
    if (trip){
      const d0 = U(5, dim - trip.nights - 2);
      add(m, d0 - 20 < 1 ? 1 : d0 - 20, "SKYLARK AIR TICKET", amt(420, 0.25));
      add(m, d0 + trip.nights, "HARBORVIEW INN " + store(), Math.round(trip.nights * U(140, 220) * 100) / 100);
      for (let k = trip.nights + 1; k--;) add(m, d0 + k, pick(dine) + " SEASIDE", amt(30, 0.4));
    }
  }
  tx.sort((a, b) => a.t - b.t);
  // a separate stream for the investment return so it does not shift with transaction counts
  const r2 = mulberry32(seed * 7919 + 1);
  const N2 = () => { let u = 0; while (!u) u = r2(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r2()); };
  const returns = Array.from({length: MONTHS}, () => 0.005 + 0.025 * N2());
  return {tx, returns, startBalance: 28000};
}

/* ---------- categoriser ---------- */
const RULES = [
  ["Income",        ["DIRECT DEP", "PAYROLL", "INTEREST PAID"]],
  ["Rent",          ["RENT", "PROPERTY MGMT"]],
  ["Utilities",     ["POWER AND LIGHT", "INTERNET", "MOBILE BILL"]],
  ["Groceries",     ["MARKET", "FOODS", "GROCER"]],
  ["Subscriptions", ["STREAMLY", "TUNEBOX", "CLOUDVAULT", "FITLAB", "DAILY LEDGER", "PIXELPLAY", "CODEPAD"]],
  ["Dining",        ["CAFE", "NOODLE", "TAQUERIA", "PIZZA", "BREW", "KITCHEN", "BAGEL"]],
  ["Transport",     ["TRANSIT", "ZIPRIDE", "CITYBIKE"]],
  ["Travel",        ["AIR", "INN", "HOTEL"]],
  ["Shopping",      ["OUTFITTERS", "HOMEWARE", "BOOKS", "MKTPLACE"]],
  ["Health",        ["PHARMACY", "DENTAL", "CLINIC"]],
  ["Other",         ["DMV", "HARDWARE", "POST OFFICE", "DRY CLEANERS"]]
];
const PREFIXES = ["POS PURCHASE ", "ONLINE PMT ", "ACH DEBIT ", "SQ *", "TST* "];
function cleanDescription(raw){
  let s = raw.toUpperCase();
  for (const p of PREFIXES) if (s.startsWith(p)) s = s.slice(p.length);
  return s.split(/\s+/).filter(w => w && !/\d/.test(w) && w !== "LAKEPORT" && w !== "SEASIDE" && w !== "AUTOPAY").join(" ");
}
function categorise(raw){
  const padded = " " + cleanDescription(raw) + " ";
  for (const [category, words] of RULES)
    if (words.some(w => padded.includes(" " + w + " "))) return category;
  return "Uncategorized";
}

/* ---------- recurring-charge detector ---------- */
function detectRecurring(transactions, endDay){
  const groups = new Map();
  for (const t of transactions){
    if (t.credit) continue;
    const key = t.merchant;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const median = xs => { const s = [...xs].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
  const found = [];
  for (const [merchant, list] of groups){
    if (list.length < 3) continue;                       // need at least three charges
    list.sort((a, b) => a.day - b.day);
    const gaps = list.slice(1).map((t, i) => t.day - list[i].day);
    const monthlyGaps = gaps.filter(g => g >= 24 && g <= 38).length;
    if (median(gaps) < 26 || median(gaps) > 35) continue; // typical gap about a month
    if (monthlyGaps / gaps.length < 0.8) continue;        // and most gaps agree
    const typical = median(list.map(t => t.amount));
    const close = list.filter(t => Math.abs(t.amount - typical) <= 0.2 * typical).length;
    if (close / list.length < 0.8) continue;              // amounts within 20% of typical
    const last = list[list.length - 1];
    found.push({
      merchant, category: last.category, count: list.length,
      monthly: last.amount, annual: last.amount * 12,
      active: endDay - last.day <= 45                     // still charging recently
    });
  }
  return found.sort((a, b) => b.annual - a.annual);
}

/* ---------- state ---------- */
const DEFAULT_SEED = 42;
const BUDGET_DEFAULTS = {Rent: 2300, Groceries: 600, Dining: 420, Transport: 250, Subscriptions: 110, Utilities: 220, Shopping: 320, Travel: 200, Health: 60, Other: 150, Uncategorized: 120};
const budgets = {...BUDGET_DEFAULTS};
let D = null; // computed dataset

function build(seed){
  const g = generate(seed);
  for (const t of g.tx){ t.merchant = cleanDescription(t.desc); t.category = categorise(t.desc); }
  const months = MI.map((info, m) => ({m, info, income: 0, spend: 0, cats: {}}));
  for (const t of g.tx){
    const mo = months[t.m];
    if (t.credit) mo.income += t.amount;
    else { mo.spend += t.amount; mo.cats[t.category] = (mo.cats[t.category] || 0) + t.amount; }
  }
  let nw = g.startBalance;
  months.forEach((mo, i) => { mo.saved = mo.income - mo.spend; mo.rate = mo.income ? mo.saved / mo.income : 0; nw = nw * (1 + g.returns[i]) + mo.saved; mo.netWorth = nw; });
  const endDay = Math.round((Date.UTC(2026, 10, 0) - START) / 864e5);
  const recurring = detectRecurring(g.tx, endDay);
  const auto = g.tx.filter(t => t.category !== "Uncategorized").length;
  return {seed, tx: g.tx, months, recurring, auto, total: g.tx.length, startBalance: g.startBalance};
}

function summarise(from, to){ // inclusive month indices
  if (from < 0) return null;
  const ms = D.months.slice(from, to + 1);
  const income = ms.reduce((s, m) => s + m.income, 0), spend = ms.reduce((s, m) => s + m.spend, 0);
  const cats = {};
  ms.forEach(m => { for (const k in m.cats) cats[k] = (cats[k] || 0) + m.cats[k]; });
  const sorted = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  return {n: ms.length, income, spend, rate: income ? (income - spend) / income : 0, avg: spend / ms.length, cats: sorted, top: sorted[0]};
}

/* ---------- KPIs ---------- */
function delta(cur, prev, kind, lowerIsBetter){
  const box = h("p", "d");
  if (prev == null){ box.appendChild(h("span", "flat", "No earlier period in the data")); return box; }
  let diff, txt;
  if (kind === "pp"){ diff = cur - prev; txt = (diff >= 0 ? "+" : "−") + Math.abs(diff * 100).toFixed(1) + " pts"; }
  else { diff = prev ? (cur - prev) / prev : 0; txt = (diff >= 0 ? "+" : "−") + Math.abs(diff * 100).toFixed(1) + "%"; }
  const flat = Math.abs(diff) < 0.0005;
  if (flat) txt = kind === "pp" ? "0.0 pts" : "0.0%";
  const better = lowerIsBetter ? diff < 0 : diff > 0;
  const s = h("span", flat ? "flat" : better ? "good" : "bad");
  s.appendChild(h("span", "ic", flat ? "■" : diff > 0 ? "▲" : "▼"));
  s.setAttribute("aria-hidden", "true");
  s.appendChild(document.createTextNode(txt));
  box.appendChild(s);
  const sr = h("span", null, (flat ? " flat" : diff > 0 ? " up" : " down") + " vs prior period");
  box.appendChild(sr);
  return box;
}
function kpi(label, value, d){ const k = h("div", "kpi"); k.appendChild(h("p", "l", label)); const v = h("p", "v", value); v.title = value; k.appendChild(v); k.appendChild(d); return k; }

function renderKpis(n){
  const cur = summarise(MONTHS - n, MONTHS - 1), prev = summarise(MONTHS - 2 * n, MONTHS - n - 1);
  const box = $("kpis"); box.textContent = "";
  box.appendChild(kpi("Income", money(cur.income), delta(cur.income, prev && prev.income, "pct", false)));
  box.appendChild(kpi("Spending", money(cur.spend), delta(cur.spend, prev && prev.spend, "pct", true)));
  box.appendChild(kpi("Savings rate", pct(cur.rate), delta(cur.rate, prev && prev.rate, "pp", false)));
  box.appendChild(kpi("Average monthly spend", money(cur.avg), delta(cur.avg, prev && prev.avg, "pct", true)));
  const td = h("p", "d");
  td.appendChild(document.createTextNode(pct(cur.top[1] / cur.spend, 0) + " of spending. "));
  if (!prev) td.appendChild(h("span", "flat", "No earlier period in the data"));
  else td.appendChild(h("span", "flat", prev.top[0] === cur.top[0] ? "Same as prior period" : "Prior period: " + prev.top[0]));
  box.appendChild(kpi("Top category", cur.top[0], td));
  return cur;
}

/* ---------- tooltip ---------- */
function makeTip(host){ let t = host.querySelector(".tip"); if (!t){ t = h("div", "tip"); t.hidden = true; host.appendChild(t); } return t; }
function showTip(host, tip, x, y, title, rows){
  tip.textContent = "";
  tip.appendChild(h("div", "t", title));
  rows.forEach(r => { const row = h("div", "r"); if (r.key) row.appendChild(h("i", r.key)); row.appendChild(h("b", null, r.v)); row.appendChild(h("span", null, r.l)); tip.appendChild(row); });
  tip.hidden = false;
  const W = host.clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
  let left = x + 12; if (left + tw > W) left = Math.max(0, x - tw - 12);
  tip.style.left = left + "px"; tip.style.top = Math.max(0, y - th - 8) + "px";
}
function niceMax(v){ const p = Math.pow(10, Math.floor(Math.log10(v))); const f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
function ticks(lo, hi, count){ const step = niceMax((hi - lo) / count); const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v); return {out, step}; }

/* ---------- chart 1: monthly income vs spending ---------- */
function drawMonthly(){
  const host = $("c-month"), n = +$("period").value;
  const ms = D.months.slice(MONTHS - n);
  const W = host.clientWidth || 600, H = 260, ml = 44, mr = 4, mt = 22, mb = 26;
  host.querySelectorAll("svg").forEach(s => s.remove());
  const tip = makeTip(host); tip.hidden = true;
  const max = niceMax(Math.max(...ms.map(m => Math.max(m.income, m.spend))));
  const svg = el("svg", {viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": `Income and spending for the last ${n} months. Average savings rate ${pct(ms.reduce((s,m)=>s+m.saved,0)/ms.reduce((s,m)=>s+m.income,0))}. Full values are in the table below.`});
  host.insertBefore(svg, tip);
  const y = v => mt + (H - mt - mb) * (1 - v / max);
  ticks(0, max, 4).out.forEach(v => { el("line", {class: "gridline", x1: ml, x2: W - mr, y1: y(v), y2: y(v)}, svg); const t = el("text", {x: ml - 6, y: y(v) + 4, "text-anchor": "end"}, svg); t.textContent = compact(v); });
  const gw = (W - ml - mr) / n, pad = Math.min(gw * 0.18, 10), bw = Math.max(2, (gw - 2 * pad - 2) / 2);
  const showRate = gw >= 34;
  const every = Math.ceil(48 / gw);
  ms.forEach((mo, i) => {
    const gx = ml + i * gw;
    const g = el("g", {class: "grp", tabindex: 0, role: "img", "aria-label": `${mo.info.long}: income ${money(mo.income)}, spending ${money(mo.spend)}, savings rate ${pct(mo.rate)}`}, svg);
    el("rect", {class: "hit", x: gx + 1, y: mt, width: gw - 2, height: H - mt - mb, fill: "transparent", rx: 6}, g);
    [[mo.income, "b1"], [mo.spend, "b2"]].forEach(([v, c], j) => {
      const x = gx + pad + j * (bw + 2), top = y(v), hgt = y(0) - top, r = Math.min(4, bw / 2, hgt);
      el("path", {class: c + " bm", d: `M${x},${y(0)} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${y(0)} Z`}, g);
    });
    if (showRate){ const t = el("text", {class: "val", x: gx + gw / 2, y: y(Math.max(mo.income, mo.spend)) - 6, "text-anchor": "middle"}, g); t.textContent = pct(mo.rate, 0); }
    if (i % every === 0 || i === n - 1 && n <= 6){ const t = el("text", {x: gx + gw / 2, y: H - 8, "text-anchor": "middle"}, svg); t.textContent = mo.info.label + (mo.info.mo === 0 || i === 0 ? " " + String(mo.info.y).slice(2) : ""); }
    const show = (ev) => { const r = host.getBoundingClientRect(); const px = ev && ev.clientX != null ? ev.clientX - r.left : gx + gw / 2; const py = ev && ev.clientY != null ? ev.clientY - r.top : y(mo.income); showTip(host, tip, px, py, mo.info.long, [{key: "key", v: money(mo.income), l: "income"}, {key: "key k2", v: money(mo.spend), l: "spending"}, {v: pct(mo.rate), l: "savings rate"}]); };
    g.addEventListener("pointermove", show); g.addEventListener("focus", () => show(null));
    g.addEventListener("pointerleave", () => tip.hidden = true); g.addEventListener("blur", () => tip.hidden = true);
  });
  el("line", {class: "baseline", x1: ml, x2: W - mr, y1: y(0), y2: y(0)}, svg);
}
function tableMonthly(){
  const n = +$("period").value, ms = D.months.slice(MONTHS - n);
  const t = h("table"); const hd = t.createTHead().insertRow();
  [["Month"], ["Income", 1], ["Spending", 1], ["Saved", 1], ["Savings rate", 1]].forEach(([c, num]) => { const th = h("th", num ? "num" : null, c); hd.appendChild(th); });
  const b = t.createTBody();
  ms.forEach(mo => { const r = b.insertRow(); [mo.info.long, money(mo.income), money(mo.spend), money(mo.saved), pct(mo.rate)].forEach((v, i) => { const c = r.insertCell(); c.textContent = v; if (i) c.className = "num"; }); });
  $("t-month").textContent = ""; $("t-month").appendChild(t);
}

/* ---------- chart 2: categories ---------- */
function drawCategories(sum){
  const box = $("c-cat"); box.textContent = "";
  const max = sum.cats[0][1];
  $("cat-hint").textContent = `Share of ${money(sum.spend)} spent over the last ${sum.n} months. Bar length is relative to the largest category.`;
  sum.cats.forEach(([name, v]) => {
    const row = h("div", "cat-row");
    row.appendChild(h("span", "n", name));
    const bar = h("div", "bar"); bar.setAttribute("aria-hidden", "true"); const i = h("i"); i.style.width = (v / max * 100).toFixed(1) + "%"; bar.appendChild(i); row.appendChild(bar);
    const a = h("span", "a"); a.appendChild(h("b", null, pct(v / sum.spend))); a.appendChild(document.createTextNode(" · " + money(v))); row.appendChild(a);
    box.appendChild(row);
  });
}

/* ---------- line chart (net worth and planner) ---------- */
function drawLines(host, opts){
  // opts: {series:[{values, cls, name}], labels:[], title, tipTitle(i), fmt, refLine?, refLabel?, zeroBase}
  const W = host.clientWidth || 600, H = opts.height || 230, ml = 50, mr = 10, mt = 14, mb = 26;
  host.querySelectorAll("svg").forEach(s => s.remove());
  const tip = makeTip(host); tip.hidden = true;
  const all = opts.series.flatMap(s => s.values).concat(opts.refLine != null ? [opts.refLine] : []);
  let lo = opts.zeroBase ? 0 : Math.min(...all), hi = Math.max(...all);
  if (!opts.zeroBase){ const padv = (hi - lo) * 0.08 || hi * 0.05; lo -= padv; hi += padv; }
  const tk = ticks(lo, hi, 4); lo = Math.floor(lo / tk.step) * tk.step; hi = Math.ceil(hi / tk.step) * tk.step;
  const n = opts.labels.length;
  const x = i => ml + (W - ml - mr) * (n > 1 ? i / (n - 1) : 0.5);
  const y = v => mt + (H - mt - mb) * (1 - (v - lo) / (hi - lo));
  const svg = el("svg", {viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": opts.title});
  host.insertBefore(svg, tip);
  ticks(lo, hi, 4).out.forEach(v => { el("line", {class: "gridline", x1: ml, x2: W - mr, y1: y(v), y2: y(v)}, svg); const t = el("text", {x: ml - 6, y: y(v) + 4, "text-anchor": "end"}, svg); t.textContent = compact(v); });
  if (opts.refLine != null && opts.refLine <= hi){ el("line", {class: "ref", x1: ml, x2: W - mr, y1: y(opts.refLine), y2: y(opts.refLine)}, svg); const t = el("text", {x: ml + 4, y: y(opts.refLine) - 5}, svg); t.textContent = opts.refLabel; }
  const labelled = opts.labels.map((l, i) => l ? i : -1).filter(i => i >= 0);
  const every = Math.ceil(labelled.length / Math.max(2, Math.floor((W - ml - mr) / 68)));
  const keep = new Set(labelled.filter((_, k) => k % every === 0));
  opts.labels.forEach((l, i) => { if (keep.has(i)){ const t = el("text", {x: x(i), y: H - 8, "text-anchor": i === 0 ? "start" : "middle"}, svg); t.textContent = l; } });
  opts.series.forEach(s => { el("path", {class: s.cls, d: s.values.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" "), "stroke-linejoin": "round", "stroke-linecap": "round"}, svg); });
  opts.series.forEach(s => { const i = n - 1; el("circle", {class: "dot", cx: x(i), cy: y(s.values[i]), r: 4, fill: s.cls === "l2" ? "var(--s2)" : "var(--s1)"}, svg); });
  const cross = el("line", {class: "cross", y1: mt, y2: H - mb, visibility: "hidden"}, svg);
  const dots = opts.series.map(s => el("circle", {class: "dot", r: 4, visibility: "hidden", fill: s.cls === "l2" ? "var(--s2)" : "var(--s1)"}, svg));
  const overlay = el("rect", {x: ml, y: mt, width: W - ml - mr, height: H - mt - mb, fill: "transparent", tabindex: 0, "aria-label": opts.title + " Use left and right arrow keys to read values."}, svg);
  let cur = n - 1;
  const showAt = (i, px, py) => {
    cur = i; cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
    opts.series.forEach((s, k) => { dots[k].setAttribute("cx", x(i)); dots[k].setAttribute("cy", y(s.values[i])); dots[k].setAttribute("visibility", "visible"); });
    showTip(host, tip, px == null ? x(i) : px, py == null ? y(opts.series[0].values[i]) : py, opts.tipTitle(i), opts.series.map(s => ({key: s.cls === "l2" ? "key k2" : "key", v: opts.fmt(s.values[i]), l: s.name})));
  };
  const hide = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); dots.forEach(d => d.setAttribute("visibility", "hidden")); };
  overlay.addEventListener("pointermove", ev => { const r = svg.getBoundingClientRect(); const px = (ev.clientX - r.left) * W / r.width; const i = Math.max(0, Math.min(n - 1, Math.round((px - ml) / ((W - ml - mr) / Math.max(1, n - 1))))); showAt(i, ev.clientX - host.getBoundingClientRect().left, ev.clientY - host.getBoundingClientRect().top); });
  overlay.addEventListener("pointerleave", hide); overlay.addEventListener("blur", hide);
  overlay.addEventListener("focus", () => showAt(cur));
  overlay.addEventListener("keydown", ev => { if (ev.key === "ArrowLeft" || ev.key === "ArrowRight"){ ev.preventDefault(); showAt(Math.max(0, Math.min(n - 1, cur + (ev.key === "ArrowRight" ? 1 : -1)))); } });
}

function drawNetWorth(){
  const n = +$("period").value, ms = D.months.slice(MONTHS - n);
  const first = ms[0], last = ms[ms.length - 1];
  const before = MONTHS - n - 1 >= 0 ? D.months[MONTHS - n - 1].netWorth : D.startBalance;
  drawLines($("c-nw"), {
    series: [{values: ms.map(m => m.netWorth), cls: "l1", name: "net worth"}],
    labels: ms.map((m, i) => m.info.label + (m.info.mo === 0 || i === 0 ? " " + String(m.info.y).slice(2) : "")),
    title: `Net worth at month end, ${first.info.long} to ${last.info.long}: from ${money(first.netWorth)} to ${money(last.netWorth)}, a change of ${money(last.netWorth - before)} over the period.`,
    tipTitle: i => ms[i].info.long, fmt: money
  });
  const t = h("table"); const hd = t.createTHead().insertRow();
  [["Month"], ["Saved", 1], ["Return", 1], ["Net worth", 1]].forEach(([c, num]) => hd.appendChild(h("th", num ? "num" : null, c)));
  const b = t.createTBody();
  ms.forEach(mo => { const prevNw = mo.m ? D.months[mo.m - 1].netWorth : D.startBalance; const r = b.insertRow(); [mo.info.long, money(mo.saved), money(mo.netWorth - prevNw - mo.saved), money(mo.netWorth)].forEach((v, i) => { const c = r.insertCell(); c.textContent = v; if (i) c.className = "num"; }); });
  $("t-nw").textContent = ""; $("t-nw").appendChild(t);
}

/* ---------- chart 3: budget vs actual ---------- */
function buildBudgetTable(){
  const latest = D.months[MONTHS - 1];
  $("budget-h").textContent = "Budget vs actual, " + latest.info.long;
  const cats = Object.keys(BUDGET_DEFAULTS);
  const tb = $("t-budget"); tb.textContent = "";
  cats.forEach(c => {
    const r = tb.insertRow(); r.dataset.cat = c;
    r.insertCell().textContent = c;
    const ci = r.insertCell(); ci.className = "num";
    const inp = document.createElement("input"); inp.type = "number"; inp.min = "0"; inp.step = "10"; inp.value = budgets[c]; inp.setAttribute("aria-label", "Budget for " + c + " in dollars");
    inp.addEventListener("input", () => { const v = parseFloat(inp.value); budgets[c] = isFinite(v) && v >= 0 ? v : 0; updateBudget(); });
    ci.appendChild(inp);
    const ca = r.insertCell(); ca.className = "num act";
    const cb = r.insertCell(); const ba = h("div", "ba"); ba.appendChild(h("i")); ba.appendChild(h("b")); ba.setAttribute("aria-hidden", "true"); cb.appendChild(ba);
    r.insertCell().className = "st";
  });
  updateBudget();
}
function updateBudget(){
  const latest = D.months[MONTHS - 1];
  let over = 0, totB = 0, totA = 0; const overNames = [];
  const rows = [...$("t-budget").rows];
  rows.forEach(r => {
    const c = r.dataset.cat, b = budgets[c], a = latest.cats[c] || 0;
    totB += b; totA += a;
    r.querySelector(".act").textContent = money(a);
    const bar = r.querySelector(".ba i"), mark = r.querySelector(".ba b");
    // the track runs to 150% of budget, so the budget line sits two thirds along
    const used = b > 0 ? Math.min(a / b, 1.5) : (a > 0 ? 1.5 : 0);
    bar.style.width = (used / 1.5 * 100).toFixed(1) + "%"; bar.classList.toggle("over", a > b);
    mark.style.left = "calc(66.7% - 1px)";
    const st = r.querySelector(".st"); st.textContent = "";
    if (a > b){ over++; overNames.push(c); st.appendChild(h("span", "flag over", "▲ Over by " + money(a - b))); }
    else st.appendChild(h("span", "flag ok", b ? "Under by " + money(b - a) + " (" + pct(a / b, 0) + " used)" : "No budget, nothing spent"));
  });
  $("budget-sum").textContent = `${over} of ${rows.length} categories over budget${over ? " (" + overNames.join(", ") + ")" : ""}. Total ${money(totA)} spent against ${money(totB)} budgeted.`;
}

/* ---------- subscriptions ---------- */
function renderSubs(){
  const tb = $("t-subs"); tb.textContent = "";
  D.recurring.forEach(s => {
    const r = tb.insertRow(); if (!s.active) r.className = "stopped";
    const c0 = r.insertCell(); c0.appendChild(document.createTextNode(s.merchant.toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase()))); c0.appendChild(h("span", "m", s.active ? "Still active" : "Stopped, no charge in the last 45 days"));
    r.insertCell().textContent = s.category;
    const c2 = r.insertCell(); c2.className = "num"; c2.textContent = s.count;
    const c3 = r.insertCell(); c3.className = "num"; c3.textContent = money2(s.monthly);
    const c4 = r.insertCell(); c4.className = "num"; c4.textContent = s.active ? money2(s.annual) : "—";
  });
  const subs = D.recurring.filter(s => s.active && s.category === "Subscriptions");
  const bills = D.recurring.filter(s => s.active && s.category !== "Subscriptions");
  const stopped = D.recurring.filter(s => !s.active);
  $("subs-sum").textContent = `${D.recurring.length} recurring charges found. ${subs.length} active subscriptions cost ${money2(subs.reduce((t, s) => t + s.annual, 0))} a year; ${bills.length} other active bills cost ${money(bills.reduce((t, s) => t + s.annual, 0))} a year; ${stopped.length} stopped.`;
  return {subs, annual: subs.reduce((t, s) => t + s.annual, 0)};
}

/* ---------- planner ---------- */
function projected(P, C, annual, months){ const i = annual / 12; const g = Math.pow(1 + i, months); return i === 0 ? P + C * months : P * g + C * (g - 1) / i; }
function monthsToTarget(P, C, annual, T){
  if (P >= T) return 0;
  const i = annual / 12;
  if (i === 0) return C > 0 ? Math.ceil((T - P) / C) : Infinity;
  const num = T * i + C, den = P * i + C;
  if (den <= 0 || num / den <= 0) return Infinity;
  const n = Math.log(num / den) / Math.log(1 + i);
  return isFinite(n) && n > 0 ? Math.ceil(n - 1e-9) : Infinity;
}
function fmtMonths(n){ if (n === 0) return "Already there"; if (!isFinite(n) || n > 1200) return "Not within 100 years"; const y = Math.floor(n / 12), m = n % 12; return (y ? y + (y === 1 ? " year" : " years") : "") + (y && m ? ", " : "") + (m ? m + (m === 1 ? " month" : " months") : ""); }
function num(id, fb){ const v = parseFloat($(id).value); return isFinite(v) ? v : fb; }
function updatePlanner(){
  const P = Math.max(0, num("p-start", 0)), C = Math.max(0, num("p-c", 0)), r = Math.min(30, Math.max(-20, num("p-r", 0))) / 100;
  const Y = Math.min(50, Math.max(1, Math.round(num("p-y", 10)))), T = Math.max(0, num("p-t", 0));
  const months = Y * 12;
  const bal = [], put = [], labels = [];
  for (let k = 0; k <= months; k++){ bal.push(projected(P, C, r, k)); put.push(P + C * k); labels.push(k % 12 === 0 ? (k / 12 === 0 ? "Now" : "Yr " + k / 12) : ""); }
  const end = bal[months], contributed = P + C * months, mt = monthsToTarget(P, C, r, T);
  const out = $("plan-out"); out.textContent = "";
  [["Balance after " + Y + (Y === 1 ? " year" : " years"), money(end)], ["Money put in", money(contributed)], ["Growth from returns", money(end - contributed)], ["Time to reach " + money(T), fmtMonths(mt)]].forEach(([l, v]) => { const d = h("div"); d.appendChild(h("p", "l", l)); d.appendChild(h("p", "v", v)); out.appendChild(d); });
  drawLines($("c-plan"), {
    series: [{values: bal, cls: "l1", name: "projected balance"}, {values: put, cls: "l2", name: "money put in"}],
    labels, zeroBase: true, refLine: T > 0 && T <= Math.max(end, contributed) * 1.0 ? T : null, refLabel: "Target " + compact(T),
    title: `Projected balance over ${Y} years: ${money(end)}, of which ${money(contributed)} is money put in. Target ${money(T)}: ${fmtMonths(mt)}.`,
    tipTitle: k => k === 0 ? "Now" : fmtMonths(k) + " from now", fmt: money
  });
  return {end, mt};
}

/* ---------- metric tiles (always the last 12 months) ---------- */
function renderMetrics(subInfo){
  const s = summarise(MONTHS - 12, MONTHS - 1);
  const tiles = [
    [pct(s.rate), "Savings rate, income minus spending over income"],
    [money(s.avg), "Average monthly spend"],
    [String(subInfo.subs.length), `Active subscriptions found by the detector, ${money2(subInfo.annual)} a year`],
    [pct(D.auto / D.total), `Of ${D.total.toLocaleString("en-US")} transactions categorized by the rules`]
  ];
  const box = $("metrics"); box.textContent = "";
  tiles.forEach(([v, l]) => { const m = h("div", "metric"); m.appendChild(h("p", "v", v)); m.appendChild(h("p", "l", l)); box.appendChild(m); });
  return {rate: s.rate, avg: s.avg};
}

/* ---------- wiring ---------- */
function renderPeriod(){
  const n = +$("period").value;
  const sum = renderKpis(n);
  drawMonthly(); tableMonthly(); drawCategories(sum); drawNetWorth();
}
function run(){
  let seed = Math.floor(num("seed", DEFAULT_SEED)); if (!(seed >= 1)) seed = DEFAULT_SEED; $("seed").value = seed;
  const t0 = performance.now();
  D = build(seed);
  renderPeriod();
  buildBudgetTable();
  const subInfo = renderSubs();
  const l12 = D.months.slice(MONTHS - 12);
  $("p-start").value = Math.round(D.months[MONTHS - 1].netWorth / 100) * 100;
  $("p-c").value = Math.max(0, Math.round(l12.reduce((t, m) => t + m.saved, 0) / 12 / 10) * 10);
  updatePlanner();
  const met = renderMetrics(subInfo);
  const unc = D.total - D.auto;
  $("status").textContent = `Seed ${seed}: generated ${D.total.toLocaleString("en-US")} transactions from ${MI[0].long} to ${MI[MONTHS - 1].long}. The rules categorized ${D.auto.toLocaleString("en-US")} (${pct(D.auto / D.total)}) and left ${unc} uncategorized. Done in ${Math.max(1, Math.round(performance.now() - t0))} ms.`;
  window.__results = {seed, transactions: D.total, autoShare: D.auto / D.total, uncategorised: unc, savingsRate12: met.rate, avgSpend12: met.avg, subscriptions: subInfo.subs.length, subscriptionsAnnual: subInfo.annual, recurring: D.recurring.length, netWorth: D.months[MONTHS - 1].netWorth};
}
$("run").addEventListener("click", run);
$("reset").addEventListener("click", () => { $("seed").value = DEFAULT_SEED; run(); });
$("period").addEventListener("change", renderPeriod);
["p-start", "p-c", "p-r", "p-y", "p-t"].forEach(id => $(id).addEventListener("input", updatePlanner));
$("code").textContent = detectRecurring.toString();

run();
let lastW = {};
const ro = new ResizeObserver(entries => {
  for (const e of entries){
    const w = Math.round(e.contentRect.width); if (lastW[e.target.id] === w) continue; lastW[e.target.id] = w;
    if (!D) continue;
    if (e.target.id === "c-month") drawMonthly();
    if (e.target.id === "c-nw") drawNetWorth();
    if (e.target.id === "c-plan") updatePlanner();
  }
});
["c-month", "c-nw", "c-plan"].forEach(id => ro.observe($(id)));
