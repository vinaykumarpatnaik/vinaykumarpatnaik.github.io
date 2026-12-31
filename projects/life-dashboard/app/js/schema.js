// Strict checks for anything that enters the app: backups, setup JSON and saved data.
// Unknown fields, wrong types and out-of-range values are refused, never repaired.
import { VERSION, AREAS, CURRENCIES, DAY_NAMES, FIGURES, FIRST_YEAR, LAST_YEAR, isDate, isMonth } from './core.js';

// Room for as many years as the server's own store can hold, so every backup can be restored.
export const MAX_BYTES = 24 * 1024 * 1024;
export const LIMITS = { name: 80, habits: 1000, goals: 20000, items: 2000, spending: 20000, entries: 5000, days: 10000, tasks: 500, months: 600, steps: 500, later: 20000 };
// What the screens let a person add. Two devices, or an Undo, can go a little over, and a backup must still open.
export const SCREEN = { steps: 100, later: 500, goals: 1000 };
const areaKeys = AREAS.map(([k]) => k);

export class ImportError extends Error {}
export const fail = (path, need) => { throw new ImportError(`${path || 'The file'} ${need}`); };

export function obj(v, path, required, optional = []) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) fail(path, 'must be an object');
  for (const k of Object.keys(v)) if (!required.includes(k) && !optional.includes(k)) fail(path, `has an unknown field "${k.slice(0, 40)}"`);
  for (const k of required) if (!Object.hasOwn(v, k)) fail(path, `is missing "${k}"`);
  return v;
}
function map(v, path, max, okKey, each) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) fail(path, 'must be an object');
  const keys = Object.keys(v);
  if (keys.length > max) fail(path, `has more than ${max} entries`);
  return Object.fromEntries(keys.map(k => { if (!okKey(k)) fail(path, `has an invalid date "${k.slice(0, 40)}"`); return [k, each(v[k], `${path} ${k}`)]; }));
}
export function arr(v, path, max, each) {
  if (!Array.isArray(v)) fail(path, 'must be a list');
  if (v.length > max) fail(path, `has more than ${max} entries`);
  return v.map((x, i) => each(x, `${path} ${i + 1}`));
}
export const num = (v, path, min, max, whole = true) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || (whole && !Number.isInteger(v)) || v < min || v > max) fail(path, `must be a ${whole ? 'whole ' : ''}number from ${min} to ${max}`);
  return v;
};
export const bool = (v, path) => typeof v === 'boolean' ? v : fail(path, 'must be true or false');
export const one = (v, path, list) => list.includes(v) ? v : fail(path, `must be one of: ${list.join(', ')}`);
export const cleanText = s => s.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b\u2060\ufeff\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
export const text = (v, path, min = 1) => {
  if (typeof v !== 'string') fail(path, 'must be text');
  if (v.length > LIMITS.name) fail(path, `must be ${LIMITS.name} characters or fewer`);
  const s = cleanText(v);
  if (s.length < min) fail(path, 'must not be empty');
  return s;
};
const id = (v, path) => typeof v === 'string' && /^[a-z0-9]{8,32}$/.test(v) ? v : fail(path, 'has an invalid id');
export const date = (v, path) => isDate(v) ? v : fail(path, 'must be a real date like 2027-01-31');
export const month = (v, path) => isMonth(v) ? v : fail(path, 'must be a month like 2027-01');
export const unique = (list, path) => new Set(list).size === list.length ? list : fail(path, 'has a repeated entry');
const uniqueIds = (list, path) => { unique(list.map(x => x.id), path); return list; };
export const MONEY = 1e11, COUNT_MAX = 1e6;

const daily = (v, p) => { obj(v, p, ['water', 'sleep', 'move']); return { water: num(v.water, p + ' water', 1, 30), sleep: num(v.sleep, p + ' sleep', 1, 16, false), move: num(v.move, p + ' movement', 1, 600) }; };
const ids = (v, p) => unique(arr(v, p, LIMITS.habits, id), p);

