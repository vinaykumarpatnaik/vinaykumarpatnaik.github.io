// Reads shop.json, checks every value and explains mistakes in plain words.
import { clean } from './text.js';
import { minorDigits, parseMoney } from './money.js';
import { DAYS, dayNumber, parseHours } from './hours.js';

export const ACCENTS = ['blue', 'green', 'teal', 'orange', 'red', 'pink'];
export const DRAWINGS = ['bowl', 'curry', 'noodles', 'soup', 'flatbread', 'kebab', 'pizza', 'potatoes', 'salad', 'dessert', 'cake', 'cold drink', 'hot drink', 'plate'];

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const KEYS = {
  shop: ['demo', 'name', 'tagline', 'whatsapp', 'siteUrl', 'accent', 'currency', 'locale', 'timeZone', 'contact', 'hours', 'specialDates', 'ordering', 'pickup', 'delivery', 'allergenNote', 'menu'],
  contact: ['phone', 'email', 'address'],
  ordering: ['minutesNeeded', 'slotMinutes', 'daysAhead'],
  pickup: ['available', 'note'],
  delivery: ['available', 'fee', 'minimum', 'note'],
  category: ['category', 'note', 'items'],
  item: ['name', 'description', 'price', 'allergens', 'drawing', 'picture', 'soldOut', 'options'],
  option: ['name', 'pick', 'choices'],
  choice: ['name', 'extra', 'soldOut'],
};

