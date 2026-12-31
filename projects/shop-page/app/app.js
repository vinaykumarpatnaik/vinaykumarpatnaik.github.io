import { readJson, readShop } from './lib/shop.js';
import { formatMoney } from './lib/money.js';
import { DAYS, describeHours, hoursOn, isoDay, orderTimes, relativeDay, shopNow, showDay, showTime, showWeekday, status } from './lib/hours.js';
import { MAX_LINES, MAX_QTY, buildMessage, checkOrder, chosen, facts, itemOf, lineKey, startPrice, totals, unitPrice, whatsAppLink } from './lib/order.js';

const $ = id => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';

// Builds elements. Text always goes in as text, never as HTML.
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node && k !== 'form') node[k] = v;
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat().filter(x => x !== null && x !== undefined && x !== false && x !== ''));
  return node;
}
function drawing(name, className = 'art') {
  const svg = document.createElementNS(SVG, 'svg'), use = document.createElementNS(SVG, 'use');
  svg.setAttribute('class', className); svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `drawings.svg#${name.replace(/ /g, '-')}`);
  svg.append(use);
  return svg;
}
function plus() {
  const svg = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', 'M12 5v14M5 12h14');
  svg.append(path);
  return svg;
}

let shop, basket = [], draft = null, step = 'basket', sent = false;
const cash = n => formatMoney(n, shop.currency, shop.locale);
const say = text => { $('say').textContent = text; };
const method = () => document.querySelector('input[name="method"]:checked')?.value;

function showProblem(title, text, lists) {
  $('problem').hidden = false;
  $('problem-title').textContent = title;
  $('problem-text').textContent = text;
  $('problem-list').replaceChildren(...lists.filter(l => l.items.length).flatMap(l => [el('h3', {}, l.title), el('ul', {}, l.items.map(x => el('li', {}, x)))]));
}

// A part of the page has an address such as ?menu-bowls. An older one, #menu-bowls, becomes that.
const PLACE = /^[a-z][a-z0-9-]*$/, placeIn = search => { const name = search.slice(1); return PLACE.test(name) && name !== 'check' ? document.getElementById(name) : null; };
function toPlace(behavior) {
  const old = location.hash.slice(1);
  if (PLACE.test(old) && document.getElementById(old)) history.replaceState(null, '', location.pathname + '?' + old);
  placeIn(location.search)?.scrollIntoView({ behavior });
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href]'), part = a && a.origin === location.origin && a.pathname === location.pathname && (a.classList.contains('skip') ? $('menu') : placeIn(a.search));
  if (!part || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (!a.classList.contains('skip') && location.search !== a.search) history.pushState(null, '', a.pathname + a.search);
  part.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches || a.classList.contains('skip') ? 'instant' : 'smooth' });
  part.tabIndex = -1; part.focus({ preventScroll: true });
});
addEventListener('popstate', () => toPlace('instant'));

let moved = false; for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, () => { moved = true; }, { once: true, passive: true });
async function start() {
  let result;
  try {
    const response = await fetch('shop.json');
    if (!response.ok) throw new Error();
    const read = readJson(await response.text());
    result = read.error ? { errors: [read.error], warnings: [], shop: null } : readShop(read.data);
  } catch {
    return broken('The menu could not be loaded.', 'Check your connection and reload the page. You can also contact us using the details below.', []);
  }
  if (!result.shop) {
    return broken('The menu is being updated.', 'Please contact us using the details below to order.',
      [{ title: `For the shop owner: fix ${result.errors.length === 1 ? 'this' : `these ${result.errors.length} things`} in shop.json`, items: result.errors }]);
  }
  shop = result.shop;
  if (new URLSearchParams(location.search).has('check')) {
    const notes = [...result.warnings];
    if (!shop.whatsapp) notes.unshift('whatsapp: no real number is set, so ordering is switched off.');
    showProblem(notes.length ? 'shop.json works, with notes.' : 'shop.json has no mistakes.', 'Only you see this check, because the address ends in ?check.', [{ title: 'Worth a look', items: notes }]);
  }
  drawShop(); drawMenu(); drawBasket(); drawStatus(); setupForm();
  if (!moved) toPlace('instant');   // the menu was not there yet when the page opened
  setInterval(drawStatus, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) drawStatus(); });
}

