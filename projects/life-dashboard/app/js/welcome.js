import { parseMoney, monthOf, todayKey } from './core.js';
import * as store from './store.js';
import { cleanText } from './schema.js';
import { h, ui, button, field, tile, feature, statement, act, download, refresh, toast, $ } from './ui.js';
import { DAILY, backup, currencySelect, newHabit, readDaily } from './settings.js';

export function welcomeView() {
  const s = store.get(), draft = { 'data-draft': true };
  const start = e => {
    e.preventDefault();
    const text = $('w-income').value.trim(), income = text ? parseMoney(text) : 0;
    if (income === null) { toast('Income should be an amount such as 4200.'); $('w-income').focus(); return; }
    const daily = {};
    for (const row of DAILY) { const v = readDaily('w-' + row[0], row); if (v === null) { $('w-' + row[0]).focus(); return; } daily[row[0]] = v; }
    const habits = [0, 1, 2].map(i => cleanText($('w-habit-' + i).value)).filter(Boolean), currency = $('w-currency').value;
    act(() => store.changePlan(n => {
      Object.assign(n, { daily, currency, ready: true });
      n.habits = habits.map(x => newHabit(x));
      if (income) n.money.income.push({ id: store.newId(), name: 'Income', amount: income, start: monthOf(todayKey()), end: null });
    }), 'Ready. Write what matters today.');
    scrollTo({ top: 0 });
  };
  return [
    statement('One calm place for your year.', 'Three habits, three daily goals and one income are enough to begin. Leave anything blank and add it later.'),
    moveTile(),
    feature('First setup', h('form.setup', { id: 'setup-form', novalidate: true, onsubmit: start },
      h('fieldset', null, h('legend', null, 'Habits to keep'), ['walk after lunch', 'read ten pages', 'phone away by ten'].map((p, i) => field(`Habit ${i + 1}`, h('input', { id: 'w-habit-' + i, maxlength: 80, autocomplete: 'off', placeholder: `Such as ${p}`, ...draft })))),
      h('fieldset', null, h('legend', null, 'A good day has'), DAILY.map(([k, n, unit, min, max, step]) => field(`${n}, ${unit}`, h('input', { id: 'w-' + k, type: 'number', inputmode: 'decimal', min, max, step, value: String(s.daily[k]), ...draft })))),
      h('fieldset', null, h('legend', null, 'Money each month'), field('Currency', currencySelect(s.currency, { id: 'w-currency', ...draft })), field('Take-home income', h('input', { id: 'w-income', inputmode: 'decimal', autocomplete: 'off', placeholder: 'Optional', ...draft }), 'Only you can open it.')),
      h('div.actions', null, h('button.primary', { type: 'submit', id: 'w-start' }, 'Start'), button('Skip for now', () => act(() => store.change(n => { n.ready = true; })), 'outline', { id: 'w-skip' })))),
    h('p.after', null, 'Have a backup? ', h('a', { href: '#settings' }, 'Open settings')),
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
