import { AREAS, PARTS, addDays, dayDiff, formatDate, formatMoney, habitRuns, monthOf, monthSummary, newDay, scoreDay, streak, todayKey } from './core.js';
import * as store from './store.js';
import { h, ui, icons, button, tile, feature, statement, act, refresh, toast } from './ui.js';
import { spendForm } from './money.js';
import { cleanText } from './schema.js';

export const PART_LABEL = { tasks: 'Top three', habits: 'Habits', water: 'Water', sleep: 'Sleep', move: 'Movement' };
const r1 = n => Math.round(n * 10) / 10;
const WORD = ['No', 'One', 'Two', 'Three'];

export function whereInYear(today) {
  const to = dayDiff(today, '2027-01-01');
  if (to > 0) return to === 1 ? '2027 starts tomorrow.' : `2027 starts in ${to} days.`;
  return today <= '2027-12-31' ? `Day ${1 - to} of 365.` : '';
}
function headline(day, score, isToday, key) {
  if (!isToday) return score.total ? `${formatDate(key, { weekday: 'long' })} reached ${score.total}.` : `${formatDate(key, { weekday: 'long' })} is open.`;
  if (score.total === 100) return 'Today is complete.';
  if (!day.tasks.length) return 'What matters today?';
  const open = day.tasks.filter(t => !t.done).length;
  return open ? `${WORD[open] ?? open} ${open === 1 ? 'thing' : 'things'} left today.` : 'Your top tasks are done.';
}

export function todayView() {
  const s = store.get(), today = todayKey(), key = ui.day ?? today, isToday = key === today;
  const day = s.days[key] ?? newDay(s, key), score = scoreDay(day);
  const go = n => () => { const d = addDays(key, n); ui.day = d >= today ? null : d; ui.scene = null; refresh(); };
  return [
    statement(headline(day, score, isToday, key), `${formatDate(key, isToday ? undefined : { month: 'long', day: 'numeric', year: 'numeric' })}. ${isToday ? whereInYear(today) : 'You can still fill in what you missed.'}`, [
      !isToday && button('Back to today', () => { ui.day = null; ui.scene = null; refresh(); }, 'link', { id: 'back-today' }),
      button(icons.prev(), go(-1), 'round', { id: 'day-prev', 'aria-label': 'Previous day', disabled: key <= '2020-01-01' }),
      button(icons.next(), go(1), 'round', { id: 'day-next', 'aria-label': 'Next day', disabled: isToday })]),
    feature('Today at a glance',
      h('div.feature-grid', null,
        h('div.leads', null,
          h('div.lead', null, h('p.figure', { id: 'score' }, String(score.total), h('span.of', null, 'of 100')), h('p.lead-label', null, isToday ? 'Day score' : 'Score that day'), h('p.note', null, nextStep(day, score))),
          spendLead(s, today)),
        tasksBlock(key, day)),
      scene(key, score)),
    h('div.columns', null,
      h('div.column', null, habitsBlock(s, key, day), isToday && tile('Spending', { side: h('a.more', { href: '#money' }, 'See the month') }, spendForm(today))),
      h('div.column', null, bodyBlock(key, day), formula(day, score))),
  ];
}

function spendLead(s, today) {
  const m = monthSummary(s, monthOf(today), today), money = v => formatMoney(v, s.currency);
  const box = (figure, note, quiet) => h('div.lead', null, h('p.figure' + (quiet ? '.quiet' : figure.length > 10 ? '.longer' : figure.length > 7 ? '.long' : ''), { id: 'safe' }, figure), h('p.lead-label', null, 'Safe to spend today'), h('p.note', null, note));
  if (!m.income && !m.over) return box('Not set', [h('a', { href: '#money' }, 'Add your income'), ' to see it.'], true);
  if (m.over) return box(money(0), [h('a', { href: '#money' }, `This month is ${money(m.over)} over`), '. See what to trim.']);
  return box(money(m.perDay), m.daysLeft === 1 ? 'This is the last day of the month.' : `And on each of the ${m.daysLeft} days left, counting today.`);
}
function nextStep(day, score) {
  if (score.total === 100) return 'Every flag is up. Rest easy.';
  const [k, p] = PARTS.map(k => [k, score.parts[k]]).filter(([, p]) => p.max).sort((a, b) => (b[1].max - b[1].points) - (a[1].max - a[1].points))[0];
  const pts = Math.round(p.max - p.points);
  if (k === 'tasks' && !day.tasks.length) return `Finish one top task to start with ${pts}.`;
  return `${{ tasks: 'Your top tasks', habits: 'Your habits', water: 'Your water', sleep: 'Your sleep goal', move: 'Your movement' }[k]} would add ${pts} more.`;
}

