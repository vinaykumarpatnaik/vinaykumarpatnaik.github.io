// What this browser knows: the last copy confirmed by the server, plus changes still waiting to be sent.
// The screens see both together. A waiting change is only let go once the server confirms it.
import { emptyState, todayKey, dueHabits, newDay, isBlankDay } from './core.js';
import { ImportError, validateState } from './schema.js';
import { SYNC, applyAll, applyOp, checkChange, checkOp, diff, fromItems, isThing, toItems } from './changes.js';
import * as storage from './storage.js';

// Storage keys: '' is the data of the older, browser-only version. The rest belong to one account each.
const OLD = '', LAST = '-account', DEVICE = '-device', MOVING = '-moving';
const baseKey = () => '-base:' + account, queueKey = id => `-queue:${account}:${id}`, heldKey = id => `-held:${account}:${id}`;

let account = null, base = new Map(), epoch = null, rev = 0, queue = [], held = [], items = new Map(), state = emptyState(), blocked = false;
const listeners = new Set(), waiting = new Set();
export const get = () => state;
export const isOpen = () => account !== null;
export const isKnown = () => epoch !== null; // has been in touch with the server at least once
export const getBlocked = () => blocked;
export const position = () => ({ account, epoch, rev });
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
  // A damaged copy is simply fetched again; the waiting changes are stored apart from it.
  if (saved && Array.isArray(saved.items) && typeof saved.epoch === 'string' && Number.isSafeInteger(saved.rev)) { base = new Map(saved.items); epoch = saved.epoch; rev = saved.rev; }
  readQueue();
  try { draw(); } catch { base = new Map(); epoch = null; rev = 0; draw(); }
}
function readQueue() {
  const load = start => (safely(() => storage.list(start)) ?? []).map(k => parse(safely(() => storage.read(k)))).filter(Boolean);
  const stored = load(queueKey('')), ids = new Set(stored.map(c => c.id));
  queue = [];
  for (const c of [...stored, ...memory.filter(c => !ids.has(c.id))]) { try { queue.push(checkChange(c)); } catch { if (c?.id) hold([c], false); } }
  queue.sort((a, b) => a.id < b.id ? -1 : 1);
  held = load(heldKey(''));
}
let memory = []; // changes that could not be written to this device
function draw() {
  items = new Map(base);
  for (const c of queue) applyAll(items, c.ops, c.fill);
  state = fromItems(items);
}
function saveBase() { safely(() => storage.write(baseKey(), JSON.stringify({ epoch, rev, items: [...base] }))); }

/* ---------- making changes ---------- */
let last = 0;
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');
const stamp = () => (last = Math.max(last + 1, Date.now() * 1000)).toString(36).padStart(11, '0'); // sorts by time
export const newId = () => stamp() + random(8);
let canMerge = () => false; // set by sync.js: true while a change has certainly not left this tab
export const setCanMerge = f => { canMerge = f; };

