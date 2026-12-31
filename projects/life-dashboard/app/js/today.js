import { AREAS, ENERGY, FIGURES, MOOD, PARTS, addDays, dayDiff, daysInYear, formatDate, formatMoney, habitRuns, monthOf, monthSummary, newDay, scoreDay, streak, todayKey, yearOf, yearStart } from './core.js';
import { to } from './place.js';
import * as store from './store.js';
import { h, ui, icons, button, tile, feature, statement, act, refresh, toast, eased, $ } from './ui.js';
import { now } from './clock.js';
import { spendForm } from './money.js';
import { cleanText, SCREEN } from './schema.js';

export const PART_LABEL = { tasks: 'Top three', habits: 'Habits', water: 'Water', sleep: 'Sleep', move: 'Movement' };
const r1 = n => Math.round(n * 10) / 10;
const WORD = ['No', 'One', 'Two', 'Three'];

export const whereInYear = today => `Day ${dayDiff(yearStart(yearOf(today)), today) + 1} of ${daysInYear(yearOf(today))}.`;
/** A greeting by the clock, with the name set in Settings, if there is one. */
export const greeting = s => { const hour = now().getHours(); return `Good ${hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}${s.name ? `, ${s.name}` : ''}.`; };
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
    statement(headline(day, score, isToday, key), `${isToday ? greeting(s) + ' ' : ''}${formatDate(key, isToday ? undefined : { month: 'long', day: 'numeric', year: 'numeric' })}. ${isToday ? whereInYear(today) : 'You can still fill in what you missed.'}`, [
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
    bodyBlock(key, day),
    h('div.columns', null,
      h('div.column', null, habitsBlock(s, key, day), isToday && tile('Spending', { side: h('a.more', { href: to('money') }, 'See the month') }, spendForm(today)), week(s, key, today)),
      h('div.column', null, checkIn(key, day, isToday), isToday && laterBlock(s, day), formula(day, score))),
  ];
}

function spendLead(s, today) {
  const m = monthSummary(s, monthOf(today), today), money = v => formatMoney(v, s.currency);
  const box = (figure, note, quiet) => h('div.lead', null, h('p.figure' + (quiet ? '.quiet' : figure.length > 10 ? '.longer' : figure.length > 7 ? '.long' : ''), { id: 'safe' }, figure), h('p.lead-label', null, 'Safe to spend today'), h('p.note', null, note));
  if (!m.income && !m.over) return box('Not set', [h('a', { href: to('money') }, 'Add your income'), ' to see it.'], true);
  if (m.over) return box(money(0), [h('a', { href: to('money') }, `This month is ${money(m.over)} over`), '. See what to trim.']);
  return box(money(m.perDay), m.daysLeft === 1 ? 'This is the last day of the month.' : `And on each of the ${m.daysLeft} days left, counting today.`);
}
function nextStep(day, score) {
  if (score.total === 100) return 'Every flag is up. Rest easy.';
  if (!score.counted) return 'Nothing here counts towards a score.';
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
  const list = day.due.map(id => s.habits.find(x => x.id === id)).filter(Boolean), edit = h('a.more', { href: to('settings') }, 'Edit');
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

/* ---------- body: three things to touch ---------- */
const polar = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [Math.cos(a) * r, Math.sin(a) * r].map(n => n.toFixed(2)); };
// The lit part of the moon is the share of the sleep goal: a sliver, a half, then full.
function moon(f, r) { const rx = (r * Math.abs(1 - 2 * f)).toFixed(2); return f <= 0 ? '' : `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${rx} ${r} 0 0 ${f < .5 ? 0 : 1} 0 ${-r}Z`; }
const NIGHT = 12; // hours once round the dial