// Version 1 had no task ids, and version 2 held one year, 2027. Anything malformed is left as it is, for the strict checks below to refuse.
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
function upgrade(v) {
  return addFigures(addYearTools(addYears(addTaskIds(v))));
}
// Version 4 had no numbers beside the score.
function addFigures(v) {
  if (v?.v !== 4 || !isObject(v.days)) return v;
  return { ...v, v: VERSION, days: Object.fromEntries(Object.entries(v.days).map(([k, d]) => [k, isObject(d) ? { body: {}, brought: false, ...d } : d])) };
}
const figures = (v, p) => { obj(v, p, [], Object.keys(FIGURES)); return Object.fromEntries(Object.entries(v).map(([k, x]) => { const [name, , min, max, whole] = FIGURES[k]; return [k, num(x, `${p} ${name.toLowerCase()}`, min, max, whole)]; })); };
// Version 3 had no name, mood, notes for later, or steps under a goal.
function addYearTools(v) {
  if (v?.v !== 3 || !Array.isArray(v.goals) || !isObject(v.days)) return v;
  const days = Object.fromEntries(Object.entries(v.days).map(([k, d]) => [k, isObject(d) ? { mood: 0, energy: 0, line: '', ...d } : d]));
  return { ...v, v: 4, name: '', later: [], days, goals: v.goals.map(g => isObject(g) ? { steps: [], count: null, ...g } : g) };
}
function addYears(next) {
  if (next?.v !== 2 || !Array.isArray(next.goals) || !isObject(next.money?.savings)) return next;
  return { ...next, v: 3, money: { ...next.money, savings: { ...next.money.savings, was: {} } }, goals: next.goals.map(g => isObject(g) ? { ...g, year: 2027 } : g) };
}
function addTaskIds(v) {
  if (v?.v !== 1 || !isObject(v.days)) return v;
  const days = Object.entries(v.days).map(([key, d]) => [key, Array.isArray(d?.tasks) ? { ...d, tasks: d.tasks.map((t, i) => isObject(t) ? { ...t, id: `task${key.replace(/\D/g, '')}${i}` } : t) } : d]);
  return { ...v, v: 2, days: Object.fromEntries(days) };
}