function broken(title, text, lists) {
  $('jump').hidden = true;
  $('menu').replaceChildren(el('p', { className: 'soft' }, 'No menu to show right now.'));
  const line = $('status'); line.textContent = title; line.dataset.state = 'error';
  showProblem(lists.length ? 'What to do' : 'Nothing was ordered.', text, lists);
}

function drawShop() {
  document.documentElement.dataset.accent = shop.accent;
  document.title = `${shop.name}: menu and orders`;
  $('shop-name').textContent = shop.name;
  $('demo-pill').textContent = shop.demo ? 'Demo, not a real shop' : '';
  $('tagline').textContent = shop.tagline;
  $('allergen-note').textContent = shop.allergenNote || 'Ask us about allergens before you order.';
  const row = (label, node) => el('div', {}, el('dt', {}, label), el('dd', {}, node));
  const c = shop.contact, dial = c.phone.replace(/[^\d+]/g, '');
  $('contact').replaceChildren(...[
    c.phone && row('Phone', /^\+?0+$/.test(dial) ? c.phone : el('a', { href: `tel:${dial}` }, c.phone)),
    c.email && row('Email', el('a', { href: `mailto:${c.email}` }, c.email)),
    c.address && row('Address', c.address),
  ].filter(Boolean));
  $('zone').textContent = `Times are local to the shop (${shop.timeZone.replace(/_/g, ' ')}).`;
  $('facts').replaceChildren(...facts(shop).map(([figure, label]) => el('div', {}, el('dt', {}, label), el('dd', {}, figure))));
}

function drawStatus() {
  const now = new Date(), s = status(shop, now), line = $('status');
  let text;
  if (s.open) text = s.until === null ? 'Open all day.' : `Open until ${showTime(s.until, shop.locale)}.`;
  else if (s.next === null) text = 'Closed for now.';
  else text = `Closed until ${showTime(s.next, shop.locale)}${relativeDay(s.next, s.now, shop.locale) === 'today' ? '' : ' ' + relativeDay(s.next, s.now, shop.locale)}.`;
  if (line.textContent !== text) line.textContent = text;
  line.dataset.state = s.open ? 'open' : 'closed';
  $('hero-use').setAttribute('href', `drawings.svg#${s.open ? 'open' : 'closed'}`);
  $('hero-art').dataset.ready = '';

  // Opening hours for the next seven days, so special dates show up in place.
  const today = Math.floor(shopNow(now, shop.timeZone) / 1440), key = isoDay(today) + s.open;
  if ($('hours').dataset.key !== key) {
    $('hours').dataset.key = key;
    $('hours').replaceChildren(...DAYS.map((_, i) => {
      const day = today + i, special = isoDay(day) in shop.specialDates;
      return el('div', {}, el('dt', {}, showWeekday(day, shop.locale)), el('dd', {}, describeHours(hoursOn(shop, day), shop.locale)),
        i === 0 ? el('dd', {}, el('span', { className: 'pill' }, s.open ? 'Open now' : 'Today')) : special && el('dd', { className: 'soft' }, showDay(day * 1440, shop.locale)));
    }));
  }
  if (step === 'details') fillTimes();
}

const allergenText = item => (item.allergens ? `Allergens: ${item.allergens}` : 'Allergens: ask us');

// An address for each part of the menu, such as ?menu-bowls.
const placeOf = (c, i) => `menu-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || i + 1}`;
function hereLink(id, name) {
  const link = document.querySelector('.visit .here').cloneNode(true);
  link.setAttribute('href', `?${id}`); link.setAttribute('aria-label', `Link to ${name}`);
  return link;
}

