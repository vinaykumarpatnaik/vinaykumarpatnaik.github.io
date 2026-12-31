// Small DOM helpers. Data only ever becomes text nodes or properties, never markup.
import { go, to } from './place.js';
import * as store from './store.js';
export const $ = id => document.getElementById(id);
const SVG = new Set(['svg', 'path', 'g', 'circle', 'line', 'text', 'rect', 'clipPath']);

// Chrome reports a half-typed field as changed when a redraw removes it. That is not the person finishing.
let drawing = false;
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = SVG.has(name) ? document.createElementNS('http://www.w3.org/2000/svg', name) : document.createElement(name);
  if (cls.length) el.setAttribute('class', cls.join(' '));
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'onchange') el.addEventListener('change', e => { if (!drawing) v(e); });
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'vars') for (const [n, x] of Object.entries(v)) el.style.setProperty(n, x);
    else if (k === 'value' && name === 'input') el.setAttribute('value', v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false && k !== '') el.append(k);
  return el;
}
const icon = d => () => h('svg.icon', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d }));
export const icons = {
  link: icon('M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1'),
  check: icon('M5 12.5l4.5 4.5L19 7.5'), plus: icon('M12 5v14M5 12h14'), minus: icon('M5 12h14'),
  prev: icon('M15 5l-7 7 7 7'), next: icon('M9 5l7 7-7 7'), close: icon('M7 7l10 10M17 7L7 17'),
  today: icon('M3 19c2.250 0 2.250 1.500 4.500 1.500S9.750 19 12 19s2.250 1.500 4.500 1.500S18.750 19 21 19M4 15h16l-2 2.500M6 15h-2M11 12V3L5 12zM14 12V6l5 6z'),
  money: icon('M3 7.500h18v11H3zM3 11h18M7 15h3'), wheel: icon('M12 3a9 9 0 100 18 9 9 0 000-18M12 3v18M3 12h18M5.600 5.600l12.800 12.800M18.400 5.600L5.600 18.400'),
  goals: icon('M12 21V4M12 4.500h7l-2 3 2 3h-7M7 21h10'), mood: icon('M12 3a9 9 0 100 18 9 9 0 000-18M8.500 14.500c1.800 2 5.200 2 7 0M9 9.500h.01M15 9.500h.01'),
  year: icon('M4 5h16v15H4zM4 9.500h16M8 3v4M16 3v4M8 13h.01M12 13h.01M16 13h.01M8 16.500h.01M12 16.500h.01'), settings: icon('M4 7h9M18 7h2M4 17h2M11 17h9M15.500 4.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5M8.500 14.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5'),
  tasks: icon('M4 6.500l1.500 1.500L8 5M4 16.500l1.500 1.500L8 15M12 7h8M12 17h8'), habits: icon('M4 11a7 7 0 0112-4l3 3M19 5v5h-5M20 13a7 7 0 01-12 4l-3-3M5 19v-5h5'),
  water: icon('M12 3.500c3.500 4 6 7 6 10.500a6 6 0 01-12 0c0-3.500 2.500-6.500 6-10.500z'), sleep: icon('M19.500 14.500A8 8 0 019.500 4.500a8 8 0 1010 10z'), move: icon('M13 3L5 13.500h6L10 21l8-10.500h-6z'),
};
export const button = (label, onclick, cls = 'outline', props = {}) => h('button.' + cls, { type: 'button', onclick, ...props }, label);
export const field = (label, input, hint) => h('label.field', null, h('span', null, label), input, hint && h('small', null, hint));
let placeOf = (page, section) => `${page}/${section}`;
export const setPlace = f => { placeOf = f; };
export const tile = (title, opts, ...kids) => {
  const section = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), id = 'h-' + section, page = $('main').dataset.view;
  const here = page && h('a.here', { href: to(`${page}/${section}`), 'aria-label': `Link to ${title}`, onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(placeOf(page, section)); } }, icons.link());
  return h('section.tile' + (opts?.cls ? '.' + opts.cls : ''), { 'aria-labelledby': id, 'data-section': section }, h('div.tile-head', null, h('div.titled', null, h('h2', { id, tabindex: ui.section === section ? -1 : null }, title), here), opts?.side), kids);
};
// The black tile. Its inner box is always in dark colours, so the same controls work on it.
export const feature = (label, ...kids) => h('section.feature', { 'aria-label': label }, h('div.feature-in', null, kids));
export const statement = (title, lede, side) => h('header.page-head', null, h('h1', { tabindex: -1 }, title), h('div.under', null, h('p.lede', null, lede), side && h('div.pager', null, side)));

