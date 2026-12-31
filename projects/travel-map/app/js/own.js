// The "Trips you added" part of the page: the list, the form, the backup. The map itself is app.js.
import { byDate, checkTrip, clash, cleanLink, dayNo, makeStore, mergeTrips, placeText, siteOf, LIMITS } from './trips.js';
import { findPlaces, makeIndex, readSpot, settle } from './places.js';
import { listOf, plural, span } from './format.js';

// The demo keeps typed trips in the open page only. Nothing is read from or kept on the device.
const memory = new Map(), page = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => { memory.set(k, v); }, removeItem: k => { memory.delete(k); } };

const $ = id => document.getElementById(id);
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const BY = { air: 'by air', road: 'by road', rail: 'by rail or boat', foot: 'on foot or by bike' };
const nameOf = t => listOf([...new Set(t.stops.map(s => s.name))]);
const dates = t => { const a = dayNo(t.start), b = dayNo(t.end), y = t.start.slice(0, 4); return `${span(a, b)}, ${t.end.slice(0, 4) === y ? y : `${y}–${t.end.slice(0, 4)}`}`; };

// ---------- choosing a place ----------
let index = null, loading = null;
const loadIndex = () => loading ??= fetch('data/places.json').then(r => { if (!r.ok) throw new Error('places'); return r.json(); }).then(d => { index = makeIndex(d); }).catch(() => { loading = null; });
let boxes = 0;
/** A text box that offers matching towns below it. box.place is the chosen one, or null. */
function placeBox(input, list) {
  const id = 'places-' + ++boxes, box = { input, place: null, set(p) { box.place = p; input.value = p ? placeText(p) : ''; shut(); } }; let shown = [], at = -1;
  list.id = id; input.setAttribute('aria-controls', id);
  const shut = () => { list.hidden = true; list.replaceChildren(); shown = []; at = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const mark = n => { at = n; [...list.children].forEach((li, k) => li.setAttribute('aria-selected', k === n)); if (n < 0) input.removeAttribute('aria-activedescendant'); else { input.setAttribute('aria-activedescendant', `${id}-${n}`); list.children[n].scrollIntoView({ block: 'nearest' }); } };
  const take = p => { box.set(p); wrong(input); };
  const look = () => {
    if (!index) { loadIndex().then(() => { if (index && document.activeElement === input) look(); }); return; }
    const spot = readSpot(index, input.value); shown = spot ? [spot] : findPlaces(index, input.value); at = -1; if (!shown.length) return shut();
    list.replaceChildren(...shown.map((p, k) => { const li = make('li'); li.id = `${id}-${k}`; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false'); li.append(make('strong', '', p.name), make('span', '', p.area && p.area !== p.name ? p.area : ''));
      li.addEventListener('pointerdown', e => e.preventDefault()); li.addEventListener('click', () => take(p)); return li; }));
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
  };
  input.addEventListener('focus', loadIndex);
  input.addEventListener('input', () => { box.place = null; look(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !list.hidden) { shut(); e.preventDefault(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && shown.length) { e.preventDefault(); mark((at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + shown.length) % shown.length); }
    else if (e.key === 'Enter' && !list.hidden) { e.preventDefault(); take(shown[Math.max(0, at)]); }
  });
  input.addEventListener('blur', () => { box.settle(); shut(); });
  box.settle = () => { if (!box.place && index && input.value.trim()) { const p = settle(index, input.value); if (p) { box.set(p); wrong(input); } } };
  return box;
}
/** Shows or clears the message under one field. */
function wrong(field, text) {
  const id = field.id + '-wrong'; document.getElementById(id)?.remove(); field.removeAttribute('aria-invalid'); field.removeAttribute('aria-describedby'); if (!text) return;
  const p = make('p', 'wrong', text); p.id = id; (field.closest('.field') || field).append(p); field.setAttribute('aria-invalid', 'true'); field.setAttribute('aria-describedby', id);
}

/** changed(trip or null) redraws the map; show(id) moves it to one trip. Returns what the map needs. */
export function ownTrips({ changed, show, calm }) {
  const store = makeStore(() => page); let kept = store.read(), saved = true, editing = null, replaced = new Set(), undo = null, drawn = null, stops = [], links = [], count = 0;
  const from = placeBox($('own-from'), $('own-from-list'));

  // ---------- list ----------
  const say = (text, back) => { $('own-said').textContent = text; undo = back || null; $('own-undo').hidden = !back; };
  function draw() {
    const list = byDate(kept.trips).reverse(); $('own-rows').hidden = !list.length; $('own-none').hidden = list.length > 0;
    $('own-rows').replaceChildren(...list.map(t => {
      const li = make('li', 'own-row'), by = t.stops[0].by, see = make('button', 'more', 'See it'), edit = make('button', 'more', 'Edit'), name = nameOf(t); see.type = edit.type = 'button';
      see.setAttribute('aria-label', `See ${name} on the map`); edit.setAttribute('aria-label', `Edit ${name}`);
      see.addEventListener('click', () => show(t)); edit.addEventListener('click', () => openForm(t));
      const words = make('div', 'own-words'); words.append(make('strong', 'name', name), make('span', '', `From ${t.from.name}${by ? ', ' + BY[by] : ''}.${replaced.has(t.id) ? ' Counts instead of the made-up year on these days.' : ''}`));
      if (t.note) words.append(...noteOf(t.note)); if (t.links) words.append(linksOf(t.links));
      const acts = make('div', 'own-acts'); acts.append(see, edit); li.append(make('span', 'when', dates(t)), words, acts); return li;
    }));
    $('own-clear').hidden = !list.length;
  }
  /** A long note is cut short, with a button for the rest. */
  function noteOf(text) {
    const p = make('p', 'own-note', text); if (text.length <= 240 && text.split('\n').length <= 4) return [p];
    const b = make('button', 'more', 'Show the whole note'); b.type = 'button'; p.classList.add('short'); b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', () => { const short = p.classList.toggle('short'); b.textContent = short ? 'Show the whole note' : 'Show less'; b.setAttribute('aria-expanded', !short); }); return [p, b];
  }
  function linksOf(list) {
    const ul = make('ul', 'own-links'); ul.append(...list.map(l => {
      const li = make('li'), a = make('a', '', l.name || siteOf(l)); a.href = l.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; if (l.name) a.append(' ', make('span', '', siteOf(l))); a.append(make('span', 'unseen', ', opens in a new tab')); li.append(a); return li; })); return ul;
  }
  /** Changes start from what is stored now, so a second open tab does not undo the first one's work. */
  function change(fn, focus) {
    const now = store.read(); if (now.works && saved) kept = { ...now, lost: Math.max(now.lost, kept.lost) };
    const trips = fn(kept.trips); if (!trips) return false;
    kept = { ...kept, trips, changes: kept.changes + 1 }; saved = store.write(kept); draw(); drawn = changed(focus || null); return true;
  }

  // ---------- form ----------
  function addStop(s, focus) {
    const li = $('own-stop').content.firstElementChild.cloneNode(true), n = ++count, q = c => li.querySelector(c), input = q('.place input');
    for (const [c, id] of [['.place', 'own-place-'], ['.on', 'own-on-'], ['.by', 'own-by-']]) { const f = q(c + ' input, ' + c + ' select'); f.id = id + n; q(c + ' label').htmlFor = f.id; }
    const stop = { li, box: placeBox(input, q('ul')), on: q('.on input'), by: q('.by select') };
    if (s) { stop.box.set(s); stop.on.value = s.on || ''; stop.by.value = s.by || ''; }
    q('.drop-stop').addEventListener('click', () => { const k = stops.indexOf(stop); stops.splice(k, 1); li.remove(); tidy(); (stops[k] || stops[k - 1]).box.input.focus(); });
    stops.push(stop); $('own-stops').append(li); tidy(); if (focus) input.focus();
  }
  function tidy() {
    stops.forEach((s, k) => { s.li.querySelector('.place label').textContent = k ? `Place ${k + 1}` : 'Where you went'; s.li.querySelector('.on').hidden = !k; s.li.querySelector('.drop-stop').hidden = stops.length < 2; s.li.querySelector('.drop-stop').setAttribute('aria-label', `Remove place ${k + 1}`);
      s.on.min = $('own-start').value; s.on.max = $('own-end').value; });
    $('own-more').hidden = stops.length >= LIMITS.stops;
  }
  function addLink(l, focus) {
    const li = $('own-link').content.firstElementChild.cloneNode(true), n = ++count, link = { li, url: li.querySelector('.url input'), name: li.querySelector('.called input') };
    for (const [f, c, id] of [[link.url, '.url', 'own-url-'], [link.name, '.called', 'own-called-']]) { f.id = id + n; li.querySelector(c + ' label').htmlFor = f.id; }
    link.url.addEventListener('input', () => wrong(link.url));
    if (l) { link.url.value = l.url; link.name.value = l.name || ''; }
    li.querySelector('.drop-stop').addEventListener('click', () => { const k = links.indexOf(link); links.splice(k, 1); li.remove(); tidyLinks(); (links[k] || links[k - 1])?.url.focus(); if (!links.length) $('own-link-more').focus(); });
    links.push(link); $('own-links').append(li); tidyLinks(); if (focus) link.url.focus();
  }
  function tidyLinks() {
    links.forEach((l, k) => l.li.querySelector('.drop-stop').setAttribute('aria-label', `Remove link ${k + 1}`));
    $('own-links').hidden = !links.length; $('own-link-more').hidden = links.length >= LIMITS.links; $('own-link-more').textContent = links.length ? 'Add another link' : 'Add a link';
  }
  function openForm(t) {
    loadIndex(); editing = t || null; $('own-form').hidden = false; $('own-add').hidden = true; $('own-problem').hidden = true; say('');
    for (const f of $('own-form').querySelectorAll('[aria-invalid]')) wrong(f);
    $('own-form-h').textContent = t ? `Edit ${nameOf(t)}` : 'Add a trip'; $('own-remove').hidden = !t;
    const last = [...kept.trips].sort((a, b) => b.edited - a.edited)[0];
    from.set(t ? t.from : last?.from || null); $('own-start').value = t?.start || ''; $('own-end').value = t?.end || ''; $('own-end').min = t?.start || $('own-start').min;
    stops = []; $('own-stops').replaceChildren(); if (t) for (const s of t.stops) addStop(s); else addStop();
    $('own-note').value = t?.note || ''; links = []; $('own-links').replaceChildren(); tidyLinks(); for (const l of t?.links || []) addLink(l);
    $('own-form').scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); (from.place ? t ? $('own-form-h') : $('own-start') : from.input).focus({ preventScroll: true });
  }
  function shutForm() { $('own-form').hidden = true; $('own-add').hidden = false; editing = null; }
  $('own-start').addEventListener('change', () => { const s = $('own-start').value; if (dayNo(s) !== null) { $('own-end').min = s; if (!$('own-end').value) $('own-end').value = s; } wrong($('own-start')); tidy(); });
  $('own-end').addEventListener('change', () => { wrong($('own-end')); tidy(); });
  $('own-more').addEventListener('click', () => addStop(null, true));
  $('own-link-more').addEventListener('click', () => addLink(null, true));
  $('own-cancel').addEventListener('click', () => { shutForm(); $('own-add').focus(); });
  $('own-form').addEventListener('submit', async e => {
    e.preventDefault(); await loadIndex(); $('own-problem').hidden = true; for (const f of $('own-form').querySelectorAll('[aria-invalid]')) wrong(f);
    if (!index) { $('own-problem').textContent = 'The list of towns could not be loaded. Check the connection and press Draw this trip again.'; $('own-problem').hidden = false; return; }
    from.settle(); for (const s of stops) s.box.settle();
    const field = at => at === 'from' ? from.input : at === 'start' || at === 'end' ? $('own-' + at) : ((s, on) => on ? s.on : s.box.input)(stops[Math.min(stops.length - 1, +at.split('-')[1])], at.startsWith('on'));
    const r = checkTrip({ id: editing?.id, edited: Date.now(), from: from.place, start: $('own-start').value, end: $('own-end').value, stops: stops.map((s, k) => s.box.place && { ...s.box.place, by: s.by.value, ...(k ? { on: s.on.value } : {}) }), note: $('own-note').value, links: links.map(l => ({ url: l.url.value, name: l.name.value })) });
    if (r.error) { const f = field(r.at); wrong(f, f.value.trim() && r.at.startsWith('stop') && /^Choose a place/.test(r.error) ? 'Pick this place from the list as you type. Not there? Add its coordinates after the name.' : f.value.trim() && r.at === 'from' ? 'Pick this town from the list as you type.' : r.error); f.focus(); return; }
    const odd = links.find(l => (l.url.value.trim() || l.name.value.trim()) && !cleanLink({ url: l.url.value }));
    if (odd) { wrong(odd.url, odd.url.value.trim() ? 'This is not a web address that can be opened. Copy it from the browser, starting with https://.' : 'Add the address of this link, or remove it.'); odd.url.focus(); return; }
    let full = false, other = null; const was = editing;
    const done = change(list => { other = clash(r.trip, list); if (other) return null; const rest = list.filter(t => t.id !== r.trip.id); full = rest.length >= LIMITS.trips; return full ? null : [...rest, r.trip]; }, r.trip);
    if (!done) { if (full) { $('own-problem').textContent = `This page keeps up to ${LIMITS.trips} trips.`; $('own-problem').hidden = false; } else { wrong($('own-start'), `These days overlap your trip to ${nameOf(other)} (${dates(other)}). Change the dates, or add the place to that trip.`); $('own-start').focus(); } return; }
    shutForm(); say(saved ? `${nameOf(r.trip)} ${was ? 'updated' : 'added'}.` : `${nameOf(r.trip)} is on the map.`); $('own-add').focus({ preventScroll: true });
    await drawn; $('own').scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });     // the page above has grown by now
  });
  const bringBack = gone => () => change(list => mergeTrips(list, gone).trips, gone[0]);
  $('own-remove').addEventListener('click', () => { const t = editing; change(list => list.filter(x => x.id !== t.id)); shutForm(); say(`${nameOf(t)} removed.`, bringBack([t])); $('own-undo').focus({ preventScroll: true }); });
  $('own-undo').addEventListener('click', () => { const back = undo; say('Brought back.'); back?.(); $('own-add').focus({ preventScroll: true }); });
  $('own-add').addEventListener('click', () => openForm());

  let sure = 0;
  $('own-clear').addEventListener('click', () => {
    const b = $('own-clear'); if (!sure) { b.textContent = `Press again to remove ${plural(kept.trips.length, 'trip')}`; sure = setTimeout(() => { sure = 0; b.textContent = 'Remove all'; }, 6000); return; }
    clearTimeout(sure); sure = 0; b.textContent = 'Remove all'; const gone = kept.trips;
    if (saved) store.wipe(); kept = { ...store.read(), trips: [], changes: 0, backed: 0, lost: 0 }; shutForm(); draw(); changed(null); say('All your added trips are removed.', bringBack(gone)); $('own-undo').focus({ preventScroll: true });
  });
  draw();
  return { list: () => kept.trips, openForm: () => openForm(), mark(ids) { replaced = new Set(ids); draw(); } };
}