// The water level is the score. Each finished part hoists its flag; that is the small celebration.
function scene(key, score) {
  const counted = PARTS.filter(k => score.parts[k].max), full = counted.filter(k => score.parts[k].progress === 1);
  const from = ui.scene?.key === key ? ui.scene : { level: score.total, full };
  ui.scene = { key, level: score.total, full };
  // Flags sit along the line from the masthead to the bow.
  const flag = (k, i) => { const x = 63 + i * 16, y = 17.3 + i * 12.1; return h('path', { d: `M${x} ${y}l13 9.800-9 9z`, class: 'flag' + (from.full.includes(k) ? ' up' : ''), 'data-flag': k }); };
  const boat = h('svg.boat', { viewBox: '0 0 160 100', 'aria-hidden': 'true' },
    h('path.rig', { d: 'M56 80V12L146 80M56 14L18 74' }), h('path.sail', { d: 'M51 26v48H21z' }), PARTS.map(flag),
    h('path.hull', { d: 'M10 80h140c-6 12-14 18-26 18H40c-15 0-25-6-30-18z' }));
  const el = h('div.scene', { role: 'img', 'aria-label': `The tide is at ${score.total} of 100. ${full.length ? 'Flags up for ' + full.map(k => PART_LABEL[k].toLowerCase()).join(', ') : 'No flags up yet'}.`, vars: { '--level': String(from.level / 100) } },
    h('div.staff', { 'aria-hidden': 'true' }, [100, 50, 0].map(n => h('span', { vars: { '--at': String(n / 100) } }, String(n)))),
    h('div.sea', null, [5, 4, 3, 2, 1].map(i => h('div.band', { 'data-l': i }))), boat);
  if (from.level !== score.total || from.full.length !== full.length) requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.setProperty('--level', String(score.total / 100));
    boat.querySelectorAll('.flag').forEach(f => f.classList.toggle('up', full.includes(f.dataset.flag)));
    const fresh = full.filter(k => !from.full.includes(k));
    if (fresh.length) { boat.classList.add('bob'); toast(full.length === counted.length ? 'All flags up. That was a good day.' : `${PART_LABEL[fresh[0]]} done. Flag up.`); }
  }));
  return el;
}

function tasksBlock(key, day) {
  const count = Math.max(3, day.tasks.length), slot = i => document.querySelector(`[data-slot="${Math.min(count - 1, i)}"]`), next = i => setTimeout(() => slot(i + 1)?.focus(), 40);
  const save = (i, t) => e => {
    const text = cleanText(e.target.value).slice(0, 80), enter = e.target.dataset.enter;
    delete e.target.dataset.enter;
    // Enter saves at once; the browser then reports the same edit again on blur.
    if (e.target.dataset.saved === text || text === (t?.text ?? '')) { if (enter) next(i); return; }
    e.target.dataset.saved = text;
    e.target.defaultValue = e.target.value;
    act(() => store.changeDay(key, d => {
      const mine = t && d.tasks.find(x => x.id === t.id);
      if (!text) d.tasks = d.tasks.filter(x => x !== mine); else if (mine) mine.text = text; else d.tasks.push({ id: store.newId(), text, done: false });
    }));
    if (enter) next(i);
  };
  return h('div.tasks', null, h('h2', null, 'Top three'), h('ul.rows', null, Array.from({ length: count }, (_, i) => {
    const t = day.tasks[i];
    return h('li.row' + (t?.done ? '.done' : ''), null,
      h('button.tick', { type: 'button', id: 'tick-' + (t?.id ?? i), 'data-tick': i, 'aria-pressed': String(!!t?.done), 'aria-label': t ? `Done: ${t.text}` : `Task ${i + 1} is empty`, disabled: !t, onclick: () => act(() => store.changeDay(key, d => { const x = d.tasks.find(x => x.id === t.id); if (x) x.done = !t.done; })) }, icons.check()),
      h('input.bare', { id: 'task-' + (t?.id ?? 'new-' + i), 'data-slot': i, value: t?.text ?? '', maxlength: 80, autocomplete: 'off', enterkeyhint: 'next', 'aria-label': `Task ${i + 1}`, placeholder: ['Write the one that matters most', 'Then this', 'And maybe this'][i], onchange: save(i, t), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.dataset.enter = '1'; save(i, t)(e); } } }));
  })));
}