function distance(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

// Returns { data } or { error } with the likely line and cause.
export function readJson(text) {
  if (text.length > 500000) return { error: 'shop.json is too big. Keep it under 500 KB.' };
  try { return { data: JSON.parse(text) }; } catch (e) {
    const curly = /[\u201C\u201D]/.exec(text), trailing = /,(\s*)[}\]]/.exec(text), missing = /(["}\]]|true|false)[ \t]*\r?\n\s*["{[]/.exec(text);
    let hint = 'Look for a missing comma, quote mark or bracket.';
    let line = Number(/line (\d+)/.exec(e.message)?.[1]) || (/position (\d+)/.test(e.message) ? lineAt(text, +/position (\d+)/.exec(e.message)[1]) : 0);
    if (trailing) { line = lineAt(text, trailing.index); hint = 'There is an extra comma after the last thing in a list. Remove it.'; }
    else if (missing) { line = lineAt(text, missing.index); hint = 'A comma is missing at the end of this line.'; }
    else if (curly) { line = lineAt(text, curly.index); hint = 'It may have curly quote marks. Use straight ones: "'; }
    return { error: `shop.json cannot be read${line ? `. Check line ${line}` : ''}. ${hint}` };
  }
}

// An empty, repeated-digit, counting or officially fictional number means "not set up yet".
export function readWhatsApp(value) {
  if (value === undefined || value === '') return { number: null };
  if (typeof value !== 'string') return { error: 'put quote marks round the number' };
  if (/\(0\)/.test(value)) return { error: 'remove the "(0)" and keep the country code' };
  if (!/^\+?[\d\s().-]+$/.test(value.trim())) return { error: 'use only digits, starting with the country code' };
  const digits = value.replace(/\D/g, '');
  if (/^(\d)\1*$/.test(digits) || '12345678901234567890'.startsWith(digits) || /^1\d{3}55501\d\d$/.test(digits)) return { number: null };
  if (digits.startsWith('0')) return { error: 'start with the country code, not 0. For example 44 for the UK or 1 for the US' };
  if (digits.length < 8 || digits.length > 15) return { error: 'this has the wrong number of digits. Include the country code' };
  return { number: digits };
}

export function readShop(raw) {
  const errors = [], warnings = [];
  const fail = (where, why) => { errors.push(`${where}: ${why}.`); };
  if (!isObject(raw)) return { errors: ['shop.json: the file must start with { and end with }.'], warnings, shop: null };

  const known = (obj, kind, where) => {
    for (const key of Object.keys(obj)) {
      if (KEYS[kind].includes(key)) continue;
      const near = KEYS[kind].find(k => distance(k.toLowerCase(), key.toLowerCase()) <= 2);
      warnings.push(`${where}: "${clean(key, 40)}" is not a setting, so it is ignored.${near ? ` Did you mean "${near}"?` : ''}`);
    }
  };
  const text = (obj, key, where, { need = false, max = 200 } = {}) => {
    const v = obj[key];
    if (v === undefined || v === '') { if (need) fail(where, `"${key}" is missing`); return ''; }
    if (typeof v !== 'string') { fail(where, `"${key}" must be words in quote marks`); return ''; }
    const out = clean(v, max + 1);
    if (out.length > max) fail(where, `"${key}" is too long. Keep it under ${max} letters`);
    if (need && !out) fail(where, `"${key}" is empty`);
    return out.slice(0, max);
  };
  const flag = (obj, key, where, fallback) => {
    if (obj[key] === undefined) return fallback;
    if (typeof obj[key] !== 'boolean') { fail(where, `"${key}" must be true or false, without quote marks`); return fallback; }
    return obj[key];
  };
  const section = (key, need) => {
    if (raw[key] === undefined) { if (need) fail(key, 'this part is missing'); return {}; }
    if (!isObject(raw[key])) { fail(key, 'this part must be inside { }'); return {}; }
    if (KEYS[key]) known(raw[key], key, key);
    return raw[key];
  };
  const list = (obj, key, where, max) => {
    if (!Array.isArray(obj[key]) || !obj[key].length) { fail(where, `"${key}" must be a list with at least one entry, inside [ ]`); return []; }
    if (obj[key].length > max) fail(where, `"${key}" has more than ${max} entries`);
    return obj[key].slice(0, max).filter((x, i) => isObject(x) || fail(`${where}, ${key} ${i + 1}`, 'this must be inside { }'));
  };
  const hoursText = (value, where) => { try { return parseHours(value); } catch (e) { fail(where, e.message); return []; } };

  known(raw, 'shop', 'shop.json');
  const shop = {
    demo: flag(raw, 'demo', 'demo', false),
    name: text(raw, 'name', 'name', { need: true, max: 60 }),
    tagline: text(raw, 'tagline', 'tagline', { max: 140 }),
    allergenNote: text(raw, 'allergenNote', 'allergenNote', { max: 600 }),
  };

  const wa = readWhatsApp(raw.whatsapp);
  if (wa.error) fail('whatsapp', wa.error);
  shop.whatsapp = wa.number ?? null;

  shop.siteUrl = '';
  if (raw.siteUrl !== undefined && raw.siteUrl !== '') {
    try {
      const u = new URL(raw.siteUrl);
      if (u.protocol !== 'https:' || u.username || u.search || u.hash) throw 0;
      shop.siteUrl = u.href.replace(/\/?$/, '/');
    } catch { fail('siteUrl', 'write the full address, like "https://www.example.com"'); }
  }

  shop.accent = raw.accent ?? 'blue';
  if (!ACCENTS.includes(shop.accent)) { fail('accent', `choose one of: ${ACCENTS.join(', ')}`); shop.accent = 'blue'; }

  shop.currency = 'USD';
  const codes = Intl.supportedValuesOf?.('currency');
  if (typeof raw.currency === 'string' && /^[A-Z]{3}$/.test(raw.currency) && (!codes || codes.includes(raw.currency))) shop.currency = raw.currency;
  else fail('currency', 'use a three-letter code in capitals, like "USD", "GBP" or "EUR"');
  const digits = minorDigits(shop.currency);
  const money = (value, where) => { try { return parseMoney(value, digits); } catch (e) { fail(where, e.message); return 0; } };

  shop.locale = 'en-US';
  try { if (typeof raw.locale !== 'string' || !raw.locale) throw 0; shop.locale = Intl.getCanonicalLocales(raw.locale)[0]; }
  catch { fail('locale', 'use a language and country code, like "en-US" or "en-GB"'); }
  shop.timeZone = 'UTC';
  try { if (typeof raw.timeZone !== 'string' || !raw.timeZone) throw 0; new Intl.DateTimeFormat('en', { timeZone: raw.timeZone }); shop.timeZone = raw.timeZone; }
  catch { fail('timeZone', 'use a region and city, like "Europe/London" or "America/New_York"'); }

  if (shop.whatsapp?.length === 10 && ['USD', 'CAD'].includes(shop.currency)) warnings.push('whatsapp: this has 10 digits. US and Canadian numbers need a 1 in front.');

  const contact = section('contact', true);
  shop.contact = { phone: text(contact, 'phone', 'contact', { max: 30 }), email: text(contact, 'email', 'contact', { max: 100 }), address: text(contact, 'address', 'contact') };
  if (shop.contact.phone && !/^\+?[\d\s().-]+$/.test(shop.contact.phone)) fail('contact, phone', 'use only digits, spaces and an optional + at the start');
  if (shop.contact.email && !/^[^\s@<>"'?&]+@[^\s@<>"'?&]+\.[^\s@<>"'?&]+$/.test(shop.contact.email)) fail('contact, email', 'this does not look like an email address');
  if (!shop.contact.phone && !shop.contact.email) fail('contact', 'add a phone number or an email so customers can reach you');

  const hours = section('hours', true);
  shop.hours = {};
  for (const day of DAYS) {
    if (hours[day] === undefined && isObject(raw.hours)) fail(`hours, ${day}`, 'this day is missing. Write "closed" if you do not open');
    shop.hours[day] = hours[day] === undefined ? [] : hoursText(hours[day], `hours, ${day}`);
  }
  for (const key of Object.keys(hours)) if (!DAYS.includes(key)) fail(`hours, "${clean(key, 30)}"`, 'use the full day name in small letters, like "monday"');
  DAYS.forEach((day, i) => {
    const last = shop.hours[day].at(-1), first = shop.hours[DAYS[(i + 1) % 7]][0];
    if (last && first && last.close - 1440 > first.open) fail(`hours, ${day}`, 'closing after midnight overlaps with opening the next day');
  });
  shop.specialDates = Object.create(null);
  for (const [date, value] of Object.entries(section('specialDates'))) {
    if (Number.isNaN(dayNumber(date))) fail(`specialDates, "${clean(date, 30)}"`, 'write the date as year-month-day, like "2027-01-01"');
    else shop.specialDates[date] = hoursText(value, `specialDates, ${date}`);
  }

  const ordering = section('ordering');
  const whole = (key, min, max, fallback) => {
    const v = ordering[key] ?? fallback;
    if (!Number.isInteger(v) || v < min || v > max) { fail(`ordering, ${key}`, `use a whole number from ${min} to ${max}, without quote marks`); return fallback; }
    return v;
  };
  shop.ordering = { minutesNeeded: whole('minutesNeeded', 0, 1440, 30), slotMinutes: whole('slotMinutes', 5, 120, 15), daysAhead: whole('daysAhead', 0, 14, 2) };

  const pickup = section('pickup'), delivery = section('delivery');
  shop.pickup = { available: flag(pickup, 'available', 'pickup', true), note: text(pickup, 'note', 'pickup') };
  shop.delivery = {
    available: flag(delivery, 'available', 'delivery', false), note: text(delivery, 'note', 'delivery'),
    fee: delivery.fee === undefined ? 0 : money(delivery.fee, 'delivery, fee'),
    minimum: delivery.minimum === undefined ? 0 : money(delivery.minimum, 'delivery, minimum'),
  };
  if (!shop.pickup.available && !shop.delivery.available) fail('pickup and delivery', 'at least one must be available');

  const categories = new Set();
  shop.menu = list(raw, 'menu', 'menu', 30).map((c, ci) => {
    const label = `menu, ${clean(c.category, 40) || 'category ' + (ci + 1)}`;
    known(c, 'category', label);
    const name = text(c, 'category', label, { need: true, max: 40 });
    if (categories.has(name.toLowerCase())) fail(label, 'two categories have the same name');
    categories.add(name.toLowerCase());
    const names = new Set();
    return {
      name, note: text(c, 'note', label),
      items: list(c, 'items', label, 100).map((it, ii) => {
        const at = `${label}, ${clean(it.name, 40) || 'item ' + (ii + 1)}`;
        known(it, 'item', at);
        const itemName = text(it, 'name', at, { need: true, max: 80 });
        if (names.has(itemName.toLowerCase())) fail(at, 'two items in this category have the same name');
        names.add(itemName.toLowerCase());
        const picture = text(it, 'picture', at, { max: 80 });
        if (picture && !/^[A-Za-z0-9][A-Za-z0-9_-]*\.(svg|png|jpe?g|webp|avif)$/.test(picture)) {
          fail(`${at}, picture`, 'write only the file name of a picture in public/images, like "soup.jpg", with no spaces');
        }
        const drawing = it.drawing ?? 'plate';
        if (!DRAWINGS.includes(drawing)) fail(`${at}, drawing`, `choose one of: ${DRAWINGS.join(', ')}`);
        const allergens = text(it, 'allergens', at);
        if (!allergens) warnings.push(`${at}: no allergens written, so the page says "ask us".`);
        const options = it.options === undefined ? [] : list(it, 'options', at, 10).map((o, oi) => {
          const oat = `${at}, ${clean(o.name, 40) || 'option ' + (oi + 1)}`;
          known(o, 'option', oat);
          if (o.pick !== 'one' && o.pick !== 'any') fail(oat, '"pick" must be "one" or "any"');
          const choices = list(o, 'choices', oat, 30).map((ch, hi) => {
            const hat = `${oat}, ${clean(ch.name, 40) || 'choice ' + (hi + 1)}`;
            known(ch, 'choice', hat);
            return {
              name: text(ch, 'name', hat, { need: true, max: 60 }), soldOut: flag(ch, 'soldOut', hat, false),
              extra: ch.extra === undefined ? 0 : money(ch.extra, `${hat}, extra`),
            };
          });
          return { name: text(o, 'name', oat, { need: true, max: 40 }), pick: o.pick, choices };
        });
        // Nobody can order an item whose required choice has run out.
        const stuck = options.some(o => o.pick === 'one' && o.choices.length && o.choices.every(x => x.soldOut));
        return {
          name: itemName, description: text(it, 'description', at, { max: 240 }), allergens, drawing, picture, options,
          price: it.price === undefined ? (fail(at, '"price" is missing'), 0) : money(it.price, `${at}, price`),
          soldOut: flag(it, 'soldOut', at, false) || stuck,
        };
      }),
    };
  });
  if (!shop.demo && /pretend|example\.com|sampletown/i.test(JSON.stringify([shop.name, shop.contact]))) warnings.push('contact: some details still look like the demo shop.');
  if (shop.demo && shop.whatsapp) warnings.push('demo: a real WhatsApp number is set but "demo" is still true, so the page says this is not a real shop.');
  return { shop: errors.length ? null : shop, errors, warnings };
}
