// What this browser knows: the last copy confirmed by the server, plus changes still waiting to be sent.
// The screens see both together. A waiting change is only let go once the server confirms it.
import { editItem, emptyState, monthOf, setPlan, todayKey, dueHabits, newDay, isBlankDay } from './core.js';
import { ImportError, validateState } from './schema.js';
import { SYNC, applyAll, applyOp, checkChange, checkOp, diff, fromItems, isBookkeeping, isThing, toItems } from './changes.js';
import * as storage from './storage.js';

// Storage keys. All but the first two belong to one account each, so two people on one browser never touch each other's.
const LAST = '-account', DEVICE = '-device', epochKey = () => '-epoch:' + account, movingKey = () => '-moving:' + account, rescueKey = id => `-rescue:${account}:${id}`;
// Changes made by an earlier version wait under an older name. They are read and sent, but nothing new is written there,
// because a tab still open on that version would set aside the kinds of change it does not know.
const baseKey = () => '-base:' + account, queueKey = id => `-queue5:${account}:${id}`, olderQueues = id => [`-queue:${account}:${id}`, `-queue4:${account}:${id}`], heldKey = id => `-held:${account}:${id}`;

let account = null, base = new Map(), epoch = null, rev = 0, queue = [], held = [], items = new Map(), state = emptyState(), blocked = false;
const listeners = new Set(), waiting = new Set();
export const get = () => state;
export const isOpen = () => account !== null;
export const isKnown = () => epoch !== null; // has been in touch with the server at least once
export const getBlocked = () => blocked;
// Even without a stored copy, the server is told which store the waiting changes were for, so it can say that store was deleted.
export const position = () => ({ account, epoch: epoch ?? lastEpoch, rev });
export const onChange = f => listeners.add(f);
export const onQueue = f => waiting.add(f);
const tell = () => listeners.forEach(f => f());
const safely = f => { try { return f(); } catch { blocked = true; return undefined; } };
const parse = text => { try { return JSON.parse(text); } catch { return null; } };

/* ---------- opening and drawing ---------- */
export const lastAccount = () => { const a = safely(() => storage.read(LAST)); return /^[0-9a-f]{32}$/.test(a ?? '') ? a : null; };
export function open(tag) {
  account = tag;
  safely(() => storage.write(LAST, tag));
  readDevice(); tell();
}
function readDevice() {
  const saved = parse(safely(() => storage.read(baseKey())));
  base = new Map(); epoch = null; rev = 0;
  const known = safely(() => storage.read(epochKey())); lastEpoch = /^[0-9a-f]{32}$/.test(known ?? '') ? known : null;
  // A damaged copy is simply fetched again; the waiting changes are stored apart from it.
  if (saved && Array.isArray(saved.items) && saved.items.every(x => Array.isArray(x) && typeof x[0] === 'string' && x[1] !== null && typeof x[1] === 'object') && typeof saved.epoch === 'string' && Number.isSafeInteger(saved.rev)) { base = new Map(saved.items); epoch = saved.epoch; rev = saved.rev; }
  readQueue();
  try { draw(); } catch { base = new Map(); epoch = null; rev = 0; draw(); }
}
function readQueue() {
  const load = start => (safely(() => storage.list(start)) ?? []).map(k => parse(safely(() => storage.read(k)))).filter(Boolean);
  // What could not be written is newer than what could, so it wins.
  const unsaved = new Set(memory.map(c => c.id));
  queue = [];
  for (const c of [...[...olderQueues('').flatMap(load), ...load(queueKey(''))].filter(c => !unsaved.has(c.id)), ...memory]) { try { queue.push(checkChange(c)); } catch { if (c?.id) hold([c], false); } }
  queue.sort((a, b) => a.id < b.id ? -1 : 1);
  // Read after the loop, which may have set something aside.
  const aside = load(heldKey('')), known = new Set(aside.map(c => c.id));
  held = [...aside, ...heldMemory.filter(c => !known.has(c.id))];
  // A clock that was set back must not make a new change sort before one still waiting.
  for (const c of queue) { const t = parseInt(c.id.slice(0, 11), 36); if (t < 8e15) last = Math.max(last, t); }
}
let memory = [], heldMemory = [], last = 0; // the first two could not be written to this device
function draw() {
  items = new Map(base);
  for (const c of queue) applyAll(items, c.ops, c.fill);
  state = fromItems(items);
}
let lastEpoch = null;
function saveBase() {
  lastEpoch = epoch; safely(() => storage.write(epochKey(), epoch));
  safely(() => storage.write(baseKey(), JSON.stringify({ epoch, rev, items: [...base] })));
}