export function validateState(raw) {
  const v = upgrade(raw);
  obj(v, 'The backup', ['v', 'ready', 'name', 'currency', 'daily', 'habits', 'goals', 'later', 'days', 'money', 'wheel']);
  if (v.v !== VERSION) fail('The backup', `is version ${String(v.v).slice(0, 10)}; this app reads version ${VERSION}`);
  const item = extra => (x, p) => {
    obj(x, p, ['id', 'name', 'amount', 'start', 'end', ...extra]);
    const out = { id: id(x.id, p), name: text(x.name, p + ' name'), amount: num(x.amount, p + ' amount', 1, MONEY), start: month(x.start, p + ' start'), end: x.end === null ? null : month(x.end, p + ' end') };
    if (out.end && out.end < out.start) fail(p, 'ends before it starts');
    if (extra.length) { out.day = num(x.day, p + ' due day', 1, 31); out.paid = unique(arr(x.paid, p + ' paid months', LIMITS.months, month), p + ' paid months'); }
    return out;
  };
  const list = (l, path, max) => uniqueIds(arr(l, path, max, (t, q) => { obj(t, q, ['id', 'text', 'done']); return { id: id(t.id, q), text: text(t.text, q), done: bool(t.done, q + ' done') }; }), path + 's');
  const m = obj(v.money, 'Money', ['income', 'bills', 'spending', 'savings']);
  const s = obj(m.savings, 'Savings', ['name', 'target', 'monthly', 'was', 'entries']);
  return {
    v: VERSION, ready: bool(v.ready, 'Ready'), name: text(v.name, 'Name', 0), currency: one(v.currency, 'Currency', CURRENCIES), daily: daily(v.daily, 'Daily goals'),
    habits: uniqueIds(arr(v.habits, 'Habit', LIMITS.habits, (x, p) => {
      obj(x, p, ['id', 'name', 'days', 'start', 'end']);
      const days = unique(arr(x.days, p + ' days', 7, (d, q) => num(d, q, 0, 6)), p + ' days');
      if (!days.length) fail(p, 'needs at least one day');
      return { id: id(x.id, p), name: text(x.name, p + ' name'), days, start: date(x.start, p + ' start'), end: x.end === null ? null : date(x.end, p + ' end') };
    }), 'Habits'),
    goals: uniqueIds(arr(v.goals, 'Goal', LIMITS.goals, (x, p) => { obj(x, p, ['id', 'text', 'area', 'done', 'year', 'steps', 'count']); return { id: id(x.id, p), text: text(x.text, p + ' text'), area: x.area === null ? null : one(x.area, p + ' area', areaKeys), done: bool(x.done, p + ' done'), year: num(x.year, p + ' year', FIRST_YEAR, LAST_YEAR), steps: list(x.steps, p + ' step', LIMITS.steps), count: x.count === null ? null : (obj(x.count, p + ' number', ['now', 'target']), { now: num(x.count.now, p + ' number', 0, COUNT_MAX), target: num(x.count.target, p + ' target', 1, COUNT_MAX) }) }; }), 'Goals'),
    later: uniqueIds(arr(v.later, 'Note', LIMITS.later, (x, p) => { obj(x, p, ['id', 'text']); return { id: id(x.id, p), text: text(x.text, p) }; }), 'Notes'),
    days: map(v.days, 'Days', LIMITS.days, isDate, (x, p) => {
      obj(x, p, ['tasks', 'due', 'done', 'water', 'sleep', 'move', 'mood', 'energy', 'line', 'body', 'brought', 'goal']);
      return {
        tasks: list(x.tasks, p + ' task', LIMITS.tasks),
        due: ids(x.due, p + ' habits due'), done: ids(x.done, p + ' habits done'),
        water: num(x.water, p + ' water', 0, 60), sleep: num(x.sleep, p + ' sleep', 0, 24, false), move: num(x.move, p + ' movement', 0, 1440), mood: num(x.mood, p + ' mood', 0, 5), energy: num(x.energy, p + ' energy', 0, 5), line: text(x.line, p + ' line', 0), body: figures(x.body, p), brought: bool(x.brought, p + ' brought in'), goal: daily(x.goal, p + ' goals'),
      };
    }),
    money: {
      income: uniqueIds(arr(m.income, 'Income', LIMITS.items, item([])), 'Income'),
      bills: uniqueIds(arr(m.bills, 'Bill', LIMITS.items, item(['day', 'paid'])), 'Bills'),
      spending: uniqueIds(arr(m.spending, 'Spending', LIMITS.spending, (x, p) => { obj(x, p, ['id', 'name', 'amount', 'date']); return { id: id(x.id, p), name: text(x.name, p + ' name'), amount: num(x.amount, p + ' amount', 1, MONEY), date: date(x.date, p + ' date') }; }), 'Spending'),
      savings: {
        name: text(s.name, 'Savings name', 0), target: num(s.target, 'Savings target', 0, MONEY), monthly: num(s.monthly, 'Monthly savings', 0, MONEY),
        was: map(s.was, 'Earlier savings plan', LIMITS.months, isMonth, (x, p) => num(x, p, 0, MONEY)),
        entries: uniqueIds(arr(s.entries, 'Savings entry', LIMITS.entries, (x, p) => { obj(x, p, ['id', 'amount', 'date']); return { id: id(x.id, p), amount: num(x.amount, p + ' amount', 1, MONEY), date: date(x.date, p + ' date') }; }), 'Savings entries'),
      },
    },
    wheel: map(v.wheel, 'Life wheel', LIMITS.months, isMonth, (x, p) => { obj(x, p, [], areaKeys); return Object.fromEntries(Object.keys(x).map(k => [k, num(x[k], `${p} ${k}`, 1, 10)])); }),
  };
}

