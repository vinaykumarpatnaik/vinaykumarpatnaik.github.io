import { AREAS, MOOD, PARTS, addDays, dateIn, dayDiff, daysInMonth, formatDate, formatMoney, formatMonth, goalProgress, goalsIn, level, scoreDay, todayKey, yearEnd, yearOf, yearRange, yearStart } from './core.js';
import * as store from './store.js';
import { h, ui, icons, button, tile, feature, statement, act, refresh, $ } from './ui.js';
import { PART_LABEL, whereInYear } from './today.js';
import { trendTile } from './trend.js';

const METRICS = [['score', 'Day score'], ...PARTS.map(k => [k, PART_LABEL[k]]), ['mood', 'Mood'], ['money', 'Spending']];

// Returns a function: day -> { pct for the shade, text, raw } or null when there is nothing to show.
function reader(s, FIRST, LAST) {
  const spend = {};
  let max = 0;
  for (const x of s.money.spending) if (x.date >= FIRST && x.date <= LAST) max = Math.max(max, spend[x.date] = (spend[x.date] ?? 0) + x.amount);
  return key => {
    if (ui.metric === 'money') return spend[key] ? { pct: spend[key] / max * 100, text: formatMoney(spend[key], s.currency), raw: spend[key] } : null;
    if (!s.days[key]) return null;
    if (ui.metric === 'mood') { const m = s.days[key].mood; return m ? { pct: m * 20 - 1, text: MOOD[m - 1], raw: m } : null; }
    const score = scoreDay(s.days[key]);
    if (ui.metric === 'score' && !score.counted) return null;
    if (ui.metric === 'score') return { pct: score.total, text: `${score.total} of 100`, raw: score.total };
    const p = score.parts[ui.metric].progress;
    return p === null ? null : { pct: p * 100, text: `${Math.round(p * 100)}% of goal`, raw: p * 100 };
  };
}

