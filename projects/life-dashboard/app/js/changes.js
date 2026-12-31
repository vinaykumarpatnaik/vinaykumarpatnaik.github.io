// The dashboard as small, separately editable pieces. The browser and the server both use this file,
// so they agree on what a change is, which changes are valid and what applying one does.
//
// Pieces ("items") are flat objects under a key such as "bill/abc12345" or "day/2027-05-18".
// A change is one of:
//   { k, v }     add an item, or replace it; v null removes it. Only for things with their own id.
//   { k, f, v }  set one field; v null clears it where the field can be absent.
import { AREAS, CURRENCIES, FIGURES, FIRST_YEAR, LAST_YEAR, VERSION, dueHabits, emptyState, isBlankDay, isDate, isMonth } from './core.js';
import { fail, obj, num, bool, one, text, date, month, arr, unique, MONEY, COUNT_MAX } from './schema.js';

export const SYNC = { opsPerChange: 100, changesPerPush: 50, messageBytes: 128 * 1024, items: 20000, itemBytes: 64 * 1024 };
const ID = /^[a-z0-9]{8,32}$/, areas = AREAS.map(([k]) => k);
const orNull = check => (v, p) => v === null ? null : check(v, p);
const amount = (v, p) => num(v, p, 1, MONEY), name = (v, p) => text(v, p);
const yes = (v, p) => v === true ? true : fail(p, 'must be true');
const days = (v, p) => { const list = unique(arr(v, p, 7, (d, q) => num(d, q, 0, 6)), p); return list.length ? [...list].sort() : fail(p, 'needs at least one day'); };
const goals = { water: (v, p) => num(v, p, 1, 30), sleep: (v, p) => num(v, p, 1, 16, false), move: (v, p) => num(v, p, 1, 600) };

// Things with their own id: every field is always present.
const THINGS = {
  habit: { name, days, start: date, end: orNull(date) },
  goal: { text: name, area: orNull((v, p) => one(v, p, areas)), done: bool, year: (v, p) => num(v, p, FIRST_YEAR, LAST_YEAR) },
  income: { name, amount, start: month, end: orNull(month) },
  bill: { name, amount, day: (v, p) => num(v, p, 1, 31), start: month, end: orNull(month) },
  later: { text: name },
  spend: { name, amount, date },
  saved: { amount, date },
};
// Everything else always exists, and an absent field means its starting value.
const FIXED = {
  settings: { ready: bool, name: (v, p) => text(v, p, 0), currency: (v, p) => one(v, p, CURRENCIES), ...goals },
  savings: { name: (v, p) => text(v, p, 0), target: (v, p) => num(v, p, 0, MONEY), monthly: (v, p) => num(v, p, 0, MONEY) },
  day: { water: (v, p) => num(v, p, 1, 60), sleep: (v, p) => num(v, p, 0.25, 24, false), move: (v, p) => num(v, p, 1, 1440), mood: (v, p) => num(v, p, 1, 5), energy: (v, p) => num(v, p, 1, 5), line: name, brought: yes, ...Object.fromEntries(Object.entries(FIGURES).map(([k, [, , min, max, whole]]) => [k, (v, p) => num(v, p, min, max, whole)])), 'goal/water': goals.water, 'goal/sleep': goals.sleep, 'goal/move': goals.move },
  wheel: Object.fromEntries(areas.map(a => [a, (v, p) => num(v, p, 1, 10)])),
};
const SUB = {
  bill: { paid: [isMonth, yes] },
  goal: { step: [s => ID.test(s), name], tick: [s => ID.test(s), yes], count: [s => s === 'now' || s === 'target', (v, p) => num(v, p, 1, COUNT_MAX)] },
  savings: { was: [isMonth, (v, p) => num(v, p, 0, MONEY)] },
  day: { due: [s => ID.test(s), yes], done: [s => ID.test(s), yes], task: [s => ID.test(s), name], tick: [s => ID.test(s), yes] },
};

