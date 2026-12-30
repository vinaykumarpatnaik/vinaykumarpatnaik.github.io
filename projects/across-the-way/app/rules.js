// Pure rules with no storage and no network, so they can be tested directly.

export const LIMITS = {
  bodyBytes: 4096,
  answerChars: 600,
  nameChars: 24,
  lateDays: 7,          // today plus the six days before it
  historyPage: 30,
  inviteMs: 7 * 86400000,
  expiryMs: 90 * 86400000,
  deviceLinkMs: 10 * 60000,
  devices: 5,           // per person
  writesPerMinute: 20,  // per device, counted inside the room
};

export class Refusal extends Error {
  /** `event` is what the log says when that should differ from what the visitor is told. */
  constructor(status, code, event = code) { super(code); this.status = status; this.code = code; this.event = event; }
}

const ID = /^[A-Za-z0-9_-]{22}$/;      // 16 random bytes
const SECRET = /^[A-Za-z0-9_-]{43}$/;  // 32 random bytes
export const isRoomId = v => typeof v === 'string' && ID.test(v);
export const isSecret = v => typeof v === 'string' && SECRET.test(v);

/** Accept an object with exactly these keys, each one a string. */
export function strictObject(value, keys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Refusal(400, 'bad_request');
  const got = Object.keys(value);
  if (got.length !== keys.length || !keys.every(k => Object.hasOwn(value, k) && typeof value[k] === 'string')) {
    throw new Refusal(400, 'bad_request');
  }
  return value;
}

// Characters that draw nothing. Two of them join letters in Persian and build emoji, and one picks emoji style, so those stay allowed in names.
const BLANK = /[\p{Default_Ignorable_Code_Point}\u2800]/gu;
const HIDDEN_IN_NAME = /[\p{Cc}\p{Zl}\p{Zp}\u2800]|(?![\u200c\u200d\ufe0f])\p{Default_Ignorable_Code_Point}/u;
const visible = text => /[\p{L}\p{N}\p{P}\p{S}]/u.test(text.replace(BLANK, ''));
const CONTROL_IN_ANSWER = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;

export function cleanName(raw) {
  if (!raw.isWellFormed()) throw new Refusal(400, 'bad_name');
  const name = raw.normalize('NFC').trim();
  if (!visible(name) || HIDDEN_IN_NAME.test(name) || [...name].length > LIMITS.nameChars) throw new Refusal(400, 'bad_name');
  return name;
}

export function cleanAnswer(raw) {
  if (!raw.isWellFormed()) throw new Refusal(400, 'bad_answer');
  const text = raw.replace(/\r\n?|[\u2028\u2029]/g, '\n').trim();
  if (!visible(text) || CONTROL_IN_ANSWER.test(text) || [...text].length > LIMITS.answerChars) throw new Refusal(400, 'bad_answer');
  return text;
}

export function cleanTimeZone(raw) {
  if (!/^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/.test(raw)) throw new Refusal(400, 'bad_time_zone');
  try { return new Intl.DateTimeFormat('en-US', { timeZone: raw }).resolvedOptions().timeZone; }
  catch { throw new Refusal(400, 'bad_time_zone'); }
}

/** The calendar date in a time zone, as YYYY-MM-DD. */
export function dayIn(timeZone, ms) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ms);
  const get = t => parts.find(p => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** The moment the date next changes in a time zone. Daylight saving days can be 23 or 25 hours. */
export function nextDayAt(timeZone, ms) {
  const today = dayIn(timeZone, ms);
  let low = ms, high = ms + 26 * 3600000;
  while (high - low > 500) {
    const mid = Math.floor((low + high) / 2);
    if (dayIn(timeZone, mid) === today) low = mid; else high = mid;
  }
  return Math.round(high / 1000) * 1000;
}

export function dayNumber(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const ms = Date.parse(day + 'T00:00:00Z');
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== day) return null;
  return ms / 86400000;
}

/** Same length strings, compared without stopping early. */
export function sameHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