function drawMenu() {
  $('jump').hidden = shop.menu.length < 2;
  $('jump-row').replaceChildren(...shop.menu.map((c, i) => el('a', { href: `?${placeOf(c, i)}` }, c.name)));
  $('menu').replaceChildren(...shop.menu.map((c, ci) => el('section', { className: 'group', id: `group-${ci}`, 'aria-labelledby': placeOf(c, ci) },
    el('div', { className: 'titled' }, el('h2', { id: placeOf(c, ci) }, c.name), hereLink(placeOf(c, ci), c.name)), c.note && el('p', { className: 'soft' }, c.note),
    el('ul', {}, c.items.map((item, ii) => {
      let art = drawing(item.drawing);
      if (item.picture) {
        art = el('img', { className: 'art', src: `images/${item.picture}`, alt: '', loading: 'lazy', width: 60, height: 60 });
        art.addEventListener('error', () => art.replaceWith(drawing(item.drawing)));
      }
      const from = item.options.some(o => o.pick === 'one' && new Set(o.choices.map(x => x.extra)).size > 1);
      return el('li', { className: item.soldOut ? 'dish sold' : 'dish' }, art,
        el('div', {}, el('h3', {}, item.name), item.description && el('p', {}, item.description), el('p', { className: 'soft' }, allergenText(item))),
        el('div', { className: 'dish-side' }, el('span', { className: 'price' }, from && el('small', {}, 'from'), cash(startPrice(item))),
          item.soldOut ? el('span', { className: 'pill' }, 'Sold out') : el('button', { type: 'button', className: 'add', id: `add-${ci}-${ii}`, onclick: () => (item.options.length ? openItem(ci, ii) : quickAdd(ci, ii)) }, plus())));
    })))));
  markAdded();
}

function markAdded() {
  shop.menu.forEach((c, ci) => c.items.forEach((item, ii) => {
    const button = $(`add-${ci}-${ii}`);
    if (!button) return;
    const n = basket.filter(l => l.c === ci && l.i === ii).reduce((sum, l) => sum + l.qty, 0);
    button.classList.toggle('has', n > 0);
    button.replaceChildren(n ? String(n) : plus());
    button.setAttribute('aria-label', `${item.options.length ? 'Choose' : 'Add'} ${item.name}${n ? `, ${n} in your basket` : ''}`);
  }));
}

function addLine(line) {
  const same = basket.find(l => lineKey(l) === lineKey(line));
  if (same) {
    if (same.qty + line.qty > MAX_QTY) { say(`${MAX_QTY} is the most you can order of one thing.`); return false; }
    same.qty += line.qty;
  } else if (basket.length >= MAX_LINES) { say('Your basket is full. Please contact us for a bigger order.'); return false; }
  else basket.push(line);
  changed();
  say(`${line.qty} ${itemOf(shop, line).name} added. ${totals(shop, basket).count} in your basket.`);
  const button = $(`add-${line.c}-${line.i}`);
  for (const b of [button, $('bar')]) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  return true;
}
const quickAdd = (c, i) => addLine({ c, i, picks: [], qty: 1 });
function changed() { sent = false; drawBasket(); markAdded(); } // a changed basket is a new message

function setQty(line, qty) {
  if (qty < 1) basket = basket.filter(l => l !== line); else line.qty = Math.min(qty, MAX_QTY);
  changed();
}

function stepper(value, name, set, min = 0) {
  const part = (sign, label, next, off) => el('button', { type: 'button', disabled: off, 'aria-label': `${label} ${name}`, 'data-key': `${label} ${name}`, onclick: () => set(next) }, sign);
  return [part('\u2212', 'One less', value - 1, value <= min), el('output', {}, String(value)), part('+', 'One more', value + 1, value >= MAX_QTY)];
}

function basketView() {
  if (!basket.length) return [el('div', { className: 'empty' }, drawing('plate', ''), el('p', {}, 'Your plate is empty. Press + next to a dish to start.'))];
  const sum = totals(shop, basket);
  return [
    el('ul', { className: 'lines' }, basket.map(line => {
      const item = itemOf(shop, line), picks = chosen(item, line).map(c => c.name).join(', ');
      return el('li', {}, el('div', {}, el('b', {}, item.name), picks && el('span', { className: 'soft' }, picks)), el('span', {}, cash(unitPrice(item, line) * line.qty)),
        el('div', { className: 'stepper' }, stepper(line.qty, item.name + (picks ? `, ${picks}` : ''), q => setQty(line, q))));
    })),
    el('dl', { className: 'sums' }, el('div', { className: 'total' }, el('dt', {}, shop.delivery.available && shop.delivery.fee ? 'Total before delivery' : 'Estimated total'), el('dd', {}, cash(sum.total)))),
  ];
}

