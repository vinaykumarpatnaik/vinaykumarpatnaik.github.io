// Pure rules: dates, streaks, score and money. No browser APIs, so Node can test it.
import { now } from './clock.js';

export const VERSION = 5;
export const MOOD = ['Rough', 'Low', 'Okay', 'Good', 'Great'], ENERGY = ['Empty', 'Low', 'Steady', 'Good', 'Full'];
export const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const AREAS = [
  ['home', 'Home'], ['body', 'Body'], ['mind', 'Mind'], ['money', 'Money'],
  ['work', 'Work'], ['love', 'Love'], ['family', 'Family'], ['fun', 'Fun'],
];
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'JPY', 'CNY', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'MXN', 'BRL', 'ZAR', 'AED', 'PHP', 'KRW'];
export const WEIGHTS = { tasks: 30, habits: 30, water: 10, sleep: 15, move: 15 };
export const PARTS = Object.keys(WEIGHTS);

/* ---------- dates: 'YYYY-MM-DD' and 'YYYY-MM' strings ----------
   "Today" is read from the local clock. All other arithmetic is on calendar
   numbers in UTC, where every day is 24 hours, so clock changes cannot shift it. */
const p2 = n => String(n).padStart(2, '0');
export const todayKey = (d = now()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const utc = key => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUtc = ms => new Date(ms).toISOString().slice(0, 10);
export const addDays = (key, n) => fromUtc(utc(key) + n * 864e5);
export const dayDiff = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const weekday = key => new Date(utc(key)).getUTCDay();
export const monthOf = key => key.slice(0, 7);
export const daysInMonth = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
export const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${p2(t % 12 + 1)}`; };
export const dateIn = (ym, day) => `${ym}-${p2(Math.min(day, daysInMonth(ym)))}`;
export const yearOf = key => Number(key.slice(0, 4));
export const FIRST_YEAR = 2020, LAST_YEAR = 2090;
export const yearStart = y => `${y}-01-01`;
export const yearEnd = y => `${y}-12-31`;
export const daysInYear = y => dayDiff(yearStart(y), yearEnd(y)) + 1;
/** The year goals are made for: in December that is already the next one. */
export const planningYear = today => yearOf(today) + (today.slice(5, 7) === '12' ? 1 : 0);
export const isDate = s => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) && !Number.isNaN(utc(s)) && fromUtc(utc(s)) === s;
export const isMonth = s => typeof s === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(s);
export const formatDate = (key, opts = { weekday: 'long', month: 'long', day: 'numeric' }, locale) =>
  new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(new Date(utc(key)));
export const formatMonth = (ym, opts = { month: 'long', year: 'numeric' }, locale) => formatDate(ym + '-01', opts, locale);

/* ---------- habits ---------- */
export const habitRuns = (habit, key) => key >= habit.start && (!habit.end || key < habit.end) && habit.days.includes(weekday(key));
export const dueHabits = (state, key) => state.habits.filter(h => habitRuns(h, key)).map(h => h.id);

// Scheduled days done in a row. Today still open does not break a streak; days off are skipped.
export function streak(state, habit, today) {
  let n = 0;
  for (let key = today; key >= habit.start; key = addDays(key, -1)) {
    const rec = state.days[key];
    const due = rec ? rec.due.includes(habit.id) : habitRuns(habit, key);
    if (!due) continue;
    if (rec && rec.done.includes(habit.id)) n++;
    else if (key !== today) break;
  }
  return n;
}

/* ---------- days and score ---------- */
/** Numbers kept beside the score: they are shown and charted, and never earn points. [name, unit, smallest, largest, whole numbers only] */
export const FIGURES = { steps: ['Steps', '', 1, 200000, true], weight: ['Weight', 'lb', 40, 1000, false], fat: ['Body fat', '%', 2, 80, false], protein: ['Protein', 'g', 1, 1000, true], kcal: ['Calories', 'kcal', 1, 20000, true], rhr: ['Resting heart', 'bpm', 25, 220, true] };
export const newDay = (state, key) => ({ tasks: [], due: dueHabits(state, key), done: [], water: 0, sleep: 0, move: 0, mood: 0, energy: 0, line: '', body: {}, brought: false, goal: { ...state.daily } });
export const isBlankDay = d => !d.tasks.length && !d.done.length && !d.water && !d.sleep && !d.move && !d.mood && !d.energy && !d.line && !Object.keys(d.body).length;

// Each part earns weight x progress. With no habits due, their points leave the total
// and the rest is scaled back up to 100. A day brought in from elsewhere counts only what was
// measured: nobody could have written tasks here before the dashboard existed.
export function scoreDay(day) {
  const ratio = (v, goal) => Math.min(1, Math.max(0, v / goal));
  const ticked = day.due.filter(id => day.done.includes(id)).length;
  const tasksDone = day.tasks.filter(t => t.done).length;
  const raw = {
    tasks: day.tasks.length ? tasksDone / day.tasks.length : day.brought ? null : 0,
    habits: day.due.length ? ticked / day.due.length : null,
    ...Object.fromEntries(['water', 'sleep', 'move'].map(k => [k, day.brought && !day[k] ? null : ratio(day[k], day.goal[k])])),
  };
  const possible = PARTS.reduce((s, k) => s + (raw[k] === null ? 0 : WEIGHTS[k]), 0);
  const parts = {};
  let total = 0;
  for (const k of PARTS) {
    if (raw[k] === null) { parts[k] = { progress: null, points: 0, max: 0 }; continue; }
    const max = WEIGHTS[k] * 100 / possible, points = max * raw[k];
    parts[k] = { progress: raw[k], points, max };
    total += points;
  }
  return { total: Math.round(total + 1e-9), parts, counted: possible > 0 };
}
export const scoreOf = (state, key) => state.days[key] ? scoreDay(state.days[key]).total : null;
export const level = pct => Math.min(5, Math.floor(pct / 20) + 1); // 1..5

/* ---------- money: whole hundredths, never fractions ---------- */
export const activeIn = (list, ym) => list.filter(i => i.start <= ym && (!i.end || i.end >= ym));
const sum = (list, f = x => x.amount) => list.reduce((s, x) => s + f(x), 0);

// The plan can change; months before the change keep the one they had. `was` holds, for each such month, the plan up to and including it.
export function planIn(savings, ym) {
  const until = Object.keys(savings.was).filter(m => m >= ym).sort()[0];
  return until ? savings.was[until] : savings.monthly;
}
export function setPlan(savings, monthly, ym) {
  if (monthly === savings.monthly) return;
  const before = addMonths(ym, -1);
  savings.was[before] ??= planIn(savings, before);
  savings.monthly = monthly;
}

export function monthSummary(state, ym, today) {
  const { money } = state, now = monthOf(today);
  const income = sum(activeIn(money.income, ym));
  const list = activeIn(money.bills, ym);
  const bills = sum(list), paid = sum(list.filter(b => b.paid.includes(ym)));
  const savings = planIn(money.savings, ym);
  const spent = sum(money.spending.filter(s => monthOf(s.date) === ym));
  const left = income - bills - savings - spent;
  const phase = ym < now ? 'past' : ym > now ? 'future' : 'now';
  const total = daysInMonth(ym);
  const daysLeft = phase === 'past' ? 0 : phase === 'future' ? total : total - Number(today.slice(8)) + 1; // counts today
  return {
    income, bills, paid, savings, spent, left, phase, daysLeft,
    perDay: left > 0 && daysLeft ? Math.floor(left / daysLeft) : 0,
    over: left < 0 ? -left : 0,
    ready: income > 0 || bills > 0 || spent > 0 || savings > 0,
  };
}
export function billStatus(bill, ym, today) {
  const due = dateIn(ym, bill.day);
  if (bill.paid.includes(ym)) return { due, status: 'paid', days: 0 };
  const days = dayDiff(today, due);
  return { due, status: days < 0 ? 'late' : days === 0 ? 'today' : 'due', days };
}
export const savedTotal = state => sum(state.money.savings.entries);

// Repeating items keep their past: an edit or removal applies from month `ym` onward.
export function endItem(list, id, ym) {
  return list.flatMap(i => i.id !== id ? [i] : i.start >= ym ? [] : [{ ...i, end: addMonths(ym, -1) }]);
}
// Two devices that edit the same item in the same month name the new part alike, so they meet in one item instead of two.
const laterId = (id, ym) => (id.length === 25 ? id.slice(0, 19) : id.slice(0, 26)) + ym.replace('-', '');
export function editItem(list, id, ym, changes, freshId) {
  return list.flatMap(i => {
    if (i.id !== id) return [i];
    if (i.start >= ym) return [{ ...i, ...changes }];
    const name = laterId(id, ym), next = { ...i, ...changes, id: list.some(x => x.id === name) ? freshId : name, start: ym };
    const old = { ...i, end: addMonths(ym, -1) };
    if (i.paid) { next.paid = i.paid.filter(m => m >= ym); old.paid = i.paid.filter(m => m < ym); }
    return [old, next];
  });
}

const MAX_MONEY = 1e11; // one billion, in hundredths
// "1,234.50", "$12", "12,50" and "1.234,50" -> hundredths; null when it is not an amount.
export function parseMoney(text) {
  let s = String(text).trim().replace(/[\s\u00a0'’]/g, '').replace(/^(?:[A-Z]{3}(?=[\d.,])|[A-Z]{0,2}\p{Sc})|(?<=\d)(?:[A-Z]{3}|\p{Sc})$/giu, '');
  if (!/^\d[\d.,]*$|^[.,]\d{1,2}$/.test(s)) return null;
  const dec = s.match(/[.,](\d{1,2})$/);
  const whole = dec ? s.slice(0, dec.index) : s;
  if (dec && whole.includes(s[dec.index])) return null; // one mark cannot be both
  if (whole && !/^\d+$|^\d{1,3}(,\d{2,3})+$|^\d{1,3}(\.\d{3})+$/.test(whole)) return null;
  const v = Number(whole.replace(/[.,]/g, '') || 0) * 100 + (dec ? Number(dec[1].padEnd(2, '0')) : 0);
  return Number.isSafeInteger(v) && v <= MAX_MONEY ? v : null;
}
export const fractionDigits = currency => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
export function formatMoney(value, currency, { trim = false, locale } = {}) {
  const digits = fractionDigits(currency);
  const v = digits === 0 ? Math.trunc(value / 100) : value / 100;
  const d = digits === 0 || (trim && value % 100 === 0) ? 0 : digits;
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
}

/* ---------- years ---------- */
/** The years worth showing: from the first one with anything in it to next year. */
export function yearRange(state, today) {
  const here = yearOf(today), m = state.money;
  const used = [...Object.keys(state.days), ...Object.keys(state.wheel), ...m.spending.map(x => x.date), ...m.savings.entries.map(x => x.date)].map(yearOf).concat(state.goals.map(g => g.year));
  return { first: used.reduce((a, b) => Math.min(a, b), here), last: used.reduce((a, b) => Math.max(a, b), here + 1) };
}
export const goalsIn = (state, y) => state.goals.filter(g => g.year === y);
/** How far a goal is, 0 to 1. A number to reach comes first, then its steps. Neither: it is done or it is not. */
export function goalProgress(g) {
  if (g.done) return 1;
  if (g.count) return Math.min(1, g.count.now / g.count.target);
  return g.steps.length ? g.steps.filter(x => x.done).length / g.steps.length : 0;
}
export const goalsProgress = list => list.length ? list.reduce((a, g) => a + goalProgress(g), 0) / list.length : 0;
/** The share of a year that has gone, counting today as gone. */
export const yearGone = (y, today) => Math.min(1, Math.max(0, (dayDiff(yearStart(y), today) + 1) / daysInYear(y)));
/** Months until a savings target at a monthly amount; null when it is never reached. */
export const monthsToSave = (need, monthly) => need <= 0 ? 0 : monthly > 0 ? Math.ceil(need / monthly) : null;
/** Spending in one month, grouped by what it was for, largest first. */
export function spendingBy(state, ym) {
  const by = new Map();
  for (const x of state.money.spending) if (monthOf(x.date) === ym) { const k = x.name.toLowerCase(), o = by.get(k) ?? { name: x.name, amount: 0, times: 0 }; o.amount += x.amount; o.times++; by.set(k, o); }
  return [...by.values()].sort((a, b) => b.amount - a.amount);
}

/* ---------- life wheel ---------- */
export function wheelStats(ratings) {
  const rated = AREAS.map(([k]) => [k, ratings?.[k] || 0]).filter(([, v]) => v > 0);
  if (!rated.length) return { count: 0, average: null, lowest: [] };
  const vals = rated.map(([, v]) => v), min = Math.min(...vals), max = Math.max(...vals);
  return {
    count: rated.length,
    average: vals.reduce((a, b) => a + b, 0) / vals.length,
    lowest: rated.length > 1 && min < max ? rated.filter(([, v]) => v === min).map(([k]) => k) : [],
  };
}

export const emptyState = () => ({
  v: VERSION, ready: false, name: '', currency: 'USD',
  daily: { water: 8, sleep: 8, move: 30 },
  habits: [], goals: [], later: [], days: {},
  money: { income: [], bills: [], spending: [], savings: { name: '', target: 0, monthly: 0, was: {}, entries: [] } },
  wheel: {},
});