function habitsBlock(s, key, day) {
  const list = day.due.map(id => s.habits.find(x => x.id === id)).filter(Boolean), edit = h('a.more', { href: '#settings' }, 'Edit');
  if (!list.length) return tile('Habits', { side: edit }, h('p.empty', null, s.habits.some(x => !x.end) ? 'Nothing is due this day, so its points go to the other parts.' : 'No habits yet. Start with one you could keep on a bad day.'));
  return tile('Habits', { side: edit }, h('ul.rows', null, list.map(x => {
    const done = day.done.includes(x.id), n = streak(s, x, key);
    const week = Array.from({ length: 7 }, (_, i) => { const k = addDays(key, i - 6), r = s.days[k]; return h('i', { class: r?.done.includes(x.id) ? 'on' : (r ? r.due.includes(x.id) : habitRuns(x, k)) ? '' : 'off' }); });
    return h('li.row' + (done ? '.done' : ''), null, h('button.habit', { type: 'button', id: 'habit-' + x.id, 'aria-pressed': String(done), onclick: () => act(() => store.changeDay(key, d => { d.done = done ? d.done.filter(i => i !== x.id) : [...d.done, x.id]; })) },
      h('span.tick', { 'aria-hidden': 'true' }, icons.check()), h('span.name', null, x.name),
      h('span.week', { 'aria-hidden': 'true' }, week),
      h('span.pill' + (n ? '' : '.idle'), null, n ? `${n} ${n === 1 ? 'day' : 'days'}` : 'Start', h('span.sr', null, n ? ' in a row' : ' a streak'))));
  })));
}

function bodyBlock(key, day) {
  const set = (k, v, max) => { if (Number.isFinite(v)) act(() => store.changeDay(key, d => { d[k] = Math.min(max, Math.max(0, k === 'sleep' ? Math.round(v * 4) / 4 : Math.round(v))); })); else refresh(); };
  const row = (k, unit, step, max, first) => {
    const v = day[k], goal = day.goal[k], low = PART_LABEL[k].toLowerCase();
    return h('li.row.logger', null, h('span.name', null, icons[k](), PART_LABEL[k]),
      h('span.meter', { 'aria-hidden': 'true', vars: { '--p': String(Math.min(1, v / goal)) } }),
      h('span.stepper', null,
        button(icons.minus(), () => set(k, v - step, max), 'round', { id: k + '-less', 'aria-label': `Less ${low}`, disabled: v <= 0 }),
        h('label', null, h('input', { id: k + '-value', type: 'number', inputmode: 'decimal', min: 0, max, step: 'any', value: String(v), 'aria-label': `${PART_LABEL[k]}, ${unit}`, onchange: e => { const x = parseFloat(e.target.value); e.target.defaultValue = e.target.value; set(k, x, max); } }), h('span', null, `of ${goal} ${unit}`)),
        button(icons.plus(), () => set(k, v || !first ? v + step : goal, max), 'round', { id: k + '-more', 'aria-label': v || !first ? `More ${low}` : `Log ${goal} ${unit} of ${low}` })));
  };
  return tile('Body', null, h('ul.rows', null, row('water', 'glasses', 1, 60), row('sleep', 'hours', 0.5, 24, true), row('move', 'minutes', 10, 1440)));
}

function formula(day, score) {
  const done = day.due.filter(i => day.done.includes(i)).length;
  const detail = { tasks: day.tasks.length ? `${day.tasks.filter(t => t.done).length} of ${day.tasks.length} done` : 'None written', habits: `${done} of ${day.due.length} done`, water: `${day.water} of ${day.goal.water} glasses`, sleep: `${day.sleep} of ${day.goal.sleep} hours`, move: `${day.move} of ${day.goal.move} minutes` };
  return tile('How the score adds up', null, h('table.sum', { id: 'formula' },
    h('tbody', null, PARTS.map(k => { const p = score.parts[k]; return h('tr', null, h('th', { scope: 'row' }, PART_LABEL[k]), h('td', null, p.max ? detail[k] : 'None due'), h('td.num', null, p.max ? `${r1(p.points)} of ${r1(p.max)}` : 'Not counted')); })),
    h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Day score'), h('td', null, 'Rounded'), h('td.num', null, `${score.total} of 100`)))),
  h('p.note', null, 'Each part earns its points times how far you got, up to the goal.', !day.due.length && ' With no habits due, their 30 points are shared among the rest.'));
}

export function addStep(area, text) {
  const t = todayKey();
  if ((store.get().days[t]?.tasks.length ?? 0) >= 3) { toast('Today already has three tasks. Clear one first.'); return false; }
  return act(() => store.changeDay(t, d => { d.tasks.push({ id: store.newId(), text, done: false }); }), `Added to today for ${AREAS.find(([k]) => k === area)[1].toLowerCase()}.`);
}