export function yearView() {
  const s = store.get(), today = todayKey(), thisYear = yearOf(today), { first, last } = yearRange(s, today);
  const year = Math.min(last, Math.max(first, ui.year ?? thisYear)), FIRST = yearStart(year), LAST = yearEnd(year), goals = goalsIn(s, year);
  const read = reader(s, FIRST, LAST), money = ui.metric === 'money', wait = dayDiff(today, FIRST);
  const turn = n => () => { ui.year = year + n === thisYear ? null : year + n; ui.cell = null; refresh(); };
  const logged = Object.keys(s.days).filter(k => k >= FIRST && k <= LAST && scoreDay(s.days[k]).counted);
  const avg = logged.length ? Math.round(logged.reduce((a, k) => a + scoreDay(s.days[k]).total, 0) / logged.length) : null;
  const chosen = ui.cell && yearOf(ui.cell) === year ? ui.cell : year === thisYear ? today : FIRST;
  const title = wait > 0 ? `${year} starts ${wait === 1 ? 'tomorrow' : `in ${wait} days`}.` : avg === null ? (year === thisYear ? 'A year of open water.' : `No days logged in ${year}.`) : `${logged.length} ${logged.length === 1 ? 'day' : 'days'} on the chart.`;
  const pick = key => { ui.cell = key; refresh(); setTimeout(() => $('c-' + key)?.focus(), 40); };
  const cell = (key, m, d, v) => {
    const words = `${formatDate(key, { weekday: 'short', month: 'long', day: 'numeric' })}\n${v ? v.text : key > today ? 'Still to come' : 'Nothing logged'}`;
    const cls = ['cell', v && 'l' + level(v.pct), key === today && 'now', key === chosen && 'chosen', key > today && 'ahead'].filter(Boolean).join(' ');
    return h('button', { type: 'button', id: 'c-' + key, class: cls, tabindex: key === chosen ? 0 : -1, 'data-key': key, 'data-tip': words, 'aria-label': words.replace('\n', ': '), 'aria-pressed': String(key === chosen), vars: { '--m': String(m), '--d': String(d) } });
  };
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1, ym = `${year}-${String(m).padStart(2, '0')}`, vals = [];
    const cells = Array.from({ length: daysInMonth(ym) }, (_, d) => { const key = dateIn(ym, d + 1), v = read(key); if (v) vals.push(v.raw); return cell(key, m, d + 1, v); });
    const total = vals.reduce((a, b) => a + b, 0);
    const text = !vals.length ? '' : money ? new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(total / 100) : ui.metric === 'mood' ? (total / vals.length).toFixed(1) : String(Math.round(total / vals.length));
    return [h('span.mlabel', { vars: { '--m': String(m) } }, h('span.long', null, formatMonth(ym, { month: 'short' })), h('span.narrow', { 'aria-hidden': 'true' }, formatMonth(ym, { month: 'narrow' }))), cells, h('span.mavg', { vars: { '--m': String(m) } }, text)];
  });
  const onkeydown = e => {
    const k = e.target.dataset?.key; if (!k) return;
    // On a phone months run across and days run down, so the arrow keys follow the picture.
    const tall = matchMedia('(max-width: 760px)').matches;
    const month = n => { const m = +k.slice(5, 7) + n; return m < 1 || m > 12 ? k : dateIn(`${year}-${String(m).padStart(2, '0')}`, +k.slice(8)); };
    const day = n => addDays(k, n);
    const moves = { ArrowRight: () => tall ? month(1) : day(1), ArrowLeft: () => tall ? month(-1) : day(-1), ArrowDown: () => tall ? day(1) : month(1), ArrowUp: () => tall ? day(-1) : month(-1), Home: () => FIRST, End: () => LAST };
    if (!moves[e.key]) return;
    e.preventDefault();
    const to = moves[e.key]();
    if (to >= FIRST && to <= LAST) pick(to);
  };
  const v = read(chosen);
  return [
    statement(title, avg === null ? `Every day of ${year} has a square. The brighter the blue, the fuller the day.` : `Average day score ${avg}. ${year === thisYear ? whereInYear(today) : ''}`.trim(), [
      h('span.month', { id: 'year-shown' }, String(year)),
      year !== thisYear && button('This year', () => { ui.year = null; ui.cell = null; refresh(); }, 'link', { id: 'year-now' }),
      button(icons.prev(), turn(-1), 'round', { id: 'year-prev', 'aria-label': 'Previous year', disabled: year <= first }),
      button(icons.next(), turn(1), 'round', { id: 'year-next', 'aria-label': 'Next year', disabled: year >= last })]),
    feature('Year chart',
      h('div.year-bar', null,
        h('label.pick', null, h('span', null, 'Show'), h('select', { id: 'metric', onchange: e => { ui.metric = e.target.value; refresh(); } }, METRICS.map(([k, n]) => h('option', { value: k, selected: k === ui.metric }, n)))),
        h('div.scale', { 'aria-hidden': 'true' }, 'Less', [1, 2, 3, 4, 5].map(i => h('i', { class: 'cell l' + i })), 'More')),
      h('div.year', { id: 'year-grid', role: 'group', 'aria-label': `${year}, ${METRICS.find(([k]) => k === ui.metric)[1].toLowerCase()} by day. Use the arrow keys to move.`, onclick: e => { const k = e.target.dataset?.key; if (k) pick(k); }, onkeydown },
        Array.from({ length: 31 }, (_, d) => h('span.dlabel', { 'aria-hidden': 'true', vars: { '--d': String(d + 1) } }, d === 0 || (d + 1) % 5 === 0 ? String(d + 1) : '')),
        h('span.mavg.head', { vars: { '--m': '0' } }, money ? 'Total' : 'Average'), months),
      h('div.chosen-day', null, h('p', { 'aria-live': 'polite' }, h('strong', null, formatDate(chosen)), h('span', null, v ? v.text : chosen > today ? 'Still to come' : 'Nothing logged'), s.days[chosen]?.line && h('span.day-line', null, s.days[chosen].line)),
        chosen <= today && button('Open this day', () => { ui.day = chosen === today ? null : chosen; location.hash = 'today'; }, 'outline', { id: 'open-day' }))),
    trendTile(s, today),
    tile(`Goals for ${year}`, { side: h('a.more', { href: '#goals', onclick: () => { ui.goalYear = year; ui.goal = null; } }, 'Open the map') }, goals.length ? h('ul.rows', null, goals.map(g => h('li.row' + (g.done ? '.done' : ''), null,
      h('button.habit', { type: 'button', id: 'goal-' + g.id, 'aria-pressed': String(g.done), onclick: () => act(() => store.change(n => { const x = n.goals.find(x => x.id === g.id); x.done = !x.done; }), !g.done && 'Done. One for the logbook.') },
        h('span.tick', { 'aria-hidden': 'true' }, icons.check()), h('span.name', null, g.text), g.area && h('span.area', null, AREAS.find(([k]) => k === g.area)[1]), !g.done && goalProgress(g) > 0 && h('span.pill', null, `${Math.round(goalProgress(g) * 100)}%`))))) : h('p.empty', null, 'No goals yet. Two or three is plenty for a year.')),
  ];
}