export function kindOf(k) {
  if (k === 'settings' || k === 'savings') return k;
  const [, kind, rest] = typeof k === 'string' && k.length < 60 ? /^([a-z]+)\/([a-z0-9-]+)$/.exec(k) ?? [] : [];
  if (kind === 'day' ? isDate(rest) : kind === 'wheel' ? isMonth(rest) : Object.hasOwn(THINGS, kind ?? '') && ID.test(rest)) return kind;
  return fail('The change', 'is for something this app does not have');
}
export const isThing = kind => Object.hasOwn(THINGS, kind);
function fieldCheck(kind, f) {
  const own = isThing(kind) ? THINGS[kind] : FIXED[kind];
  if (typeof f !== 'string' || f.length > 60) return fail('The change', 'names no valid field');
  if (Object.hasOwn(own, f)) return { check: own[f], clearable: !isThing(kind) };
  const at = f.indexOf('/'), sub = SUB[kind] && Object.hasOwn(SUB[kind], f.slice(0, at)) ? SUB[kind][f.slice(0, at)] : null;
  if (!sub || !sub[0](f.slice(at + 1))) fail('The change', 'names no valid field');
  return { check: sub[1], clearable: true };
}
/** Returns a clean copy of one operation, or throws ImportError. */
export function checkOp(op) {
  obj(op, 'The change', ['k', 'v'], ['f']);
  const kind = kindOf(op.k), label = kind === 'spend' ? 'Spending' : kind[0].toUpperCase() + kind.slice(1);
  if (Object.hasOwn(op, 'f')) {
    const { check, clearable } = fieldCheck(kind, op.f);
    return { k: op.k, f: op.f, v: op.v === null && clearable ? null : check(op.v, `${label} ${op.f.split('/')[0]}`) };
  }
  if (!isThing(kind)) fail('The change', 'must name a field');
  if (op.v === null) return { k: op.k, v: null };
  if (typeof op.v !== 'object' || Array.isArray(op.v)) fail(label, 'must be an object');
  const v = {};
  for (const f of Object.keys(THINGS[kind])) { if (!Object.hasOwn(op.v, f)) fail(label, `is missing "${f}"`); v[f] = THINGS[kind][f](op.v[f], `${label} ${f}`); }
  const extra = Object.keys(op.v).filter(f => !Object.hasOwn(v, f));
  if (extra.length > 1100) fail(label, 'has too many fields');
  for (const f of extra) v[f] = fieldCheck(kind, f).check(op.v[f], `${label} ${f.split('/')[0]}`);
  return { k: op.k, v };
}
export function checkChange(c) {
  obj(c, 'The change', ['id', 'ops'], ['fill']);
  if (typeof c.id !== 'string' || !/^[a-z0-9]{16,40}$/.test(c.id)) fail('The change', 'has an invalid id');
  if (c.fill !== undefined && c.fill !== true) fail('The change', 'has an invalid mode');
  const ops = arr(c.ops, 'The change', SYNC.opsPerChange, checkOp);
  if (!ops.length) fail('The change', 'is empty');
  return { id: c.id, ops, ...(c.fill && { fill: true }) };
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/**
 * Applies one checked operation to the current item (undefined when absent).
 * Returns { item, from, to, note }: note is 'late' when the item was removed first, 'kept' when
 * a one-time move found newer data and left it alone, and null when nothing needed to change.
 */
export function applyOp(current, op, fill = false) {
  const thing = isThing(op.k.split('/')[0]);
  if (!('f' in op)) {
    if (op.v === null) return { item: undefined, from: current ?? null, to: null, note: current ? '' : null };
    if (same(current, op.v)) return { item: current, from: current, to: op.v, note: null };
    if (fill && current) return { item: current, from: current, to: op.v, note: 'kept' };
    return { item: op.v, from: current ?? null, to: op.v, note: '' };
  }
  if (!current && thing) return { item: undefined, from: null, to: op.v, note: 'late' };
  const from = current?.[op.f] ?? null;
  if (same(from, op.v)) return { item: current, from, to: op.v, note: null };
  if (fill && current && Object.hasOwn(current, op.f)) return { item: current, from, to: op.v, note: 'kept' };
  const item = { ...current };
  if (op.v === null && !(thing && Object.hasOwn(THINGS[op.k.split('/')[0]], op.f))) delete item[op.f]; else item[op.f] = op.v;
  if (!thing && !Object.keys(item).length) return { item: undefined, from, to: null, note: '' }; // an empty day takes no room
  return { item, from, to: op.v, note: '' };
}
export function applyAll(items, ops, fill) {
  for (const op of ops) { const { item } = applyOp(items.get(op.k), op, fill); if (item) items.set(op.k, item); else items.delete(op.k); }
}

/* ---------- between items and the state the screens use ---------- */
const LOGGED = ['water', 'sleep', 'move', 'mood', 'energy', 'line', 'brought'];
export function toItems(s) {
  const items = new Map();
  items.set('settings', { ready: s.ready, name: s.name, currency: s.currency, ...s.daily });
  items.set('savings', { name: s.money.savings.name, target: s.money.savings.target, monthly: s.money.savings.monthly, ...Object.fromEntries(Object.entries(s.money.savings.was).map(([m, v]) => ['was/' + m, v])) });
  const add = (kind, list, extra) => { for (const { id, ...rest } of list) items.set(`${kind}/${id}`, extra ? extra(rest) : rest); };
  add('habit', s.habits); add('income', s.money.income); add('later', s.later);
  add('goal', s.goals, ({ steps, count, ...rest }) => ({ ...rest, ...(count && { 'count/target': count.target, ...(count.now && { 'count/now': count.now }) }),
    ...Object.fromEntries(steps.flatMap(x => [['step/' + x.id, x.text], ...(x.done ? [['tick/' + x.id, true]] : [])])) }));
  add('bill', s.money.bills, ({ paid, ...rest }) => ({ ...rest, ...Object.fromEntries(paid.map(m => ['paid/' + m, true])) }));
  add('spend', s.money.spending); add('saved', s.money.savings.entries);
  for (const [key, d] of Object.entries(s.days)) {
    const o = {};
    for (const f of LOGGED) if (d[f]) o[f] = d[f];
    Object.assign(o, d.body);
    for (const f of ['water', 'sleep', 'move']) o['goal/' + f] = d.goal[f];
    for (const id of d.due) o['due/' + id] = true;
    for (const id of d.done) o['done/' + id] = true;
    for (const t of d.tasks) { o['task/' + t.id] = t.text; if (t.done) o['tick/' + t.id] = true; }
    items.set('day/' + key, o);
  }
  for (const [m, r] of Object.entries(s.wheel)) items.set('wheel/' + m, { ...r });
  return items;
}
export function fromItems(items) {
  const s = emptyState(), days = [];
  s.v = VERSION;
  for (const [k, o] of items) {
    const [kind, id] = k.split('/');
    if (k === 'settings') { for (const f of ['ready', 'name', 'currency']) if (f in o) s[f] = o[f]; for (const f of ['water', 'sleep', 'move']) if (f in o) s.daily[f] = o[f]; }
    else if (k === 'savings') { for (const f of ['name', 'target', 'monthly']) if (f in o) s.money.savings[f] = o[f]; s.money.savings.was = Object.fromEntries(sub(o, 'was')); }
    else if (kind === 'bill') {
      const { name, amount, day, start, end } = o;
      s.money.bills.push({ id, name, amount, day, start, end, paid: sub(o, 'paid').map(([m]) => m).sort() });
    }
    else if (kind === 'goal') {
      const { text, area, done, year } = o;
      s.goals.push({ id, text, area, done, year, steps: tasksOf(o, 'step'), count: o['count/target'] ? { now: o['count/now'] ?? 0, target: o['count/target'] } : null });
    }
    else if (kind === 'day') days.push([id, o]);
    else if (kind === 'wheel') { if (Object.keys(o).length) s.wheel[id] = Object.fromEntries(areas.filter(a => a in o).map(a => [a, o[a]])); }
    // A kind this version does not know, from a newer one on another device, is kept by the store and left off the screen.
    else ({ habit: s.habits, later: s.later, income: s.money.income, spend: s.money.spending, saved: s.money.savings.entries })[kind]?.push({ id, ...o });
  }
  const order = new Map(s.habits.map((h, i) => [h.id, i])), byHabit = list => list.map(([id]) => id).sort((a, b) => (order.get(a) ?? 1e6) - (order.get(b) ?? 1e6) || (a < b ? -1 : 1));
  for (const [key, o] of days.sort(([a], [b]) => a < b ? -1 : 1)) {
    const planned = Object.keys(o).some(f => f.startsWith('goal/') || f.startsWith('due/'));
    const d = {
      tasks: tasksOf(o, 'task'),
      due: planned ? byHabit(sub(o, 'due')) : dueHabits(s, key), done: byHabit(sub(o, 'done')),
      water: o.water ?? 0, sleep: o.sleep ?? 0, move: o.move ?? 0, mood: o.mood ?? 0, energy: o.energy ?? 0, line: o.line ?? '', body: Object.fromEntries(Object.keys(FIGURES).filter(f => f in o).map(f => [f, o[f]])), brought: o.brought === true,
      goal: { water: o['goal/water'] ?? s.daily.water, sleep: o['goal/sleep'] ?? s.daily.sleep, move: o['goal/move'] ?? s.daily.move },
    };
    if (!isBlankDay(d)) s.days[key] = d;
  }
  return s;
}
const sub = (o, name) => Object.entries(o).filter(([f]) => f.startsWith(name + '/')).map(([f, v]) => [f.slice(name.length + 1), v]);

const tasksOf = (o, name) => sub(o, name).sort(([a], [b]) => a < b ? -1 : 1).map(([id, t]) => ({ id, text: t, done: o['tick/' + id] === true }));

/** The operations that turn one set of items into another, field by field. Removals come first, so a full store has room for what follows. */
export function diff(a, b) {
  const ops = [];
  for (const [k, o] of a) if (!b.has(k)) { if (isThing(k.split('/')[0])) ops.push({ k, v: null }); else for (const f of Object.keys(o)) ops.push({ k, f, v: null }); }
  for (const [k, o] of b) {
    const old = a.get(k), thing = isThing(k.split('/')[0]);
    if (!old && thing) { ops.push({ k, v: o }); continue; }
    for (const f of Object.keys(o)) if (!same(old?.[f], o[f])) ops.push({ k, f, v: o[f] });
    for (const f of Object.keys(old ?? {})) if (!Object.hasOwn(o, f)) ops.push({ k, f, v: null });
  }
  return ops;
}
/** Copies of habits, goals and the savings plan kept for earlier days and months. The changes themselves are in the history, so these are not listed again. */
export const isBookkeeping = op => 'f' in op && (op.k === 'savings' ? op.f.startsWith('was/') : op.k.startsWith('day/') && /^(goal|due)\/|^brought$/.test(op.f));
