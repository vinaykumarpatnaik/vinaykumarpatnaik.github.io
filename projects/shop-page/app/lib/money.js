// Money is always a whole number of the smallest unit (cents, pence). No decimals are ever calculated.
export function minorDigits(currency) {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
}

// "12.50" becomes 1250. Works on the digits as text. Throws an Error with advice for the owner.
export function parseMoney(text, digits = 2) {
  const example = digits ? '"8.' + '5'.padEnd(digits, '0') + '"' : '"850"';
  if (typeof text === 'number') throw new Error(`put quote marks round the price, like ${example}`);
  if (typeof text !== 'string' || !text.trim()) throw new Error(`write a price like ${example}`);
  const t = text.trim();
  if (/^-/.test(t)) throw new Error('a price cannot be below zero');
  if (/,/.test(t)) throw new Error(`use a dot, not a comma, and no commas in thousands, like ${example}`);
  const m = /^(\d{1,9})(?:\.(\d+))?$/.exec(t);
  if (!m) throw new Error(`use only digits and a dot, without a currency sign, like ${example}`);
  const part = m[2] ?? '';
  if (part.length > digits) {
    throw new Error(digits ? `use at most ${digits} digits after the dot` : 'this currency has no digits after a dot');
  }
  return Number(m[1] + part.padEnd(digits, '0'));
}

const cache = new Map();
export function formatMoney(minor, currency, locale) {
  if (!Number.isSafeInteger(minor) || minor < 0) throw new RangeError('Money must be a whole number');
  const key = locale + '|' + currency;
  if (!cache.has(key)) {
    cache.set(key, new Intl.NumberFormat(locale, { style: 'currency', currency, numberingSystem: 'latn' }));
  }
  const digits = minorDigits(currency);
  const text = String(minor).padStart(digits + 1, '0');
  const major = BigInt(digits ? text.slice(0, -digits) : text);
  return cache.get(key).formatToParts(major)
    .map(p => (p.type === 'fraction' ? text.slice(-digits) : p.value)).join('').replace(/[\u00A0\u202F]/g, ' ');
}