function bodyBlock(key, day) {
  const set = (k, v, max) => { if (Number.isFinite(v)) act(() => store.changeDay(key, d => { d[k] = Math.min(max, Math.max(0, k === 'sleep' ? Math.round(v * 4) / 4 : Math.round(v))); })); else refresh(); };
  const share = k => Math.min(1, day[k] / day.goal[k]), full = k => share(k) === 1;
  const part = (k, unit, step, max, picture, first, quick) => {
    const v = day[k], goal = day.goal[k], low = PART_LABEL[k].toLowerCase();
    return h('div.gauge', { 'data-part': k }, h('div.gauge-head', null, h('h3', null, PART_LABEL[k]), full(k) && h('span.pill', null, 'Goal met')), picture,
      h('span.stepper', null,
        button(icons.minus(), () => set(k, v - step, max), 'round', { id: k + '-less', 'aria-label': `Less ${low}`, disabled: v <= 0 }),
        h('label', null, h('input', { id: k + '-value', type: 'number', inputmode: 'decimal', min: 0, max, step: 'any', value: String(v), 'aria-label': `${PART_LABEL[k]}, ${unit}`, onchange: e => { const x = parseFloat(e.target.value); e.target.defaultValue = e.target.value; set(k, x, max); } }), h('span', null, `of ${goal} ${unit}`)),
        button(icons.plus(), () => set(k, v || !first ? v + step : goal, max), 'round', { id: k + '-more', 'aria-label': v || !first ? `More ${low}` : `Log ${goal} ${unit} of ${low}` })), quick);
  };
  // The pictures repeat what the buttons do, for a finger or a mouse. The buttons and the number field work by keyboard.
  const glass = eased(h('svg.glass', { viewBox: '0 0 120 130', 'aria-hidden': 'true', id: 'glass', onclick: () => set('water', day.water + 1, 60) },
    h('clipPath', { id: 'glass-in' }, h('path', { d: 'M18 8h84l-9 106a8 8 0 01-8 7H35a8 8 0 01-8-7z' })),
    h('rect.glass-back', { x: 10, y: 0, width: 100, height: 130, 'clip-path': 'url(#glass-in)' }),
    h('g', { 'clip-path': 'url(#glass-in)' }, h('rect.fill', { x: 0, y: 14, width: 120, height: 110 }), h('path.surface', { d: 'M-60 14q15-7 30 0t30 0 30 0 30 0 30 0 30 0 30 0v6H-60z' })),
    h('path.rim', { d: 'M18 8h84l-9 106a8 8 0 01-8 7H35a8 8 0 01-8-7z' }), full('water') ? h('path.done-mark', { d: 'M47 66l9 9 18-19' }) : h('path.add-mark' + (share('water') > .45 ? '.wet' : ''), { d: 'M60 54v24M48 66h24' })), `water-${key}`, { '--p': share('water') });
  const ring = (cls, p, ...kids) => h('svg.' + cls, { viewBox: '-65 -65 130 130', 'aria-hidden': 'true' }, h('circle.track', { r: 54 }), h('circle.arc', { r: 54, pathLength: 100, transform: 'rotate(-90)' }), kids);
  const turn = v => { const [x, y] = polar(Math.min(v, NIGHT) / NIGHT * 360, 54); return [x, y]; };
  const [gx, gy] = turn(day.goal.sleep), [hx, hy] = turn(day.sleep), knob = h('circle.knob', { r: 9, cx: hx, cy: hy }), grip = h('circle.grip', { r: 22, cx: hx, cy: hy }), lit = h('path.lit', { d: moon(share('sleep'), 28) });
  const dial = eased(ring('dial', 0, h('circle.goal-dot', { r: 3, cx: gx, cy: gy }), h('circle.dark', { r: 28 }), lit, knob, grip), `sleep-${key}`, { '--p': Math.min(1, day.sleep / NIGHT) });
  dial.setAttribute('id', 'sleep-dial');
  let hours = null, moved = false;
  const read = e => {
    const m = dial.getScreenCTM(), x = (e.clientX - m.e) / m.a, y = (e.clientY - m.f) / m.d;
    let v = Math.round(((Math.atan2(y, x) * 180 / Math.PI + 450) % 360) / 360 * NIGHT * 4) / 4;
    if (Math.abs(v - hours) > NIGHT / 2) v = hours > NIGHT / 2 ? NIGHT : 0; // no jump past midnight
    hours = v;
    dial.classList.add('held'); dial.style.setProperty('--p', String(v / NIGHT));
    const [kx, ky] = turn(v); for (const c of [knob, grip]) { c.setAttribute('cx', kx); c.setAttribute('cy', ky); } lit.setAttribute('d', moon(Math.min(1, v / day.goal.sleep), 28));
    if ($('sleep-value')) $('sleep-value').value = String(v);
  };
  // Only the knob can be dragged, and only a real drag counts, so scrolling past or a stray tap changes nothing.
  // Browsers do not all honour touch-action inside a drawing, so the knob also stops the page from scrolling itself.
  grip.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  grip.addEventListener('pointerdown', e => { if (e.button) return; hours = Math.min(day.sleep, NIGHT); moved = false; grip.setPointerCapture?.(e.pointerId); e.preventDefault(); });
  grip.addEventListener('pointermove', e => { if (hours !== null) { moved = true; read(e); } });
  grip.addEventListener('pointerup', () => { if (hours === null) return; const v = hours; hours = null; if (moved) set('sleep', v, 24); });
  grip.addEventListener('pointercancel', () => { hours = null; refresh(); });
  const steps = eased(ring('dial.steps', 0, h('path.bolt', { d: 'M5-26L-17 6H-1L-5 26 17-6H1z' })), `move-${key}`, { '--p': share('move') });
  return tile('Body', { cls: 'body' }, h('div.gauges', null,
    part('water', 'glasses', 1, 60, glass), part('sleep', 'hours', 0.5, 24, dial, true),
    part('move', 'minutes', 10, 1440, steps, false, h('div.chips', null, [15, 30, 45].map(n => button(`+${n}`, () => set('move', day.move + n, 1440), 'chip', { id: 'move-' + n, 'aria-label': `Add ${n} minutes` }))))),
    figuresRow(key, day));
}

