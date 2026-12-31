import { AREAS, goalProgress, goalsIn, goalsProgress, planningYear, todayKey, wheelStats, yearGone, yearOf, yearRange } from './core.js';
import { to } from './place.js';
import * as store from './store.js';
import { cleanText, COUNT_MAX, SCREEN } from './schema.js';
import { h, ui, icons, button, field, tile, feature, statement, act, refresh, toast, focusSoon, eased, $ } from './ui.js';
import { addStep } from './today.js';

const NAME = Object.fromEntries(AREAS);
// One idea for each area of the wheel. A number makes it a goal you count towards.
export const IDEAS = [
  ['Finish one project a month', 'work', 12], ['Move four days a week', 'body', 208], ['Take four trips worth remembering', 'fun', 4], ['Read twelve books', 'mind', 12],
  ['Save six months of expenses', 'money'], ['Plan one evening together each week', 'love', 52], ['Call home every Sunday', 'family', 52], ['Clear one room each season', 'home', 4],
];
export const newGoal = (text, area, year, target) => ({ id: store.newId(), text, area: area ?? null, done: false, year, steps: [], count: target ? { now: 0, target } : null });
const pct = v => Math.round(v * 100);
const MAP = 10; // more than this no longer fits a phone; the rest are in the list below

export function goalsView() {
  const s = store.get(), today = todayKey(), { first, last } = yearRange(s, today), year = Math.min(last, Math.max(first, ui.goalYear ?? planningYear(today)));
  const goals = goalsIn(s, year), open = goals.filter(g => !g.done), all = goalsProgress(goals), gone = yearGone(year, today);
  const chosen = goals.find(g => g.id === ui.goal) ?? open[0] ?? goals[0];
  const turn = n => () => { ui.goalYear = year + n; ui.goal = null; refresh(); };
  const title = !goals.length ? 'What is the year for?' : !open.length ? 'Every goal is done.' : gone > 0 && all >= gone ? 'You are ahead of the year.' : gone > 0 && all > 0 ? 'Your goals are under way.' : goals.length === 1 ? 'One goal to begin with.' : `${goals.length} goals to begin with.`;
  const lede = !goals.length ? 'Pick two or three. You can shape them into steps after.' : gone > 0 && gone < 1 ? `${pct(gone)}% of the year has gone, and your goals are ${pct(all)}% there.` : gone >= 1 ? `The year has closed with your goals ${pct(all)}% there.` : 'Tap a goal to break it into steps small enough for a day.';
  return [
    statement(title, lede, [h('span.month', { id: 'goals-year' }, String(year)),
      button(icons.prev(), turn(-1), 'round', { id: 'goalyear-prev', 'aria-label': `Goals for ${year - 1}`, disabled: year <= first }),
      button(icons.next(), turn(1), 'round', { id: 'goalyear-next', 'aria-label': `Goals for ${year + 1}`, disabled: year >= last })]),
    feature('Goal map', goals.length ? h('div.map-grid', null, map(s, goals, chosen, all, year), panel(chosen)) : ideas(year, goals)),
    goals.length > MAP && tile('Every goal', null, h('ul.rows', null, goals.map(g => h('li.row' + (g.done ? '.done' : ''), null, h('button.name', { type: 'button', id: 'pick-' + g.id, onclick: () => { pick(g.id); setTimeout(() => $('goal-panel')?.scrollIntoView({ block: 'center' }), 40); } }, g.text), h('span.pill', null, `${pct(goalProgress(g))}%`))))),
    h('div.columns', null,
      h('div.column', null, addTile(year), goals.length > 0 && tile('More ideas', null, ideas(year, goals))),
      h('div.column', null, balance(s, goals, year))),
  ];
}
const pick = id => { ui.goal = id; refresh(); };

