// Demo only: a pretend room inside this page. It makes no network requests at all.
import { cleanAnswer, dayIn, dayNumber, nextDayAt } from './rules.js';

export const HOME = 'room.demo';
export const LOOK_EVERY = 1500;
export class ApiError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const today = () => dayIn(timeZone, Date.now());
const back = n => new Date((dayNumber(today()) - n) * 86400000).toISOString().slice(0, 10);
const THINKS_FOR = 5000;   // Mina answers five seconds after you

function start() {
  return [
    { day: back(0), question: 'What small thing went right today?', mine: null, hers: 'I found the good pen. It was behind my ear.', at: Infinity },
    { day: back(1), question: 'What sound tells you that you are home?', mine: null, hers: 'The third stair. It complains, then the cat complains about the stair.', at: 0 },
    { day: back(2), question: 'What would our shop sell if we ran one together?', mine: 'Umbrellas that never get lost.', hers: 'Soup in the window, bicycles out the back.', at: 0 },
    { day: back(3), question: 'What is something you own two of, for no good reason?', mine: 'Rice cookers.', hers: 'Tape measures. I can never find either.', at: 0 },
    { day: back(5), question: 'Which place would you show me first if I visited tomorrow?', mine: 'The footbridge at six in the evening.', hers: 'The bakery that closes when it runs out.', at: 0 },
  ];
}
let days = start();

function view(d) {
  const answered = Date.now() >= d.at, open = d.mine !== null && answered;
  return { day: d.day, question: d.question, mine: d.mine, partnerAnswered: answered, open, canAnswer: !open, ...(open && { theirs: d.hers }) };
}
function room() {
  const [now, ...past] = days.map(view);
  return { timeZone, signedIn: true, devices: [], nextAt: nextDayAt(timeZone, Date.now()), you: { name: 'You' }, partner: { name: 'Mina' }, openedCount: [now, ...past].filter(d => d.open).length, today: now, history: { days: past, more: false } };
}
export async function api(method, path, { body } = {}) {
  if (method === 'DELETE') { days = start(); return { deleted: true }; }
  if (method === 'PUT') {
    const d = days.find(x => path.endsWith('/' + x.day));
    if (!d) throw new ApiError('day_closed', 409);
    if (view(d).open) throw new ApiError('already_open', 409);
    try { d.mine = cleanAnswer(body.text); } catch { throw new ApiError('bad_answer', 400); }
    if (d.at === Infinity) d.at = Date.now() + THINKS_FOR;
  }
  return room();
}
