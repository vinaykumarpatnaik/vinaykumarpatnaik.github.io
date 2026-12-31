import { FIGURES, addDays, dayDiff, formatDate } from './core.js';
import { h, ui, button, tile, refresh } from './ui.js';

// Sleep is part of the score as well; the rest are the numbers kept beside it.
const KINDS = { sleep: ['Sleep', 'hours'], ...FIGURES };
const SPANS = [[30, '30 days'], [90, '90 days'], [365, 'A year']];
const number = v => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(v);
const say = (v, unit) => unit === '%' ? `${number(v)}%` : `${number(v)}${unit ? ' ' + unit : ''}`;
const short = k => formatDate(k, { month: 'short', day: 'numeric' });
const average = l => l.reduce((a, [, v]) => a + v, 0) / l.length;

/** How one number moved. Hidden until something has been measured on two days. */
export function trendTile(s, today) {
  const value = (k, key) => key === 'sleep' ? s.days[k].sleep || undefined : s.days[k].body[key];
  const all = Object.keys(s.days).filter(k => k <= today).sort(), points = key => all.map(k => [k, value(k, key)]).filter(([, v]) => v !== undefined);
  const kinds = Object.keys(KINDS).filter(key => points(key).length > 1);
  if (!kinds.length) return null;
  const key = kinds.includes(ui.trend) ? ui.trend : kinds.includes('steps') ? 'steps' : kinds[0], [name, unit] = KINDS[key], every = points(key);
  const start = [addDays(today, 1 - ui.span), every[0][0]].sort().at(-1), n = dayDiff(start, today) + 1, list = every.filter(([k]) => k >= start), dots = key === 'weight' || key === 'fat' || key === 'rhr';
  const vals = list.map(([, v]) => v), max = Math.max(...vals), min = dots ? Math.min(...vals) : 0, at = new Map(list);
  const week = list.filter(([k]) => k > addDays(today, -7)), latest = list.at(-1);
  const lead = !list.length ? null : key === 'weight' || key === 'fat' ? [say(latest[1], unit), list.length < 2 ? `Measured ${short(latest[0])}.` : `${short(latest[0])}. ${change(latest[1] - list[0][1], unit)} ${short(list[0][0])}.`]
    : [say(key === 'sleep' ? average(list) : Math.round(average(list)), unit), `Average over ${list.length} measured ${list.length === 1 ? 'day' : 'days'}.${week.length > 1 && list.length > week.length ? ` The last seven days: ${say(key === 'sleep' ? average(week) : Math.round(average(week)), unit)}.` : ''}`];
  const chip = (id, on, text, go) => button(text, () => { go(); refresh(); }, 'chip', { id, 'aria-pressed': String(on) });
  return tile('How it moves', null,
    h('div.trend-bar', null, h('div.chips', { role: 'group', 'aria-label': 'What to show' }, kinds.map(k => chip('trend-' + k, k === key, KINDS[k][0], () => { ui.trend = k; }))),
      h('div.chips', { role: 'group', 'aria-label': 'How far back' }, SPANS.map(([d, t]) => chip('span-' + d, d === ui.span, t, () => { ui.span = d; })))),
    lead ? [h('p.trend-lead', null, h('span.figure', { id: 'trend-lead' }, lead[0]), h('span.note', null, lead[1])),
      h('div.trend' + (dots ? '.dots' : ''), { role: 'img', 'aria-label': `${name}, ${short(start)} to ${short(today)}. Lowest ${say(Math.min(...vals), unit)}, highest ${say(max, unit)}.`, vars: { '--n': String(n) } }, Array.from({ length: n }, (_, i) => { const k = addDays(start, i), v = at.get(k); return h('i', { class: v === undefined ? 'none' : '', 'data-tip': v === undefined ? null : `${short(k)}\n${say(v, unit)}`, vars: { '--v': String(v === undefined ? 0 : max === min ? 1 : (v - min) / (max - min)) } }); })),
      h('div.trend-ends', { 'aria-hidden': 'true' }, h('span', null, short(start)), h('span', null, dots ? `${say(min, unit)} to ${say(max, unit)}` : `Highest ${say(max, unit)}`), h('span', null, 'Today'))] : h('p.empty', null, 'Nothing measured in this time.'));
}
const change = (d, unit) => Math.abs(d) < 0.05 ? 'The same as on' : `${say(Math.abs(d), unit)} ${d < 0 ? 'less' : 'more'} than on`;
