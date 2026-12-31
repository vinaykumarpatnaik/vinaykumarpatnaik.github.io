import { parseMoney, monthOf, planningYear, todayKey } from './core.js';
import * as store from './store.js';
import { cleanText } from './schema.js';
import { h, ui, icons, button, field, tile, feature, statement, act, download, refresh, toast, $ } from './ui.js';
import { IDEAS, newGoal } from './goals.js';
import { greeting, whereInYear } from './today.js';
import { DAILY, backup, currencySelect, newHabit, readDaily } from './settings.js';

const HABITS = ['Walk after lunch', 'Read ten pages', 'Phone away by ten', 'Strength training', 'Write one line about the day', 'Cook at home'];
/** First setup: tap what this year is for. Everything is optional and can change later. */
export function welcomeView() {
  const s = store.get(), draft = { 'data-draft': true }, year = planningYear(todayKey()), on = k => ui.picks.includes(k);
  const chip = (k, text) => button([h('span.chip-mark', { 'aria-hidden': 'true' }, icons.check()), text], e => { ui.picks = on(k) ? ui.picks.filter(x => x !== k) : [...ui.picks, k]; e.currentTarget.setAttribute('aria-pressed', String(on(k))); $('w-start').textContent = begin(); }, 'chip.choice', { id: 'pick-' + k, 'aria-pressed': String(on(k)) });
  const begin = () => ui.picks.length ? `Start with ${ui.picks.length} ${ui.picks.length === 1 ? 'thing' : 'things'}` : 'Start';
  const start = e => {
    e.preventDefault();
    const text = $('w-income').value.trim(), income = text ? parseMoney(text) : 0;
    if (income === null) { toast('Income should be an amount such as 4200.'); $('w-income').focus(); return; }
    const daily = {};
    for (const row of DAILY) { const v = readDaily('w-' + row[0], row); if (v === null) { $('w-' + row[0]).focus(); return; } daily[row[0]] = v; }
    const own = cleanText($('w-goal').value).slice(0, 80), currency = $('w-currency').value, name = cleanText($('w-name').value).slice(0, 40);
    const habits = [...HABITS.filter((_, i) => on('habit' + i)), cleanText($('w-habit').value).slice(0, 80)].filter(Boolean);
    if (act(() => store.changePlan(n => {
      Object.assign(n, { daily, currency, name, ready: true });
      n.habits.push(...[...new Set(habits)].filter(x => !n.habits.some(y => !y.end && y.name.toLowerCase() === x.toLowerCase())).map(x => newHabit(x)));
      n.goals.push(...IDEAS.filter(([, area]) => on('goal-' + area)).map(([t, area, target]) => newGoal(t, area, year, target)), ...(own ? [newGoal(own, null, year)] : []));
      if (income) n.money.income.push({ id: store.newId(), name: 'Income', amount: income, start: monthOf(todayKey()), end: null });
    }), 'Ready. Write what matters today.')) ui.picks = [];
    scrollTo({ top: 0 });
  };
  return [
    statement(greeting(s), `${whereInYear(todayKey())} This is a calm place for your days, goals and money. Tap what fits you, or skip and look around. You can change all of it later.`),
    moveTile(),
    feature('First setup', h('form', { id: 'setup-form', novalidate: true, onsubmit: start },
      h('h2', null, 'The year ahead is for'), h('div.chips', null, IDEAS.map(([t, area]) => chip('goal-' + area, t))), field('Or in your words', h('input', { id: 'w-goal', maxlength: 80, autocomplete: 'off', placeholder: 'Run a 10K', ...draft })),
      h('h2', null, 'Most days I want to'), h('div.chips', null, HABITS.map((t, i) => chip('habit' + i, t))), field('Or something else', h('input', { id: 'w-habit', maxlength: 80, autocomplete: 'off', placeholder: 'Stretch before bed', ...draft })),
      h('div.setup', null,
        h('fieldset', null, h('legend', null, 'A good day has'), DAILY.map(([k, n, unit, min, max, step]) => field(`${n}, ${unit}`, h('input', { id: 'w-' + k, type: 'number', inputmode: 'decimal', min, max, step, value: String(s.daily[k]), ...draft })))),
        h('fieldset', null, h('legend', null, 'Money each month'), field('Currency', currencySelect(s.currency, { id: 'w-currency', ...draft })), field('Take-home income', h('input', { id: 'w-income', inputmode: 'decimal', autocomplete: 'off', placeholder: 'Optional', ...draft }), 'Used to work out what is safe to spend.')),
        h('fieldset', null, h('legend', null, 'You'), field('What to call you', h('input', { id: 'w-name', maxlength: 40, autocomplete: 'given-name', value: s.name, placeholder: 'Your first name', ...draft })))),
      h('div.actions', null, h('button.primary', { type: 'submit', id: 'w-start' }, begin()), button('Skip for now', () => act(() => store.change(n => { n.ready = true; })), 'outline', { id: 'w-skip' })))),
  ];
}
/** Offers, once, a copy that only this browser has: the server no longer knew it, and nobody had deleted it. */
export function moveTile() {
  const old = store.oldData();
  if (!old || ui.moveLater) return null;
  if (old.broken) return tile('A copy only this browser has', { cls: 'ask' }, h('p', null, 'It is here but could not be read, so it was not moved.'),
    h('div.actions', null, button('Download the copy', () => download(`life-dashboard-unreadable-${todayKey()}.json`, old.raw), 'outline', { id: 'raw-copy' }), button('Remove it', () => { store.dropOld(); toast('Removed from this browser.'); }, 'link', { id: 'raw-reset' })));
  const days = Object.keys(old.state.days).length, spent = old.state.money.spending.length;
  return tile('Move what is in this browser?', { cls: 'ask' },
    h('p', null, `This browser holds ${days} ${days === 1 ? 'day' : 'days'} and ${spent} spending ${spent === 1 ? 'entry' : 'entries'} that the server no longer knows. A backup file is saved first. Anything newer on the server stays as it is.`),
    h('div.actions', null, button('Back up and move', () => { backup(old.state); toast(store.moveOld() ?? 'Backup saved. Moving your entries now.'); }, 'tinted', { id: 'move-old' }), button('Not now', () => { ui.moveLater = true; refresh(); }, 'link', { id: 'move-later' })));
}
export function waitingView(status) {
  if (status === 'signin') return [statement('Your session has ended.', 'Sign in again to open your dashboard. Nothing is shown until then.'), h('div.actions', null, button('Sign in', () => location.reload(), 'primary', { id: 'sign-in' }))];
  if (status === 'offline') return [statement('No connection yet.', 'This browser has not opened your dashboard before, so it needs to connect once. It keeps trying.')];
  return [statement('Opening your dashboard.', 'Fetching your entries.')];
}