/* ---------- making changes ---------- */
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');
const stamp = () => (last = Math.max(last + 1, Date.now() * 1000)).toString(36).padStart(11, '0'); // sorts by time
export const newId = () => stamp() + random(8);
let canMerge = () => false; // set by sync.js: true while a change has certainly not left this tab
const mine = new Set();     // made while this tab was the one that sends, so no other tab can have sent them
export const setCanMerge = f => { canMerge = f; };

/** With `whole`, a change too large for this browser's storage is refused in full instead of being half kept. */
function enqueue(ops, fill = false, whole = false) {
  const top = queue.at(-1), only = ops.length === 1 && 'f' in ops[0] ? ops[0] : null;
  // Tapping plus five times becomes one change, not five.
  if (only && !fill && top && !top.fill && top.ops.length === 1 && top.ops[0].k === only.k && top.ops[0].f === only.f && mine.has(top.id) && canMerge(top.id)) { top.ops = [only]; keep(top); }
  else {
    const parts = split(ops).map(part => ({ id: stamp() + random(13), ops: part, ...(fill && { fill }) }));
    if (whole && parts.length > 1) {
      try { for (const c of parts) storage.write(queueKey(c.id), JSON.stringify(c)); }
      catch { for (const c of parts) safely(() => storage.remove(queueKey(c.id))); throw new ImportError('This browser does not have room to hold all of it while it is sent. Nothing was changed'); }
      queue.push(...parts);
    } else for (const c of parts) { queue.push(c); keep(c); if (canMerge(c.id)) mine.add(c.id); }
  }
  draw(); tell(); waiting.forEach(f => f());
}
function keep(c) {
  try { storage.write(queueKey(c.id), JSON.stringify(c)); memory = memory.filter(m => m.id !== c.id); }
  catch { blocked = true; memory = [...memory.filter(m => m.id !== c.id), c]; }
}
function split(ops) {
  const parts = [[]];
  let size = 0;
  for (const op of ops) {
    const n = JSON.stringify(op).length;
    if (parts.at(-1).length >= SYNC.opsPerChange || (size + n > 30000 && parts.at(-1).length)) { parts.push([]); size = 0; }
    parts.at(-1).push(op); size += n;
  }
  return parts;
}
function submit(from, to, { fill = false, whole = false, skip } = {}) {
  try {
    const ops = diff(from, to).filter(op => !skip?.(op)).map(checkOp);
    if (to.size > SYNC.items) throw new ImportError('This dashboard is full. Remove some old entries first');
    if (ops.length) enqueue(ops, fill, whole); else tell();
    return null;
  } catch (e) { if (e instanceof ImportError) { tell(); return e.message + '.'; } throw e; }
}
// Each of these returns null when accepted, or a sentence saying why the change was refused.
export function change(fn) {
  const next = structuredClone(state);
  fn(next);
  // An earlier day that is emptied keeps the goals and habits it was scored with, in case it is filled in again.
  const today = todayKey(), skip = op => op.v === null && isBookkeeping(op) && op.k.startsWith('day/') && op.k.slice(4) < today && !next.days[op.k.slice(4)];
  return submit(toItems(state), toItems(next), { skip });
}
/**
 * Edits a bill or an income from month `ym` on. When earlier months need the old one, the later part is added first, as it was,
 * and then each field is changed on its own. So two devices that change different fields before they hear of each other both win.
 */