const cents = (v, p, min) => { num(v, p, min, MONEY / 100, false); return Math.max(min ? 1 : 0, Math.round(v * 100)); };
export function validateSetup(v) {
  obj(v, 'The setup', ['kind', 'v'], ['currency', 'habits', 'goals', 'daily', 'income', 'bills', 'savings']);
  if (v.v !== 1) fail('The setup', 'must be version 1');
  const out = {};
  if (v.currency !== undefined) out.currency = one(v.currency, 'Currency', CURRENCIES);
  if (v.daily !== undefined) out.daily = daily(v.daily, 'Daily goals');
  out.habits = arr(v.habits ?? [], 'Habit', 12, (x, p) => {
    obj(x, p, ['name'], ['days']);
    const days = unique(arr(x.days ?? DAY_NAMES, p + ' days', 7, (d, q) => DAY_NAMES.indexOf(one(d, q, DAY_NAMES))), p + ' days');
    if (!days.length) fail(p, 'needs at least one day');
    return { name: text(x.name, p + ' name'), days: days.sort() };
  });
  out.goals = arr(v.goals ?? [], 'Goal', 20, (x, p) => { obj(x, p, ['text'], ['area', 'steps']); return { text: text(x.text, p + ' text'), area: x.area == null ? null : one(x.area, p + ' area', areaKeys), steps: arr(x.steps ?? [], p + ' step', 12, (t, q) => text(t, q)) }; });
  out.income = arr(v.income ?? [], 'Income', 20, (x, p) => { obj(x, p, ['name', 'amount']); return { name: text(x.name, p + ' name'), amount: cents(x.amount, p + ' amount', 0.01) }; });
  out.bills = arr(v.bills ?? [], 'Bill', 50, (x, p) => { obj(x, p, ['name', 'amount', 'day']); return { name: text(x.name, p + ' name'), amount: cents(x.amount, p + ' amount', 0.01), day: num(x.day, p + ' due day', 1, 31) }; });
  if (v.savings !== undefined) { obj(v.savings, 'Savings', ['name', 'target', 'monthly']); out.savings = { name: text(v.savings.name, 'Savings name', 0), target: cents(v.savings.target, 'Savings target', 0), monthly: cents(v.savings.monthly, 'Monthly savings', 0) }; }
  return out;
}

/** Days measured somewhere else, such as a watch or another log. Only numbers, and only for real dates. */
export function validateDays(v) {
  obj(v, 'The file', ['kind', 'v', 'days'], ['name']);
  if (v.v !== 1) fail('The file', 'must be version 1');
  const days = map(v.days, 'Days', LIMITS.days, isDate, (x, p) => {
    const { water, sleep, move, ...rest } = obj(x, p, [], ['water', 'sleep', 'move', ...Object.keys(FIGURES)]), out = { body: figures(rest, p) };
    if (water !== undefined) out.water = num(water, p + ' water', 1, 60);
    if (sleep !== undefined) out.sleep = num(sleep, p + ' sleep', 0.25, 24, false);
    if (move !== undefined) out.move = num(move, p + ' movement', 1, 1440);
    return out;
  });
  if (!Object.keys(days).length) fail('The file', 'holds no days');
  return { name: v.name === undefined ? '' : text(v.name, 'Name', 0), days };
}

export function parseImport(raw) {
  if (new TextEncoder().encode(raw).length > MAX_BYTES) fail('The file', `is over ${MAX_BYTES / 1024 / 1024} MB`);
  const body = raw.trim().replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```$/, '');
  if (!body) fail('Nothing to import:', 'choose a file or paste the JSON first');
  let v;
  try { v = JSON.parse(body); } catch { fail('This', 'is not valid JSON. Copy the whole block, from { to }'); }
  // The first version of the app named its files after 2027. Those still open.
  const kind = typeof v?.kind === 'string' ? v.kind.replace(/^life-2027-/, 'life-dashboard-') : '';
  if (kind === 'life-dashboard-days') return { kind: 'days', data: validateDays(v) };
  if (kind === 'life-dashboard-setup') return { kind: 'setup', data: validateSetup(v) };
  if (kind === 'life-dashboard-backup') { obj(v, 'The backup', ['kind', 'saved', 'data']); date(v.saved, 'Backup date'); return { kind: 'backup', saved: v.saved, data: validateState(v.data) }; }
  return fail('This', 'is not a backup, a setup or a file of days made for this dashboard');
}