/* The year in the middle, each goal on a line around it. The ring round a goal is how far it is. */
function map(s, goals, chosen, all, year) {
  const list = goals.slice(0, MAP), at = i => { const a = (-90 + i * 360 / list.length) * Math.PI / 180; return [50 + Math.cos(a) * 37, 50 + Math.sin(a) * 37]; };
  const lines = h('svg.map-lines', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, list.map((g, i) => { const [x, y] = at(i); return h('path', { d: `M50 50L${x.toFixed(2)} ${y.toFixed(2)}`, class: g.id === chosen?.id ? 'on' : '' }); }));
  return h('div.map' + (list.length > 6 ? '.many' : ''), { role: 'group', 'aria-label': `Goals for ${year}` }, lines,
    eased(h('div.hub-node', null, h('strong', null, `${pct(all)}%`), h('span', null, String(year))), 'goals-' + year, { '--p': all }),
    list.map((g, i) => {
      const [x, y] = at(i), p = goalProgress(g);
      return eased(h('button.node', { type: 'button', id: 'node-' + g.id, class: 'node' + (g.done ? ' complete' : ''), 'aria-pressed': String(g.id === chosen?.id), 'aria-label': `${g.text}, ${pct(p)}%`, onclick: () => pick(g.id), vars: { '--x': x + '%', '--y': y + '%' } },
        h('span.node-in', null, g.done ? icons.check() : h('b', null, `${pct(p)}%`), h('span', null, g.text))), 'goal-' + g.id, { '--p': p });
    }));
}

function panel(g) {
  const edit = (fn, message, opts) => act(() => store.change(n => { const x = n.goals.find(x => x.id === g.id); if (x) fn(x); }), message, opts), next = g.steps.find(x => !x.done);
  const add = e => {
    e.preventDefault();
    const text = cleanText($('step-new').value).slice(0, 80);
    if (!text) { $('step-new').focus(); toast('Write the step first.'); return; }
    if (g.steps.length >= SCREEN.steps) { toast('That is a lot of steps. Finish or remove one first.'); return; }
    if (edit(x => { x.steps.push({ id: store.newId(), text, done: false }); })) { $('step-new').value = ''; focusSoon('step-new'); }
  };
  const count = v => { if (Number.isInteger(v)) edit(x => { if (x.count) x.count.now = Math.min(COUNT_MAX, Math.max(0, v)); }, g.count.now < g.count.target && v >= g.count.target && 'You got there. Mark it done when it feels done.'); else refresh(); };
  return h('div.goal-panel', { id: 'goal-panel' },
    h('h2', null, g.text), h('p.note', null, g.area ? NAME[g.area] : 'Any area'),
    g.count && h('div.count', null, h('p.figure', { id: 'goal-count' }, String(g.count.now), h('span.of', null, `of ${g.count.target}`)),
      h('div.pager', null, button(icons.minus(), () => count(g.count.now - 1), 'round', { id: 'count-less', 'aria-label': 'One less', disabled: !g.count.now }), button(icons.plus(), () => count(g.count.now + 1), 'round', { id: 'count-more', 'aria-label': 'One more' }))),
    g.steps.length > 0 && h('ul.rows', { id: 'steps-list', 'data-scroll': g.id }, g.steps.map(x => h('li.row' + (x.done ? '.done' : ''), null,
      h('button.habit', { type: 'button', id: 'step-' + x.id, 'aria-pressed': String(x.done), onclick: () => edit(y => { const z = y.steps.find(z => z.id === x.id); if (z) z.done = !x.done; }, !x.done && g.steps.filter(z => !z.done).length === 1 && 'Last step done.') }, h('span.tick', { 'aria-hidden': 'true' }, icons.check()), h('span.name', null, x.text)),
      button(icons.close(), () => edit(y => { y.steps = y.steps.filter(z => z.id !== x.id); }, 'Step removed.', { undo: true }) && focusSoon('step-new'), 'round.faint', { id: 'step-rm-' + x.id, 'aria-label': `Remove ${x.text}` })))),
    h('form.step-form', { id: 'steps-form', novalidate: true, onsubmit: add }, h('input', { id: 'step-new', maxlength: 80, autocomplete: 'off', placeholder: g.steps.length ? 'Then what?' : 'What is the first small step?', 'aria-label': 'New step', 'data-draft': true }), h('button.tinted', { type: 'submit' }, 'Add step')),
    h('div.actions', null,
      next && button('Do this step today', () => addStep(g.area, next.text), 'primary', { id: 'step-today' }),
      button(g.done ? 'Open it again' : 'Mark as done', () => edit(x => { x.done = !g.done; }, !g.done && 'Done. One for the logbook.'), 'outline', { id: 'goal-done' })),
    !g.count && !g.steps.length && h('p.note', null, 'Prefer to count? ', button('Give it a number', () => { edit(x => { x.count = { now: 0, target: 12 }; }); focusSoon('count-target'); }, 'link.inline', { id: 'count-add' })),
    g.count && h('label.target', { for: 'count-target' }, 'Number to reach', h('input', { id: 'count-target', type: 'number', inputmode: 'numeric', min: 1, max: COUNT_MAX, value: String(g.count.target), onchange: e => {
      const v = Number(e.target.value);
      if (e.target.value === '' && !e.target.validity.badInput) edit(x => { x.count = null; }, 'It has no number now.', { undo: true });
      else if (Number.isInteger(v) && v >= 1 && v <= COUNT_MAX) edit(x => { x.count.target = v; }); else { toast('Use a whole number, or clear it to stop counting.'); refresh(); }
    } })));
}

