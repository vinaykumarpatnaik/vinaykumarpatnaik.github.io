// The address always says what is on the screen, so back, reload, a bookmark or a second tab opens the same thing:
// /today/2026-12-20, /money/2026-11, /goals/2028, /year/2026/sleep, /settings/backup.
// Only dates, years and the app's own names go in it, never anything a person wrote.
import { FIGURES, PARTS, isDate, monthOf, planningYear, todayKey, yearOf, yearRange } from './core.js';
import { here, show } from './place.js';
import * as store from './store.js';
import { setPlace, ui } from './ui.js';

const METRICS = [...PARTS, 'mood', 'money'], KINDS = ['sleep', ...Object.keys(FIGURES)], SPANS = [30, 365];
const YEAR = /^20\d\d$/, MONTH = /^20\d\d-(0[1-9]|1[0-2])$/, SECTION = /^[a-z][a-z0-9-]{0,60}$/;
const usual = { today: { day: null }, money: { month: null }, goals: { goalYear: null }, year: { year: null, metric: 'score', trend: null, span: 90 } };

export const pageName = () => here().split('/')[0];

/** Puts what the address says on the screen. A part that makes no sense is left out. */
export function read() {
  const [page, ...rest] = here().split('/'), now = { ...usual[page], section: null }, today = todayKey();
  for (const part of rest) {
    if (page === 'today' && isDate(part) && part >= '2020-01-01') now.day = part < today ? part : null;
    else if (page === 'money' && MONTH.test(part) && part >= '2020-01') now.month = part === monthOf(today) ? null : part;
    else if (page === 'goals' && YEAR.test(part)) now.goalYear = +part;
    else if (page === 'year' && YEAR.test(part)) now.year = +part === yearOf(today) ? null : +part;
    else if (page === 'year' && METRICS.includes(part)) now.metric = part;
    else if (page === 'year' && part.startsWith('how-') && KINDS.includes(part.slice(4))) now.trend = part.slice(4);
    else if (page === 'year' && SPANS.includes(+part.replace(/-days$/, '')) && part.endsWith('-days')) now.span = parseInt(part, 10);
    else if (SECTION.test(part)) now.section = part;
  }
  if (page === 'goals' || page === 'year') Object.assign(ui, { goal: null, cell: null });
  Object.assign(ui, now);
}

/** The address of a page as it is shown now. */
export function address(page, section) {
  const today = todayKey(), { first, last } = yearRange(store.get(), today), within = y => Math.min(last, Math.max(first, y));
  const parts = { today: [ui.day], money: [ui.month], goals: [ui.goalYear && within(ui.goalYear) !== planningYear(today) && within(ui.goalYear)],
    year: [ui.year && within(ui.year) !== yearOf(today) && within(ui.year), ui.metric !== 'score' && ui.metric, ui.trend && 'how-' + ui.trend, ui.span !== 90 && ui.span + '-days'] }[page] ?? [];
  return [page, ...parts, section].filter(Boolean).join('/');
}

setPlace(address);

let last = null;
/** Keeps the address in step after a button changed what is shown. Each step can be undone with Back. */
export function write(page) {
  const place = address(page, null);
  if (last !== null && last !== place && last.split('/')[0] === place.split('/')[0]) ui.section = null;
  const next = ui.section ? address(page, ui.section) : place;
  if (here() !== next && !(here() === '' && next === 'today')) show(next, last !== null && last !== place);
  last = place;
}
/** After the address itself changed, there is nothing to step back from. */
export const arrived = () => { last = null; };