// Numbers that are kept but never scored. Leaving a box empty is fine.
function figuresRow(key, day) {
  return h('div.figures', null, Object.entries(FIGURES).filter(([k]) => k !== 'fat' || day.body.fat).map(([k, [name, unit, min, max, whole]]) => h('label', { for: 'fig-' + k }, h('span', null, name, unit && ` (${unit})`),
    h('input', { id: 'fig-' + k, type: 'number', inputmode: 'decimal', min, max, step: 'any', placeholder: '–', value: day.body[k] === undefined ? '' : String(day.body[k]), onchange: e => {
      const v = Number(e.target.value), empty = e.target.value === '' && !e.target.validity.badInput;
      if (!empty && !(v >= min && v <= max)) { toast(`${name} is a number from ${min} to ${max}.`); refresh(); return; }
      e.target.defaultValue = e.target.value;
      act(() => store.changeDay(key, d => { if (empty) delete d.body[k]; else d.body[k] = whole ? Math.round(v) : Math.round(v * 10) / 10; }));
    } }))));
}

/* ---------- the day in five words, and one line to remember it by ---------- */
function checkIn(key, day, isToday) {
  const scale = (k, words, label) => h('div.scale-row', { role: 'group', 'aria-label': label }, h('span.name', null, label, h('span.area', null, day[k] ? words[day[k] - 1] : '')),
    h('div.five', null, words.map((w, i) => h('button.dot', { type: 'button', id: `${k}-${i + 1}`, class: 'dot' + (i < day[k] ? ' on' : ''), 'aria-pressed': String(day[k] === i + 1), 'aria-label': w, 'data-tip': w, onclick: () => act(() => store.changeDay(key, d => { d[k] = day[k] === i + 1 ? 0 : i + 1; })) }, h('i', { 'aria-hidden': 'true' })))));
  return tile(isToday ? 'How is today?' : 'How was it?', null, scale('mood', MOOD, 'Mood'), scale('energy', ENERGY, 'Energy'),
    h('label.field', { for: 'day-line' }, h('span', null, 'One line about the day'), h('input', { id: 'day-line', value: day.line, maxlength: 80, autocomplete: 'off', placeholder: 'What do you want to remember?', onchange: e => { const text = cleanText(e.target.value).slice(0, 80); e.target.defaultValue = e.target.value; if (text !== day.line) act(() => store.changeDay(key, d => { d.line = text; }), text ? 'Kept. You can find it on the year chart.' : 'Removed.'); } })));
}