function enqueue(ops, fill = false) {
  const top = queue.at(-1), only = ops.length === 1 && 'f' in ops[0] ? ops[0] : null;
  // Tapping plus five times becomes one change, not five.
  if (only && !fill && top && !top.fill && top.ops.length === 1 && top.ops[0].k === only.k && top.ops[0].f === only.f && canMerge(top.id)) { top.ops = [only]; keep(top); }
  else for (const part of split(ops)) { const c = { id: stamp() + random(13), ops: part, ...(fill && { fill }) }; queue.push(c); keep(c); }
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
function submit(from, to, fill) {
  try {
    const ops = diff(from, to).map(checkOp);
    if (to.size > SYNC.items) throw new ImportError('This dashboard is full. Remove some old entries first');
    if (ops.length) enqueue(ops, fill); else tell();
    return null;
  } catch (e) { if (e instanceof ImportError) { tell(); return e.message + '.'; } throw e; }
}
// Each of these returns null when accepted, or a sentence saying why the change was refused.
export function change(fn) {
  const next = structuredClone(state);
  fn(next);
  return submit(toItems(state), toItems(next));
}
/** Replaces everything with a checked backup. It still travels as separate changes, so the history can take any of them back. */
export function replace(raw) {
  let next;
  try { next = validateState(raw); } catch (e) { if (e instanceof ImportError) return e.message + '.'; throw e; }
  return submit(toItems(state), toItems(next));
}
/** Takes back one action, and leaves alone whatever another device has changed since. */
export const undo = (before, after) => submit(toItems(after), toItems(before));
export const changeDay = (key, fn) => change(s => {
  const rec = s.days[key] ?? newDay(s, key);
  fn(rec);
  if (isBlankDay(rec)) delete s.days[key]; else s.days[key] = rec;
});
// After habits or daily goals change, today follows; earlier days keep the rules they were scored with.
export const changePlan = fn => change(s => {
  fn(s);
  const key = todayKey(), rec = s.days[key];
  if (rec) { rec.due = dueHabits(s, key); rec.goal = { ...s.daily }; }
});
/** Sets one value from the history again, as a new change. */
export function putBack(op) {
  if ('f' in op && isThing(op.k.split('/')[0]) && !items.has(op.k)) return 'That item was removed. Put the item itself back first.';
  let clean;
  try { clean = checkOp(op); } catch (e) { if (e instanceof ImportError) return e.message + '.'; throw e; }
  if (applyOp(items.get(op.k), clean).note === null) return 'That is already the current value.';
  enqueue([clean]);
  return null;
}
export const item = key => items.get(key);

/* ---------- used by sync.js ---------- */
export const pending = () => queue;
export const heldBack = () => held;
export function welcome(m) {
  if (m.wiped) { forget(); epoch = null; }
  // The server has no memory of this copy, and nobody deleted it. Offer it back instead of dropping it.
  else if (epoch !== null && epoch !== m.epoch && state.ready) { const copy = JSON.stringify(state); if (safely(() => storage.read(OLD)) === null) safely(() => storage.write(OLD, copy)); letGo(queue.map(c => c.id)); }
  if (m.full) base = new Map();
  merge(m.items); epoch = m.epoch; rev = m.rev;
  saveBase(); draw(); tell();
}
/** Returns false when something in between was missed. */
export function patch(m) {
  if (m.rev > rev && m.prev !== rev) return false;
  if (m.rev > rev) { merge(m.items); rev = m.rev; saveBase(); }
  letGo(m.ids); draw(); tell();
  if (!queue.length && safely(() => storage.read(MOVING)) === '1') { safely(() => { storage.remove(OLD); storage.remove(MOVING); }); tell(); }
  return true;
}
function merge(list) { for (const [k, v] of list) if (v === null) base.delete(k); else base.set(k, v); }
function letGo(ids) {
  const gone = new Set(ids);
  queue = queue.filter(c => !gone.has(c.id)); memory = memory.filter(c => !gone.has(c.id));
  for (const id of gone) safely(() => storage.remove(queueKey(id)));
}
/** Changes the server will never accept are set aside where they can be seen, not thrown away. */
export function hold(changes, redraw = true) {
  for (const c of changes) { held.push(c); safely(() => storage.write(heldKey(c.id), JSON.stringify(c))); }
  letGo(changes.map(c => c.id));
  safely(() => storage.remove(MOVING)); // a move that was not fully accepted keeps its original
  if (redraw) { draw(); tell(); }
}
export function dropHeld() { for (const c of held) safely(() => storage.remove(heldKey(c.id))); held = []; tell(); }
/** Removes every copy on this device, for every key this app uses except the theme and the device's own name. */
export function forget() {
  for (const k of safely(() => storage.list('')) ?? []) if (k !== DEVICE && k !== '-theme') safely(() => storage.remove(k));
  if (account) safely(() => storage.write(LAST, account));
  base = new Map(); epoch = null; rev = 0; queue = []; held = []; memory = [];
  draw(); tell();
}
// Another tab of this browser changed something.
storage.onOtherTab(key => {
  if (!account || (key !== null && !key.includes(account) && key !== OLD && key !== MOVING)) return;
  readDevice(); tell();
  if (key === null || key.startsWith('-queue:')) waiting.forEach(f => f());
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

/* ---------- the older, browser-only data ---------- */
/** null when there is none, { broken } when it cannot be read, otherwise { state }. */
export function oldData() {
  const raw = safely(() => storage.read(OLD));
  if (raw === null || raw === undefined || safely(() => storage.read(MOVING)) === '1') return null;
  try { return { state: validateState(JSON.parse(raw)), raw }; } catch { return { broken: true, raw }; }
}
export function dropOld() { safely(() => storage.remove(OLD)); tell(); }
/**
 * Adds the old data once. The server keeps its own value wherever it already has one.
 * Habits, goals, bills and income with the same name are treated as the same thing.
 */
export function moveOld() {
  const old = oldData();
  if (!old?.state) return 'There is nothing to move.';
  const s = structuredClone(old.state), twin = new Map();
  const same = (mine, theirs, name) => mine.filter(x => {
    const match = theirs.find(y => y.id !== x.id && !y.end && !x.end && y[name].toLowerCase() === x[name].toLowerCase());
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
  safely(() => storage.write(MOVING, '1'));
  const error = submit(new Map(), toItems(s), true);
  if (error) safely(() => storage.remove(MOVING));
  return error;
}