export function editRepeating(list, id, ym, changes) {
  const spare = newId(), at = edit => { const s = structuredClone(state); s.money[list] = editItem(s.money[list], id, ym, edit, spare); return toItems(s); };
  try {
    const now = toItems(state), split = at({}), edits = diff(split, at(changes)).map(checkOp), parting = diff(now, split).map(checkOp);
    if (!edits.length) { tell(); return null; }
    if (split.size > SYNC.items) throw new ImportError('This dashboard is full. Remove some old entries first');
    const isNew = op => !('f' in op) && op.v !== null;
    if (parting.length) { enqueue(parting.filter(isNew), true); enqueue(parting.filter(op => !isNew(op))); }
    enqueue(edits);
    return null;
  } catch (e) { if (e instanceof ImportError) { tell(); return e.message + '.'; } throw e; }
}
/** Replaces everything with a checked backup. It still travels as separate changes, so the history can take any of them back. */
export function replace(raw) {
  let next;
  try { next = validateState(raw); } catch (e) { if (e instanceof ImportError) return e.message + '.'; throw e; }
  return submit(toItems(state), toItems(next), { whole: true });
}
/** Roughly how many days a restore takes to send, because the server takes a fixed number of rows a day. */
export function daysToSend(data) { try { return Math.ceil(diff(toItems(state), toItems(data)).length * 1.6 / 60000); } catch { return 1; } }
/** Takes back one action, and leaves alone whatever another device has changed since. */
export const undo = (before, after) => submit(toItems(after), toItems(before));
export const changeDay = (key, fn) => change(s => {
  const rec = s.days[key] ?? newDay(s, key), before = s.days[key] ? null : items.get('day/' + key);
  if (before && 'goal/water' in before) { // emptied earlier: its own goals and habits still count
    for (const f of ['water', 'sleep', 'move']) rec.goal[f] = before['goal/' + f] ?? rec.goal[f];
    rec.due = s.habits.map(x => x.id).filter(id => before['due/' + id]);
  }
  fn(rec, s);
  if (isBlankDay(rec)) delete s.days[key]; else s.days[key] = rec;
});
/** Adds days measured elsewhere to the account that is open. It fills what is empty and never replaces what is there. */
export const bring = ({ name, days }) => change(s => {
  s.name ||= name;
  const today = todayKey();
  for (const [key, d] of Object.entries(days)) {
    if (key > today) continue;
    const had = s.days[key], rec = had ?? { ...newDay(s, key), brought: key < today };
    for (const f of ['water', 'sleep', 'move']) if (!rec[f] && d[f]) rec[f] = d[f];
    rec.body = { ...d.body, ...rec.body };
    if (had || !isBlankDay(rec)) s.days[key] = rec;
  }
});
// After habits or daily goals change, today follows; earlier days keep the rules they were scored with.
export const changePlan = fn => change(s => {
  fn(s);
  const key = todayKey(), rec = s.days[key];
  if (rec) { rec.due = dueHabits(s, key); rec.goal = { ...s.daily }; }
});
/** Sets one value from the history again, as a new change. Like any edit made today, it leaves earlier months as they were. */
export function putBack(op) {
  if ('f' in op && isThing(op.k.split('/')[0]) && !items.has(op.k)) return 'That item was removed. Put the item itself back first.';
  let clean;
  try { clean = checkOp(op); } catch (e) { if (e instanceof ImportError) return e.message + '.'; throw e; }
  if (applyOp(items.get(op.k), clean).note === null) return 'That is already the current value.';
  const [kind, id] = clean.k.split('/'), ym = monthOf(todayKey()), list = { bill: 'bills', income: 'income' }[kind];
  if (clean.k === 'savings' && clean.f === 'monthly') return change(s => setPlan(s.money.savings, clean.v, ym));
  if (list && ['name', 'amount', 'day'].includes(clean.f) && !(items.get(clean.k).end < ym)) return editRepeating(list, id, ym, { [clean.f]: clean.v });
  if (clean.k === 'settings' && ['water', 'sleep', 'move'].includes(clean.f)) return changePlan(s => { s.daily[clean.f] = clean.v; });
  enqueue([clean]);
  return null;
}
export const item = key => items.get(key);

/* ---------- used by sync.js ---------- */
export const pending = () => queue;
export const hasUnkept = () => memory.length > 0;
export const heldBack = () => held;
export function welcome(m) {
  if (m.wiped) forget();
  // The server has no memory of this copy, and nobody deleted it. Offer it back instead of dropping it.
  else if (epoch !== null && epoch !== m.epoch && state.ready) {
    const copy = JSON.stringify(state);
    safely(() => storage.remove(baseKey())); // makes room; it is written again below
    try { storage.write(rescueKey(newId()), copy); } catch { blocked = true; rescued.push(copy); }
    letGo(queue.map(c => c.id));
  }
  if (m.full) base = new Map();
  merge(m.items); epoch = m.epoch; rev = m.rev;
  saveBase(); draw(); tell();
}
/** Returns false when something in between was missed. */
export function patch(m) {
  if (m.rev > rev && m.prev !== rev) return false;
  if (m.rev > rev) { merge(m.items); rev = m.rev; saveBase(); }
  letGo(m.ids); draw(); tell();
  const moved = safely(() => storage.read(movingKey()));
  if (!queue.length && moved) { dropOld(moved); safely(() => storage.remove(movingKey())); }
  return true;
}
function merge(list) { for (const [k, v] of list) if (v === null) base.delete(k); else base.set(k, v); }
function letGo(ids) {
  const gone = new Set(ids);
  for (const id of gone) mine.delete(id);
  queue = queue.filter(c => !gone.has(c.id)); memory = memory.filter(c => !gone.has(c.id));
  for (const id of gone) { safely(() => storage.remove(queueKey(id))); for (const k of olderQueues(id)) safely(() => storage.remove(k)); }
}
/** Changes the server will never accept are set aside where they can be seen, not thrown away. */
export function hold(changes, redraw = true) {
  for (const c of changes) { held.push(c); try { storage.write(heldKey(c.id), JSON.stringify(c)); } catch { blocked = true; heldMemory.push(c); } }
  letGo(changes.map(c => c.id));
  safely(() => storage.remove(movingKey())); // a move that was not fully accepted keeps its original
  if (redraw) { draw(); tell(); }
}
export function dropHeld() { for (const c of held) safely(() => storage.remove(heldKey(c.id))); held = []; heldMemory = []; tell(); }
/** Removes every copy this device holds for the account that is open. Another person's stay, unsent changes included. */
export function forget() {
  for (const k of safely(() => storage.list('')) ?? []) if (account && k !== LAST && k.includes(':' + account)) safely(() => storage.remove(k));
  base = new Map(); epoch = lastEpoch = null; rev = 0; queue = []; held = []; memory = []; heldMemory = []; rescued = [];
  draw(); tell();
}
// Another tab of this browser changed something.
storage.onOtherTab(key => {
  if (!account || (key !== null && !key.includes(account))) return;
  readDevice(); tell();
  if (key === null || key.startsWith('-queue')) waiting.forEach(f => f());
});