/* ---------- a place for everything that is not for now ---------- */
function laterBlock(s, day) {
  const add = e => {
    e.preventDefault();
    const text = cleanText($('later-new').value).slice(0, 80);
    if (!text) { $('later-new').focus(); return; }
    if (s.later.length >= SCREEN.later) { toast('This list is full. Clear a few first.'); return; }
    if (act(() => store.change(n => { n.later.push({ id: store.newId(), text }); }))) { $('later-new').value = ''; setTimeout(() => $('later-new')?.focus(), 40); }
  };
  const drop = (n, id) => { n.later = n.later.filter(x => x.id !== id); };
  const shown = ui.extra === 'later' ? s.later : s.later.slice(0, 5);
  return tile('On your mind', null, h('p.note', null, 'Put it here so it stops circling. Move one to today when it is time.'),
    h('form.step-form', { id: 'later-form', novalidate: true, onsubmit: add }, h('input', { id: 'later-new', maxlength: 80, autocomplete: 'off', placeholder: 'Anything at all', 'aria-label': 'Something on your mind', 'data-draft': true }), h('button.tinted', { type: 'submit' }, 'Keep it')),
    s.later.length > 0 && h('ul.rows', { id: 'later' }, shown.map(x => h('li.row', null, h('span.name', null, x.text),
      button('Today', () => { if (day.tasks.length >= 3) { toast('Today already has three tasks. Finish or clear one first.'); return; } act(() => store.changeDay(todayKey(), (d, n) => { d.tasks.push({ id: store.newId(), text: x.text, done: false }); drop(n, x.id); }), 'Moved to today.', { undo: true }); }, 'pill', { id: 'later-do-' + x.id, 'aria-label': `Move to today: ${x.text}` }),
      button(icons.close(), () => act(() => store.change(n => drop(n, x.id)), 'Let go.', { undo: true }), 'round.faint', { id: 'later-rm-' + x.id, 'aria-label': `Remove ${x.text}` })))),
    s.later.length > shown.length && button(`Show all ${s.later.length}`, () => { ui.extra = 'later'; refresh(); }, 'link', { id: 'later-all' }));
}

/* ---------- the last seven days; tap one to open it ---------- */
function week(s, key, today) {
  const keys = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)), scores = keys.map(k => s.days[k] ? scoreDay(s.days[k]).total : null), logged = scores.filter(v => v !== null);
  return tile('Last seven days', { side: logged.length > 0 && h('span.area', null, `Average ${Math.round(logged.reduce((a, b) => a + b, 0) / logged.length)}`) },
    h('div.bars', null, keys.map((k, i) => { const v = scores[i], day = formatDate(k, { weekday: 'long' }); return h('button.bar-day', { type: 'button', id: 'day-' + k, 'aria-pressed': String(k === key), 'aria-label': `Open ${k === today ? 'today' : day}, ${v === null ? 'nothing logged' : `score ${v}`}`, onclick: () => { ui.day = k === today ? null : k; ui.scene = null; refresh(); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } },
      h('b', null, v === null ? '' : String(v)), eased(h('i'), 'week-' + k, { '--p': (v ?? 0) / 100 }), h('span', null, formatDate(k, { weekday: 'narrow' }))); })));
}

function formula(day, score) {
  const done = day.due.filter(i => day.done.includes(i)).length;
  const detail = { tasks: day.tasks.length ? `${day.tasks.filter(t => t.done).length} of ${day.tasks.length} done` : 'None written', habits: `${done} of ${day.due.length} done`, water: `${day.water} of ${day.goal.water} glasses`, sleep: `${day.sleep} of ${day.goal.sleep} hours`, move: `${day.move} of ${day.goal.move} minutes` };
  return tile('How the score adds up', null, h('table.sum', { id: 'formula' },
    h('tbody', null, PARTS.map(k => { const p = score.parts[k]; return h('tr', null, h('th', { scope: 'row' }, PART_LABEL[k]), h('td', null, p.max ? detail[k] : k === 'habits' ? 'None due' : 'Not measured'), h('td.num', null, p.max ? `${r1(p.points)} of ${r1(p.max)}` : 'Not counted')); })),
    h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Day score'), h('td', null, 'Rounded'), h('td.num', null, `${score.total} of 100`)))),
  h('p.note', null, 'Each part earns its points times how far you got, up to the goal.', !day.due.length && ' With no habits due, their 30 points are shared among the rest.'));
}

export function addStep(area, text) {
  const t = todayKey();
  if ((store.get().days[t]?.tasks.length ?? 0) >= 3) { toast('Today already has three tasks. Clear one first.'); return false; }
  return act(() => store.changeDay(t, d => { d.tasks.push({ id: store.newId(), text, done: false }); }), area ? `Added to today for ${AREAS.find(([k]) => k === area)[1].toLowerCase()}.` : 'Added to today.');
}