function drawBasket() {
  const active = document.activeElement?.dataset?.key, inside = document.activeElement?.closest('#tile, #step-basket')?.id;
  const sum = totals(shop, basket);
  $('tile').hidden = false;
  $('tile').replaceChildren(el('h2', {}, 'Your basket'), ...basketView(), basket.length ? el('button', { type: 'button', className: 'button', onclick: () => openOrder('details') }, 'Continue') : '');
  $('step-basket').replaceChildren(...basketView());
  $('bar').hidden = !basket.length;
  $('bar').replaceChildren(el('span', { className: 'count' }, String(sum.count)), 'View basket', el('span', { className: 'sum' }, cash(sum.total)));
  if (step === 'basket' && $('order-sheet').open) drawFoot();
  if (inside) ([...$(inside).querySelectorAll('[data-key]')].find(b => b.dataset.key === active && !b.disabled) ?? $(inside).querySelector('button') ?? $('order-title')).focus();
}

function openItem(c, i) {
  const item = shop.menu[c].items[i];
  draft = { c, i, picks: item.options.map(o => (o.pick === 'one' ? [o.choices.findIndex(x => !x.soldOut)] : [])), qty: 1 };
  $('item-title').textContent = item.name;
  $('item-text').textContent = item.description;
  $('item-allergens').textContent = allergenText(item);
  $('item-options').replaceChildren(...item.options.map((o, oi) => el('fieldset', {}, el('legend', {}, o.name),
    o.choices.map((ch, hi) => el('label', { className: 'choice' },
      el('input', { type: o.pick === 'one' ? 'radio' : 'checkbox', name: `option-${oi}`, value: String(hi), checked: draft.picks[oi].includes(hi), disabled: ch.soldOut }),
      el('span', {}, ch.name), el('span', {}, ch.soldOut ? 'Sold out' : ch.extra ? `+${cash(ch.extra)}` : ''))))));
  drawDraft();
  $('item-sheet').showModal();
  $('item-sheet').querySelector('.sheet-body').scrollTop = 0;
}
function drawDraft() {
  const key = document.activeElement?.dataset?.key, item = itemOf(shop, draft);
  $('item-qty').replaceChildren(...stepper(draft.qty, item.name, q => { draft.qty = q; drawDraft(); }, 1));
  $('item-add').textContent = `Add ${cash(unitPrice(item, draft) * draft.qty)}`;
  if (key) ([...$('item-qty').querySelectorAll('button')].find(b => b.dataset.key === key && !b.disabled) ?? $('item-qty').querySelector('button:not(:disabled)'))?.focus();
}
$('item-form').addEventListener('change', () => {
  draft.picks = draft.picks.map((_, i) => [...document.querySelectorAll(`input[name="option-${i}"]:checked`)].map(x => Number(x.value)));
  drawDraft();
});
$('item-form').addEventListener('submit', e => { e.preventDefault(); if (addLine(draft)) $('item-sheet').close(); });

function openOrder(to) {
  goTo(sent ? 'done' : to);
  $('order-sheet').showModal();
  $('order-title').focus();
}
const TITLES = { basket: 'Your basket', details: 'Pickup or delivery', preview: 'Check your message', done: 'Order written.' };
function goTo(next) {
  step = next;
  for (const name of Object.keys(TITLES)) $(`step-${name}`).hidden = name !== step;
  $('order-title').textContent = TITLES[step];
  if (step === 'details') fillTimes();
  drawFoot();
  $('order-sheet').querySelector('.sheet-body').scrollTop = 0;
  if ($('order-sheet').open) $('order-title').focus();
}
function drawFoot() {
  const foot = $('order-foot'), button = (label, go, quiet) => el('button', { type: 'button', className: quiet ? 'button quiet' : 'button', onclick: go }, label);
  if (step === 'basket') foot.replaceChildren(basket.length ? button('Continue', () => goTo('details')) : button('Back to the menu', () => $('order-sheet').close()));
  if (step === 'details') foot.replaceChildren(button('Back', () => goTo('basket'), true), el('button', { className: 'button', type: 'submit', form: 'step-details', id: 'to-preview' }, `Preview ${cash(totals(shop, basket, method()).total)}`));
  if (step === 'done') foot.replaceChildren(button('Back to message', () => { sent = false; showPreview(); }, true), button('New order', () => { basket = []; sent = false; step = 'basket'; $('step-details').reset(); syncMethod(); changed(); $('order-sheet').close(); }));
}