/* ---------- this device ---------- */
let device = null;
export function thisDevice() {
  if (device) return device;
  const saved = parse(safely(() => storage.read(DEVICE)));
  device = saved && /^[a-z0-9]{8,32}$/.test(saved.id) && typeof saved.name === 'string' && saved.name ? { id: saved.id, name: saved.name.slice(0, 40) } : { id: random(20), name: guessName() };
  safely(() => storage.write(DEVICE, JSON.stringify(device)));
  return device;
}
export function nameDevice(name) { device = { ...thisDevice(), name }; safely(() => storage.write(DEVICE, JSON.stringify(device))); }
function guessName() {
  const ua = navigator.userAgent;
  const kind = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'a computer';
  const app = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${app} on ${kind}`;
}

/* ---------- a copy the server lost touch with ---------- */
let rescued = []; // copies this device had no room to write
/** The first one waiting: null when there is none, { broken } when it cannot be read, otherwise { state }. */
export function oldData() {
  if (!account || safely(() => storage.read(movingKey()))) return null;
  const key = safely(() => storage.list(rescueKey('')))?.[0], raw = key ? safely(() => storage.read(key)) : rescued[0];
  if (!raw) return null;
  try { return { key, raw, state: validateState(JSON.parse(raw)) }; } catch { return { key, raw, broken: true }; }
}
export function dropOld(key = oldData()?.key) { if (key && key !== 'memory') safely(() => storage.remove(key)); else rescued.shift(); tell(); }
/**
 * Adds that copy once. The server keeps its own value wherever it already has one.
 * Habits, goals, bills and income with the same name are treated as the same thing.
 */
export function moveOld() {
  const old = oldData();
  if (!old?.state) return 'There is nothing to move.';
  const s = structuredClone(old.state), twin = new Map();
  const same = (mine, theirs, name) => mine.filter(x => {
    const match = theirs.find(y => y.id !== x.id && !y.end && !x.end && y.year === x.year && y[name].toLowerCase() === x[name].toLowerCase());
    if (match) twin.set(x.id, match.id);
    return !match;
  });
  s.habits = same(s.habits, state.habits, 'name'); s.goals = same(s.goals, state.goals, 'text');
  s.money.bills = same(s.money.bills, state.money.bills, 'name'); s.money.income = same(s.money.income, state.money.income, 'name');
  const swap = list => [...new Set(list.map(id => twin.get(id) ?? id))];
  for (const [key, d] of Object.entries(s.days)) {
    d.due = swap(d.due); d.done = swap(d.done);
    const there = state.days[key]?.tasks ?? [];
    d.tasks = d.tasks.filter(t => !there.some(x => x.text === t.text)).map(t => there.some(x => x.id === t.id) ? { ...t, id: newId() } : t);
  }
  safely(() => storage.write(movingKey(), old.key ?? 'memory'));
  // A goal of the same name stays as it is, and gains the steps and the number only the old copy had.
  const extra = old.state.goals.filter(g => twin.has(g.id));
  const error = submit(new Map(), toItems(s), { fill: true, whole: true }) ?? (extra.length ? change(n => {
    for (const g of extra) {
      const mine = n.goals.find(x => x.id === twin.get(g.id));
      if (!mine) continue;
      for (const t of g.steps) if (t.done) for (const x of mine.steps) if (x.text === t.text) x.done = true;
      mine.steps.push(...g.steps.filter(t => !mine.steps.some(x => x.text === t.text)).map(t => ({ ...t, id: newId() })));
      mine.count ??= g.count;
    }
  }) : null);
  if (error) safely(() => storage.remove(movingKey()));
  return error;
}
