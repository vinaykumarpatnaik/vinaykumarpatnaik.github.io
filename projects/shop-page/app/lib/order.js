// Basket sums, checks and the WhatsApp message.
import { clean } from './text.js';
import { formatMoney } from './money.js';
import { orderTimes, showDay, showTime } from './hours.js';

export const MAX_QTY = 50, MAX_LINES = 40;
const MAX_LINK = 8000;

export const itemOf = (shop, line) => shop.menu[line.c].items[line.i];
export const startPrice = item => item.price + item.options.filter(o => o.pick === 'one')
  .reduce((sum, o) => sum + Math.min(...(o.choices.some(c => !c.soldOut) ? o.choices.filter(c => !c.soldOut) : o.choices).map(c => c.extra)), 0);
export const chosen = (item, line) => item.options.flatMap((o, i) => (line.picks[i] ?? []).map(n => o.choices[n]));
export const unitPrice = (item, line) => item.price + chosen(item, line).reduce((sum, c) => sum + c.extra, 0);
export const lineKey = line => JSON.stringify([line.c, line.i, line.picks]);

export function totals(shop, basket, method) {
  const items = basket.reduce((sum, l) => sum + unitPrice(itemOf(shop, l), l) * l.qty, 0);
  const fee = method === 'delivery' ? shop.delivery.fee : 0;
  return { count: basket.reduce((n, l) => n + l.qty, 0), items, fee, total: items + fee };
}

// The key figures under the opening status: [figure, meaning].
export function facts(shop) {
  const cash = n => formatMoney(n, shop.currency, shop.locale), { fee, minimum, available } = shop.delivery;
  return [
    shop.ordering.minutesNeeded > 0 && [`${shop.ordering.minutesNeeded} min`, 'to make an order'],
    available && [fee ? cash(fee) : 'Free', minimum ? `delivery, from ${cash(minimum)}` : 'delivery'],
  ].filter(Boolean);
}

// Returns { field: message }. Empty when the order is ready to preview.
export function checkOrder(shop, basket, d, date) {
  const e = {};
  if (!basket.length) e.basket = 'Your basket is empty.';
  if (basket.length > MAX_LINES || basket.some(l => !Number.isInteger(l.qty) || l.qty < 1 || l.qty > MAX_QTY)) e.basket = 'This order is too big for the page. Please contact us.';
  if (!['pickup', 'delivery'].includes(d.method) || !shop[d.method].available) e.method = 'Choose pickup or delivery.';
  if (d.method === 'delivery') {
    const short = shop.delivery.minimum - totals(shop, basket).items;
    if (short > 0) e.method = `Delivery starts at ${formatMoney(shop.delivery.minimum, shop.currency, shop.locale)}. Add ${formatMoney(short, shop.currency, shop.locale)} more, or choose pickup.`;
    if (!clean(d.address, 200)) e.address = 'Write the delivery address.';
  }
  if (!clean(d.name, 60)) e.name = 'Write a name for the order.';
  const times = orderTimes(shop, date);
  if (d.time === 'asap' ? !times.asap : !times.slots.includes(Number(d.time))) e.time = 'That time is not available. Choose another.';
  return e;
}

export function buildMessage(shop, basket, d) {
  const cash = n => formatMoney(n, shop.currency, shop.locale);
  const delivery = d.method === 'delivery', sum = totals(shop, basket, d.method);
  const when = d.time === 'asap' ? 'as soon as possible' : `${showDay(Number(d.time), shop.locale)}, ${showTime(Number(d.time), shop.locale)}`;
  const out = [];
  if (shop.demo) out.push('DEMO, NOT A REAL ORDER');
  out.push(`Order for ${shop.name}`, '', `${delivery ? 'Delivery' : 'Pickup'}: ${when}`, `Name: ${clean(d.name, 60)}`);
  if (delivery) out.push(`Address: ${clean(d.address, 200)}`);
  out.push('');
  for (const l of basket) {
    const item = itemOf(shop, l);
    out.push(`${l.qty} x ${item.name}: ${cash(unitPrice(item, l) * l.qty)}`);
    item.options.forEach((o, i) => {
      const names = (l.picks[i] ?? []).map(n => o.choices[n].name);
      if (names.length) out.push(`   ${o.name}: ${names.join(', ')}`);
    });
  }
  out.push('');
  if (delivery) out.push(`Delivery fee: ${cash(sum.fee)}`);
  out.push(`Estimated total: ${cash(sum.total)}`);
  const allergies = clean(d.allergies, 200), notes = clean(d.notes, 300);
  if (allergies) out.push('', `ALLERGIES: ${allergies}`);
  if (notes) out.push('', `Notes: ${notes}`);
  out.push('', 'Please confirm the price and time.');
  return out.join('\n');
}

// Returns null while no real number is set, so there is never a link to open.
export function whatsAppLink(number, message) {
  if (!/^[1-9]\d{7,14}$/.test(number ?? '')) return null;
  const link = `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
  if (link.length > MAX_LINK) throw new RangeError('This order is too long for one message. Shorten the notes or split the order.');
  return link;
}