// Screens are drawn again after every change. This starts a value where it was last seen, so it moves instead of jumping.
const seen = new Map();
export function eased(el, key, vars) {
  const from = seen.get(key) ?? vars;
  seen.set(key, vars);
  for (const [n, v] of Object.entries(from)) el.style.setProperty(n, String(v));
  if (Object.keys(vars).some(n => vars[n] !== from[n])) requestAnimationFrame(() => requestAnimationFrame(() => { for (const [n, v] of Object.entries(vars)) el.style.setProperty(n, String(v)); }));
  return el;
}

/* ---------- messages ---------- */
let timer;
export function toast(message, undo) {
  const box = $('toast');
  clearTimeout(timer);
  box.replaceChildren(h('span', null, message));
  if (undo) box.append(button('Undo', () => toast(undo() ?? 'Undone.'), 'link'));
  box.classList.add('show');
  timer = setTimeout(() => { box.classList.remove('show'); box.replaceChildren(); }, undo ? 8000 : 4000);
}
// Runs a change; says why if it was refused, or shows a message with optional Undo if it was saved.
export function act(run, message, { undo = false } = {}) {
  const before = store.get(), error = run();
  if (error) toast(error); else if (message) { const after = store.get(); toast(message, undo && (() => store.undo(before, after))); }
  return !error;
}

/* ---------- rendering ---------- */
let view = () => [], pointerDown = false, queued = false;
const fresh = () => ({ section: null, day: null, month: null, metric: 'score', cell: null, year: null, goalYear: null, goal: null, picks: [], extra: null, trend: null, span: 90, edit: null, allSpend: null, wheelMonth: null, pending: null, pendingError: '', confirmWipe: false, scene: null, log: null, logGroup: '', keepAsk: null, moveLater: false, leaveAnyway: false });
export const ui = fresh();
export const resetUi = () => Object.assign(ui, fresh());
export const setView = f => { view = f; };
const caret = i => { try { return i.selectionStart; } catch { return null; } };
export function render({ keep = true } = {}) {
  const main = $('main'), a = document.activeElement;
  const inside = keep && main.contains(a) && a.id;
  const typed = inside && a.tagName === 'INPUT' && !['file', 'range'].includes(a.type) && a.value !== a.defaultValue ? { value: a.value, at: caret(a) } : null;
  const drafts = keep ? [...main.querySelectorAll('[data-draft]')].map(i => [i.id, i.value]) : [];
  const scrolled = keep ? [...main.querySelectorAll('[data-scroll]')].map(e => [e.id, e.scrollTop, e.dataset.scroll]) : [];
  const next = [view()].flat(Infinity).filter(Boolean);
  drawing = true;
  try { main.replaceChildren(...next); } finally { drawing = false; }
  for (const [id, v] of drafts) { const i = $(id); if (i?.matches('[data-draft]')) i.value = v; }
  for (const [id, top, first] of scrolled) { const e = $(id); if (e && e.dataset.scroll === first) e.scrollTop = top; }
  if (!inside) return;
  const el = $(inside);
  if (!el || el.disabled) { main.querySelector('h1')?.focus({ preventScroll: true }); return; }
  el.focus({ preventScroll: true });
  if (typed) {
    // The browser reports a change only for text typed into this very field, so text carried over a redraw is reported here.
    let told = false;
    el.addEventListener('change', () => { told = true; });
    el.addEventListener('blur', () => { if (!told && !drawing && el.value !== el.defaultValue) el.dispatchEvent(new Event('change', { bubbles: true })); });
    el.value = typed.value;
    if (typed.at !== null) try { el.setSelectionRange(typed.at, typed.at); } catch { /* number inputs have no caret */ }
  }
}
// A redraw between press and release would swallow the click, so wait for the release.
export function refresh() { queued = true; if (!pointerDown) setTimeout(flush, 0); }
function flush() { if (queued && !pointerDown) { queued = false; render(); } }
addEventListener('pointerdown', () => { pointerDown = true; }, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { pointerDown = false; if (queued) setTimeout(flush, 30); }, true);
export const focusSoon = id => setTimeout(() => $(id)?.focus(), 40);

export function download(name, content) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