function ideas(year, goals) {
  const left = IDEAS.filter(([t]) => !goals.some(g => g.text.toLowerCase() === t.toLowerCase()));
  return h('div', null, !goals.length && h('h2', null, 'Start with an idea'), h('div.chips', null, left.map(([text, area, target]) => button([icons.plus(), text], () => { const g = newGoal(text, area, year, target); if (act(() => store.change(n => { n.goals.push(g); }), 'Added to your map.', { undo: true })) { ui.goal = g.id; refresh(); } }, 'chip', { id: 'idea-' + area }))),
    !left.length && h('p.empty', null, 'All of these are on your map.'));
}
function addTile(year) {
  const add = e => {
    e.preventDefault();
    const text = cleanText($('goal-new').value).slice(0, 80), area = $('goal-area').value || null;
    if (!text) { $('goal-new').focus(); toast('Write the goal first.'); return; }
    if (store.get().goals.length >= SCREEN.goals) { toast('A thousand goals is the limit. Remove one first.'); return; }
    const g = newGoal(text, area, year);
    if (act(() => store.change(n => { n.goals.push(g); }), 'Goal added.', { undo: true })) { $('goal-new').value = ''; ui.goal = g.id; refresh(); }
  };
  return tile('Write your own', { side: h('a.more', { href: to('settings') }, 'Rename or remove') }, h('form.line-form', { id: 'goal-add', novalidate: true, onsubmit: add },
    field('Goal', h('input', { id: 'goal-new', maxlength: 80, autocomplete: 'off', placeholder: 'Run a 10K', 'data-draft': true })),
    field('Area', h('select', { id: 'goal-area', 'data-draft': true }, h('option', { value: '' }, 'Any area'), AREAS.map(([k, n]) => h('option', { value: k }, n)))), h('button.tinted', { type: 'submit' }, 'Add goal')));
}

/* The life wheel says where care is needed; this shows whether a goal is looking after it. */
function balance(s, goals, year) {
  const month = Object.keys(s.wheel).sort().at(-1), ratings = s.wheel[month] ?? {}, { lowest } = wheelStats(ratings), bare = lowest.find(k => !goals.some(g => g.area === k));
  return tile('Goals and life areas', { side: h('a.more', { href: to('wheel') }, 'Rate the wheel') },
    bare && h('p.note', null, `${NAME[bare]} is your lowest area and has no goal yet.`),
    h('ul.rows', null, AREAS.map(([k, n]) => { const mine = goals.filter(g => g.area === k); return h('li.row', null, h('span.name', null, n), h('span.area', null, ratings[k] ? `${ratings[k]} of 10` : 'Not rated'),
      mine.length ? button(mine.length === 1 ? '1 goal' : `${mine.length} goals`, () => { pick(mine[0].id); setTimeout(() => $('goal-panel')?.scrollIntoView({ block: 'center' }), 40); }, 'pill', { id: 'area-' + k, 'aria-label': `${n}: open ${mine[0].text}` }) : button('Add one', () => { $('goal-area').value = k; $('goal-new').focus(); }, 'pill.idle', { id: 'area-' + k, 'aria-label': `Add a goal for ${n}` })); })));
}
