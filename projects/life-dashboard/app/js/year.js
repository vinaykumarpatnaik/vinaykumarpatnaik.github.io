import { AREAS, PARTS, addDays, dateIn, dayDiff, daysInMonth, formatDate, formatMoney, formatMonth, level, scoreDay, todayKey } from './core.js';
import * as store from './store.js';
import { h, ui, icons, button, tile, feature, statement, act, refresh, $ } from './ui.js';
import { PART_LABEL, whereInYear } from './today.js';

const METRICS = [['score', 'Day score'], ...PARTS.map(k => [k, PART_LABEL[k]]), ['money', 'Spending']];
const FIRST = '2027-01-01', LAST = '2027-12-31';

// Returns a function: day -> { pct for the shade, text, raw } or null when there is nothing to show.
function reader(s) {
  const spend = {};
  let max = 0;
  for (const x of s.money.spending) if (x.date >= FIRST && x.date <= LAST) max = Math.max(max, spend[x.date] = (spend[x.date] ?? 0) + x.amount);
  return key => {
    if (ui.metric === 'money') return spend[key] ? { pct: spend[key] / max * 100, text: formatMoney(spend[key], s.currency), raw: spend[key] } : null;
    if (!s.days[key]) return null;
    const score = scoreDay(s.days[key]);
    if (ui.metric === 'score') return { pct: score.total, text: `${score.total} of 100`, raw: score.total };
    const p = score.parts[ui.metric].progress;
    return p === null ? null : { pct: p * 100, text: `${Math.round(p * 100)}% of goal`, raw: p * 100 };
  };
}

export function yearView() {
  const s = store.get(), today = todayKey(), read = reader(s), money = ui.metric === 'money';
  const logged = Object.keys(s.days).filter(k => k >= FIRST && k <= LAST);
  const avg = logged.length ? Math.round(logged.reduce((a, k) => a + scoreDay(s.days[k]).total, 0) / logged.length) : null;
  const chosen = ui.cell ?? (today >= FIRST && today <= LAST ? today : FIRST);
  const title = dayDiff(today, FIRST) > 0 ? whereInYear(today) : avg === null ? 'A year of open water.' : `${logged.length} ${logged.length === 1 ? 'day' : 'days'} on the chart.`;
  const pick = key => { ui.cell = key; refresh(); setTimeout(() => $('c-' + key)?.focus(), 40); };
  const cell = (key, m, d, v) => {
    const words = `${formatDate(key, { weekday: 'short', month: 'long', day: 'numeric' })}\n${v ? v.text : key > today ? 'Still to come' : 'Nothing logged'}`;
    const cls = ['cell', v && 'l' + level(v.pct), key === today && 'now', key === chosen && 'chosen', key > today && 'ahead'].filter(Boolean).join(' ');
    return h('button', { type: 'button', id: 'c-' + key, class: cls, tabindex: key === chosen ? 0 : -1, 'data-key': key, 'data-tip': words, 'aria-label': words.replace('\n', ': '), 'aria-pressed': String(key === chosen), vars: { '--m': String(m), '--d': String(d) } });
  };
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1, ym = `2027-${String(m).padStart(2, '0')}`, vals = [];
    const cells = Array.from({ length: daysInMonth(ym) }, (_, d) => { const key = dateIn(ym, d + 1), v = read(key); if (v) vals.push(v.raw); return cell(key, m, d + 1, v); });
    const total = vals.reduce((a, b) => a + b, 0);
    const text = !vals.length ? '' : money ? new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(total / 100) : String(Math.round(total / vals.length));
    return [h('span.mlabel', { vars: { '--m': String(m) } }, h('span.long', null, formatMonth(ym, { month: 'short' })), h('span.narrow', { 'aria-hidden': 'true' }, formatMonth(ym, { month: 'narrow' }))), cells, h('span.mavg', { vars: { '--m': String(m) } }, text)];
  });
  const onkeydown = e => {
    const k = e.target.dataset?.key; if (!k) return;
    // On a phone months run across and days run down, so the arrow keys follow the picture.
    const tall = matchMedia('(max-width: 760px)').matches;
    const month = n => { const m = +k.slice(5, 7) + n; return m < 1 || m > 12 ? k : dateIn(`2027-${String(m).padStart(2, '0')}`, +k.slice(8)); };
    const day = n => addDays(k, n);
    const moves = { ArrowRight: () => tall ? month(1) : day(1), ArrowLeft: () => tall ? month(-1) : day(-1), ArrowDown: () => tall ? day(1) : month(1), ArrowUp: () => tall ? day(-1) : month(-1), Home: () => FIRST, End: () => LAST };
    if (!moves[e.key]) return;
    e.preventDefault();
    const to = moves[e.key]();
    if (to >= FIRST && to <= LAST) pick(to);
  };
  const v = read(chosen);
  return [
    statement(title, avg === null ? 'Every day of 2027 has a square. The brighter the blue, the fuller the day.' : `Average day score ${avg}. ${whereInYear(today)}`),
    feature('Year chart',
      h('div.year-bar', null,
        h('label.pick', null, h('span', null, 'Show'), h('select', { id: 'metric', onchange: e => { ui.metric = e.target.value; refresh(); } }, METRICS.map(([k, n]) => h('option', { value: k, selected: k === ui.metric }, n)))),
        h('div.scale', { 'aria-hidden': 'true' }, 'Less', [1, 2, 3, 4, 5].map(i => h('i', { class: 'cell l' + i })), 'More')),
      h('div.year', { id: 'year-grid', role: 'group', 'aria-label': `2027, ${METRICS.find(([k]) => k === ui.metric)[1].toLowerCase()} by day. Use the arrow keys to move.`, onclick: e => { const k = e.target.dataset?.key; if (k) pick(k); }, onkeydown },
        Array.from({ length: 31 }, (_, d) => h('span.dlabel', { 'aria-hidden': 'true', vars: { '--d': String(d + 1) } }, d === 0 || (d + 1) % 5 === 0 ? String(d + 1) : '')),
        h('span.mavg.head', { vars: { '--m': '0' } }, money ? 'Total' : 'Average'), months),
      h('div.chosen-day', null, h('p', { 'aria-live': 'polite' }, h('strong', null, formatDate(chosen)), h('span', null, v ? v.text : chosen > today ? 'Still to come' : 'Nothing logged')),
        chosen <= today && button('Open this day', () => { ui.day = chosen === today ? null : chosen; location.hash = 'today'; }, 'outline', { id: 'open-day' }))),
    tile('Goals for 2027', { side: h('a.more', { href: '#settings' }, 'Edit goals') }, s.goals.length ? h('ul.rows', null, s.goals.map(g => h('li.row' + (g.done ? '.done' : ''), null,
      h('button.habit', { type: 'button', id: 'goal-' + g.id, 'aria-pressed': String(g.done), onclick: () => act(() => store.change(n => { const x = n.goals.find(x => x.id === g.id); x.done = !x.done; }), !g.done && 'Done. One for the logbook.') },
        h('span.tick', { 'aria-hidden': 'true' }, icons.check()), h('span.name', null, g.text), g.area && h('span.area', null, AREAS.find(([k]) => k === g.area)[1]))))) : h('p.empty', null, 'No goals yet. Two or three is plenty for a year.')),
  ];
}