function setupForm() {
  const ways = ['pickup', 'delivery'].filter(w => shop[w].available);
  $('method-row').replaceChildren(...ways.map((w, i) => el('label', {}, el('input', { type: 'radio', name: 'method', value: w, defaultChecked: i === 0 }), w === 'pickup' ? 'Pickup' : 'Delivery')));
  $('method-row').addEventListener('change', syncMethod);
  $('zone-note').textContent = $('zone').textContent;
  syncMethod();
}
function syncMethod() {
  const way = method();
  $('address-field').hidden = way !== 'delivery';
  $('method-note').textContent = [way === 'delivery' && (shop.delivery.fee ? `Delivery costs ${cash(shop.delivery.fee)}.` : 'Delivery is free.'), shop[way].note].filter(Boolean).join(' ');
  showErrors({});
  if (step === 'details') drawFoot();
}
function fillTimes() {
  const { asap, slots } = orderTimes(shop, new Date()), select = $('time'), key = `${asap}|${slots[0]}|${slots.length}`;
  if (select.dataset.key === key) return;
  const old = select.value, groups = new Map();
  for (const t of slots) { const d = Math.floor(t / 1440); groups.set(d, [...(groups.get(d) ?? []), t]); }
  select.replaceChildren(...[
    asap && el('option', { value: 'asap' }, 'As soon as possible'),
    ...[...groups].map(([d, list]) => el('optgroup', { label: showDay(d * 1440, shop.locale) }, list.map(t => el('option', { value: String(t) }, `${showWeekday(d, shop.locale, 'short')} ${showTime(t, shop.locale)}`)))),
    !asap && !slots.length && el('option', { value: '' }, 'No times available. Please contact us'),
  ].filter(Boolean));
  select.dataset.key = key;
  if ([...select.options].some(o => o.value === old)) select.value = old;
  else if (old) $('error-time').textContent = 'Your earlier time has passed. Check the new one.';
}
const details = () => ({ method: method(), ...Object.fromEntries(['address', 'time', 'name', 'allergies', 'notes'].map(k => [k, $(k).value])) });
function showErrors(errors) {
  for (const k of ['method', 'address', 'time', 'name', 'basket']) {
    $(`error-${k}`).textContent = errors[k] ?? '';
    if (k !== 'basket' && k !== 'method') errors[k] ? $(k).setAttribute('aria-invalid', 'true') : $(k).removeAttribute('aria-invalid');
  }
  const first = ['method', 'address', 'time', 'name'].find(k => errors[k]);
  if (first) (first === 'method' ? document.querySelector('input[name="method"]:checked') : $(first)).focus();
}
// A corrected field loses its error at once.
$('step-details').addEventListener('input', e => {
  const note = $(`error-${e.target.id}`);
  if (note) { note.textContent = ''; e.target.removeAttribute('aria-invalid'); }
});
$('step-details').addEventListener('submit', e => {
  e.preventDefault();
  const errors = checkOrder(shop, basket, details(), new Date());
  showErrors(errors);
  if (Object.keys(errors).length) say(Object.values(errors).join(' ')); else showPreview();
});

function showPreview() {
  goTo('preview');
  const message = buildMessage(shop, basket, details());
  $('message').textContent = message;
  $('preview-lead').textContent = 'This is what the shop would get.';
  $('setup').hidden = Boolean(shop.whatsapp);
  $('error-link').textContent = '';
  let link = null;
  try { link = whatsAppLink(shop.whatsapp, message); } catch (e) { $('error-link').textContent = e.message; }
  $('order-foot').replaceChildren(el('button', { type: 'button', className: 'button quiet', onclick: () => goTo('details') }, 'Back'), link
    ? el('a', { className: 'button', id: 'open-whatsapp', href: link, target: '_blank', rel: 'noopener noreferrer', onclick: recheck }, 'Open WhatsApp')
    : el('button', { type: 'button', className: 'button', disabled: true }, shop.whatsapp ? 'Open WhatsApp' : 'Ordering is off'));
}
// The preview may have been left open for hours, so check the time again before leaving.
function recheck(e) {
  const errors = checkOrder(shop, basket, details(), new Date());
  if (Object.keys(errors).length) { e.preventDefault(); goTo('details'); showErrors(errors); return; }
  sent = true;
  setTimeout(() => goTo('done'), 300);
}

$('bar').addEventListener('click', () => openOrder('basket'));
for (const sheet of document.querySelectorAll('dialog')) {
  sheet.querySelector('[data-close]').addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
}
start();
