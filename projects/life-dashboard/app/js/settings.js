import { AREAS, CURRENCIES, FIGURES, DAY_NAMES, formatDate, goalsIn, monthOf, planningYear, setPlan, todayKey, yearRange } from './core.js';
import * as store from './store.js';
import * as sync from './sync.js';
import { moveTile } from './welcome.js';
import { saveTheme } from './storage.js';
import { parseImport, ImportError, MAX_BYTES, cleanText } from './schema.js';
import { h, ui, resetUi, icons, button, field, tile, feature, statement, act, refresh, toast, focusSoon, download, $ } from './ui.js';

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const root = document.documentElement;

const prompt = () => `Help me set up my personal dashboard for ${planningYear(todayKey())}. Interview me, one short question at a time, and wait for each answer. Skip anything I do not want to share, and do not ask for account numbers, passwords or other private identifiers.

Cover these, in order:
1. My currency (one of ${CURRENCIES.join(', ')}).
2. Two to four goals for ${planningYear(todayKey())}, which area each belongs to: ${AREAS.map(([k]) => k).join(', ')}, and two to five small steps towards each.
3. Three to five habits, small enough to keep on a bad day, and which weekdays each is for.
4. Daily targets: glasses of water (1 to 30), hours of sleep (1 to 16), minutes of movement (1 to 600).
5. Monthly take-home income.
6. Monthly bills: name, amount and the day of the month each is due (1 to 31).
7. What I am saving for, the target, and how much I plan to save each month.

Then show me a short summary and ask if it is right. When I say yes, reply with only one JSON code block in exactly this shape. Use plain numbers without currency symbols. Leave out any part I skipped, and add no other fields. Names must be 80 characters or fewer.

{
  "kind": "life-dashboard-setup",
  "v": 1,
  "currency": "USD",
  "goals": [{ "text": "Run a 10K", "area": "body", "steps": ["Buy shoes", "Run 5K without stopping"] }],
  "habits": [{ "name": "Walk after lunch", "days": ["mon", "tue", "wed", "thu", "fri"] }],
  "daily": { "water": 8, "sleep": 8, "move": 30 },
  "income": [{ "name": "Salary", "amount": 4200 }],
  "bills": [{ "name": "Rent", "amount": 1450, "day": 1 }],
  "savings": { "name": "Emergency fund", "target": 6000, "monthly": 300 }
}

Days are ${DAY_NAMES.join(', ')}.`;

export const newHabit = (name, days = [0, 1, 2, 3, 4, 5, 6]) => ({ id: store.newId(), name, days, start: todayKey(), end: null });
function removeHabit(s, id) {
  const x = s.habits.find(i => i.id === id), today = todayKey();
  if (x.start < today) x.end = today; else s.habits = s.habits.filter(i => i !== x);
  const rec = s.days[today]; if (rec) rec.done = rec.done.filter(i => i !== id);
}

export function settingsView() {
  const s = store.get();
  return [
    statement(s.name ? `${s.name}’s dashboard.` : 'Your dashboard.', 'This is a demo. Changes disappear when you reload, and nothing is saved or sent.'),
    preview(),
    moveTile(),
    feature('About you', youBlock(s)),
    h('div.columns', null,
      h('div.column', null, habitsTile(s)),
      h('div.column', null, goalsTile(s), deviceTile(), backupTile(), wipeTile())),
    tile('Let Claude interview you', { cls: 'talk' }, h('div.claude', null,
      h('div', null,
        h('p.note', null, 'Copy the prompt into a chat with Claude and answer its questions. It ends with a block of text to paste here. What you type in that chat goes to Claude, so share only what you want to.'),
        h('div.actions', null, button('Copy prompt', copyPrompt, 'primary', { id: 'copy-prompt' })),
        h('details', { id: 'prompt-box' }, h('summary', null, 'Read the prompt first'), h('textarea', { id: 'prompt-text', readonly: true, rows: 8, 'aria-label': 'Prompt for Claude' }, prompt()))),
      h('div', null, field('Paste the setup here', h('textarea', { id: 'paste', rows: 6, spellcheck: 'false', autocomplete: 'off', 'data-draft': true })),
        h('div.actions', null, button('Check setup', () => check($('paste').value), 'outline', { id: 'check-paste' }))))),
  ];
}
async function copyPrompt() {
  try { await navigator.clipboard.writeText(prompt()); toast('Prompt copied. Paste it into a chat with Claude.'); }
  catch { $('prompt-box').open = true; $('prompt-text').focus(); $('prompt-text').select(); toast('This browser blocked copying. The prompt is selected, so copy it by hand.'); }
}

/* ---------- import ---------- */
function showPreview(pending, error = '') { ui.pending = pending; ui.pendingError = error; refresh(); setTimeout(() => { const p = $('preview'); p?.scrollIntoView({ block: 'center' }); p?.focus({ preventScroll: true }); }, 50); }
function closePreview() { ui.pending = null; ui.pendingError = ''; refresh(); }
function check(raw) {
  try { showPreview(parseImport(raw)); } catch (e) { if (!(e instanceof ImportError)) throw e; showPreview(null, e.message + '.'); }
}
async function readFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > MAX_BYTES) { showPreview(null, `That file is over ${MAX_BYTES / 1024 / 1024} MB, so it was not read.`); return; }
  let raw;
  try { raw = await file.text(); } catch { showPreview(null, 'That file could not be read. Choose it again.'); return; }
  check(raw);
}
function applySetup(s, d) {
  const ym = monthOf(todayKey()), year = planningYear(todayKey()), same = (list, name) => list.some(x => !x.end && x.name.toLowerCase() === name.toLowerCase());
  if (d.currency) s.currency = d.currency;
  if (d.daily) s.daily = d.daily;
  for (const x of d.habits) if (!same(s.habits, x.name)) s.habits.push(newHabit(x.name, x.days));
  for (const x of d.goals) if (!goalsIn(s, year).some(g => g.text.toLowerCase() === x.text.toLowerCase())) s.goals.push({ id: store.newId(), text: x.text, area: x.area, done: false, year, steps: x.steps.map(t => ({ id: store.newId(), text: t, done: false })), count: null });
  for (const x of d.income) if (!same(s.money.income, x.name)) s.money.income.push({ id: store.newId(), ...x, start: ym, end: null });
  for (const x of d.bills) if (!same(s.money.bills, x.name)) s.money.bills.push({ id: store.newId(), ...x, paid: [], start: ym, end: null });
  if (d.savings) { Object.assign(s.money.savings, { name: d.savings.name, target: d.savings.target }); setPlan(s.money.savings, d.savings.monthly, ym); }
  s.ready = true;
}
/** Days measured elsewhere: what the file holds, and what it will and will not touch. */
function daysPreview(data) {
  const { days } = data;
  const keys = Object.keys(days).sort(), day = k => formatDate(k, { year: 'numeric', month: 'long', day: 'numeric' }), have = f => keys.filter(k => days[k][f] ?? days[k].body[f]).length;
  const holds = [['water', 'Water'], ['sleep', 'Sleep'], ['move', 'Movement'], ...Object.entries(FIGURES).map(([k, [n]]) => [k, n])].filter(([k]) => have(k));
  const apply = () => { if (act(() => store.bring(data), `Added ${count(keys.length, 'day')}.`, { undo: true })) closePreview(); };
  return h('section.tile.preview', { id: 'preview', tabindex: -1, 'aria-label': 'Check before adding' }, h('h2', null, `Add ${count(keys.length, 'day')}?`),
    h('ul.rows', null, h('li.row', null, h('span.when', null, 'Dates'), h('span.name', null, `${day(keys[0])} to ${day(keys.at(-1))}`)), h('li.row', null, h('span.when', null, 'Holds'), h('span.name', null, holds.map(([k, n]) => `${n.toLowerCase()} on ${have(k)}`).join(', ')))),
    h('p.note', null, 'Only empty places are filled, so nothing you logged here is replaced. These days are scored on what was measured, not on tasks you could not have written.'),
    h('div.actions', null, button('Add these days', apply, 'primary', { id: 'apply-import' }), button('Cancel', closePreview, 'outline', { id: 'preview-close' })));
}
function preview() {
  if (ui.pendingError) return h('section.tile.preview', { id: 'preview', tabindex: -1, role: 'alert' }, h('h2', null, 'Not imported'), h('p', null, ui.pendingError), h('p.note', null, 'Nothing was changed.'), h('div.actions', null, button('Close', closePreview, 'outline', { id: 'preview-close' })));
  if (!ui.pending) return null;
  if (ui.pending.kind === 'days') return daysPreview(ui.pending.data);
  const { kind, data: d, saved } = ui.pending, setup = kind === 'setup', g = d.daily;
  const lines = setup
    ? [['Habits', d.habits.map(x => x.name)], [`Goals for ${planningYear(todayKey())}`, d.goals.map(x => x.steps.length ? `${x.text} (${count(x.steps.length, 'step')})` : x.text)], ['Income', d.income.map(x => x.name)], ['Bills', d.bills.map(x => x.name)], ['Savings', d.savings ? [d.savings.name || 'A savings plan'] : []], ['Daily', g ? [`${g.water} glasses`, `${g.sleep} hours`, `${g.move} minutes`] : []], ['Currency', d.currency ? [d.currency] : []]]
    : [['Saved', [formatDate(saved, { year: 'numeric', month: 'long', day: 'numeric' })]], ['Holds', [count(Object.keys(d.days).length, 'day'), count(d.habits.filter(x => !x.end).length, 'habit'), count(d.money.bills.length, 'bill'), count(d.money.spending.length, 'spending entry', 'spending entries'), count(Object.keys(d.wheel).length, 'wheel')]]];
  const wait = setup ? 1 : store.daysToSend(d);
  const apply = () => {
    const undo = store.get().ready;
    if (act(() => setup ? store.changePlan(s => applySetup(s, d)) : store.replace(d), setup ? 'Setup added.' : 'Backup restored.', { undo })) { if ($('paste')) $('paste').value = ''; closePreview(); }
  };
  return h('section.tile.preview', { id: 'preview', tabindex: -1, 'aria-label': 'Check before importing' },
    h('h2', null, setup ? 'Ready to add this setup' : 'Replace everything with this backup?'),
    h('ul.rows', null, lines.filter(([, v]) => v.length).map(([k, v]) => h('li.row', null, h('span.when', null, k), h('span.name', null, v.join(', '))))),
    h('p.note', null, setup ? 'New items are added to what you have. Items with the same name are left alone. Daily goals, currency and the savings plan are replaced if they are listed.' : sync.enabled ? 'Your entries are replaced on every device. You can undo for a few seconds, and the history keeps what was there.' : 'What is here now is replaced. You can undo for a few seconds after.'),
    sync.enabled && wait > 1 && h('p.note', null, `This is a large backup. Sending all of it takes about ${wait} days, so keep using this browser until it says Saved.`),
    h('div.actions', null, button(setup ? 'Add this setup' : 'Restore backup', apply, 'primary', { id: 'apply-import' }), button('Cancel', closePreview, 'outline', { id: 'preview-close' })));
}

/* ---------- tiles ---------- */
// Saves a renamed item, or puts the old name back when the new one is empty.
const rename = (was, save, need) => e => {
  const text = cleanText(e.target.value).slice(0, 80);
  if (!text) { e.target.value = was; toast(need); return; }
  e.target.defaultValue = e.target.value;
  if (text !== was) save(text);
};
function habitsTile(s) {
  const list = s.habits.filter(x => !x.end);
  const days = x => h('div.weekdays', { role: 'group', 'aria-label': `Days for ${x.name}` }, ORDER.map(d => {
    const on = x.days.includes(d);
    return h('button.wd', { type: 'button', id: `wd-${x.id}-${d}`, 'aria-pressed': String(on), 'aria-label': DAY[d], onclick: () => {
      if (on && x.days.length === 1) { toast('Keep at least one day, or remove the habit.'); return; }
      act(() => store.changePlan(n => { const y = n.habits.find(y => y.id === x.id); y.days = on ? y.days.filter(i => i !== d) : [...y.days, d].sort(); }));
    } }, DAY[d][0]);
  }));
  const add = e => {
    e.preventDefault();
    const name = cleanText($('new-habit').value).slice(0, 80);
    if (!name) { $('new-habit').focus(); toast('Write the habit first.'); return; }
    if (list.length >= 20) { toast('Twenty habits is the limit. Remove one first.'); return; }
    if (act(() => store.changePlan(n => { n.habits.push(newHabit(name)); }), `Added ${name}.`)) $('new-habit').value = '';
  };
  return tile('Habits', null, list.length ? h('ul.edit-list', null, list.map(x => h('li', null,
    h('div.edit-top', null, h('input', { id: 'name-' + x.id, value: x.name, maxlength: 80, autocomplete: 'off', 'aria-label': 'Habit name', onchange: rename(x.name, name => act(() => store.changePlan(n => { n.habits.find(y => y.id === x.id).name = name; }), 'Habit renamed.'), 'A habit needs a name. Use the cross to remove it.') }),
      button(icons.close(), () => act(() => store.changePlan(n => removeHabit(n, x.id)), `Removed ${x.name}. Earlier days keep it.`, { undo: true }), 'round.faint', { id: 'rm-' + x.id, 'aria-label': `Remove ${x.name}` })), days(x)))) : h('p.empty', null, 'No habits yet.'),
  h('form.line-form', { id: 'habit-form', novalidate: true, onsubmit: add }, field('New habit', h('input', { id: 'new-habit', maxlength: 80, autocomplete: 'off', placeholder: 'Walk after lunch', 'data-draft': true })), h('button.tinted', { type: 'submit' }, 'Add habit')));
}
const areaSelect = (id, value, props) => h('select', { id, ...props }, h('option', { value: '', selected: !value }, 'Any area'), AREAS.map(([k, n]) => h('option', { value: k, selected: k === value }, n)));
function goalsTile(s) {
  const today = todayKey(), { first, last } = yearRange(s, today), year = Math.min(last, Math.max(first, ui.goalYear ?? planningYear(today))), goals = goalsIn(s, year);
  const turn = n => () => { ui.goalYear = year + n; refresh(); };
  const pager = h('div.pager', null,
    button(icons.prev(), turn(-1), 'round', { id: 'goals-prev', 'aria-label': `Goals for ${year - 1}`, disabled: year <= first }),
    button(icons.next(), turn(1), 'round', { id: 'goals-next', 'aria-label': `Goals for ${year + 1}`, disabled: year >= last }));
  const edit = (id, fn, msg) => act(() => store.change(n => fn(n.goals.find(x => x.id === id))), msg);
  const add = e => {
    e.preventDefault();
    const text = cleanText($('new-goal').value).slice(0, 80), area = $('new-area').value || null;
    if (!text) { $('new-goal').focus(); toast('Write the goal first.'); return; }
    if (act(() => store.change(n => { n.goals.push({ id: store.newId(), text, area, done: false, year, steps: [], count: null }); }), 'Goal added.')) $('new-goal').value = '';
  };
  return tile(`Goals for ${year}`, { side: pager }, goals.length ? h('ul.edit-list', null, goals.map(g => h('li', null, h('div.edit-top', null,
    h('input', { id: 'gt-' + g.id, value: g.text, maxlength: 80, autocomplete: 'off', 'aria-label': 'Goal', onchange: rename(g.text, text => edit(g.id, x => { x.text = text; }, 'Goal saved.'), 'A goal needs a few words. Use the cross to remove it.') }),
    areaSelect('ga-' + g.id, g.area, { 'aria-label': `Area for ${g.text}`, onchange: e => { const area = e.target.value || null; edit(g.id, x => { x.area = area; }); } }),
    button(icons.close(), () => act(() => store.change(n => { n.goals = n.goals.filter(x => x.id !== g.id); }), 'Goal removed.', { undo: true }), 'round.faint', { id: 'gr-' + g.id, 'aria-label': `Remove ${g.text}` }))))) : h('p.empty', null, `No goals for ${year} yet. They show under the year.`),
  h('form.line-form', { id: 'goal-form', novalidate: true, onsubmit: add }, field('New goal', h('input', { id: 'new-goal', maxlength: 80, autocomplete: 'off', placeholder: 'Run a 10K', 'data-draft': true })), field('Area', areaSelect('new-area', null, { 'data-draft': true })), h('button.tinted', { type: 'submit' }, 'Add goal')));
}
export const DAILY = [['water', 'Water', 'glasses', 1, 30, 1], ['sleep', 'Sleep', 'hours', 1, 16, 0.5], ['move', 'Movement', 'minutes', 1, 600, 5]];
export function readDaily(id, [k, n, , min, max]) {
  const el = $(id), v = Number(el.value);
  if (el.value !== '' && v >= min && v <= max && (k === 'sleep' || Number.isInteger(v))) return v;
  toast(`${n} is a ${k === 'sleep' ? '' : 'whole '}number from ${min} to ${max}.`);
  return null;
}
function dailyFields(s) {
  return [h('h2', null, 'A good day has'), h('div.trio', null, DAILY.map(row => { const [k, n, unit, min, max, step] = row; return field(`${n}, ${unit}`, h('input', { id: 'daily-' + k, type: 'number', inputmode: 'decimal', min, max, step, value: String(s.daily[k]), onchange: e => {
    const v = readDaily('daily-' + k, row);
    if (v === null) { e.target.value = String(s.daily[k]); return; }
    e.target.defaultValue = e.target.value;
    act(() => store.changePlan(x => { x.daily[k] = v; }), 'Daily goal saved.');
  } })); })), h('p.note', null, 'Changes count from today. Earlier days keep the goals they had.')];
}
export function currencySelect(value, props) {
  let names; try { names = new Intl.DisplayNames(undefined, { type: 'currency' }); } catch { names = { of: c => c }; }
  return h('select', props, CURRENCIES.map(c => h('option', { value: c, selected: c === value }, `${c}, ${names.of(c)}`)));
}
function youBlock(s) {
  const setTheme = e => {
    const v = e.target.value;
    if (v === 'auto') delete root.dataset.theme; else root.dataset.theme = v;
    try { saveTheme(v); } catch { toast('Set for now, but this browser would not save it.'); }
  };
  const called = e => { const name = cleanText(e.target.value).slice(0, 40); e.target.defaultValue = e.target.value; if (name !== s.name) act(() => store.change(n => { n.name = name; }), name ? `Hello, ${name}.` : 'Name removed.'); };
  return h('div.feature-grid', null, h('div.you', null, h('h2', null, 'You'), field('What to call you', h('input', { id: 'your-name', value: s.name, placeholder: 'Your first name', maxlength: 40, autocomplete: 'given-name', onchange: called })), h('div.trio.two', null,
    field('Currency', currencySelect(s.currency, { id: 'currency', onchange: e => { const c = e.target.value; act(() => store.change(n => { n.currency = c; }), 'Currency changed. Amounts keep their numbers.'); } })),
    field('Appearance', h('select', { id: 'theme', onchange: setTheme }, [['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, n]) => h('option', { value: v, selected: v === (root.dataset.theme ?? 'auto') }, n)))))), h('div.you', null, dailyFields(s)));
}
function deviceTile() {
  if (!sync.enabled) return null;
  const me = store.thisDevice(), n = store.pending().length, aside = store.heldBack().length || store.oldData();
  const save = rename(me.name, name => { sync.renameDevice(name.slice(0, 40)); toast('Device renamed.'); }, 'A device needs a name, so you can tell it apart in the history.');
  return tile('This device', { side: h('a.more', { href: '#history' }, 'See history') },
    field('Name', h('input', { id: 'device-name', value: me.name, maxlength: 40, autocomplete: 'off', onchange: save })),
    h('p.note', null, 'On a computer you share, sign out when you finish. That removes the copy kept in this browser.'),
    button('Sign out and clear this device', () => { if (n || !sync.online()) { toast(n ? 'Some changes are not sent yet. Connect and wait for Saved first.' : 'Connect first, so nothing is lost.'); return; }
      if (aside && !ui.leaveAnyway) { ui.leaveAnyway = true; toast('This device holds entries the server does not have. Save or remove them first, or press again to clear them too.'); return; }
      sync.leave(); }, 'link', { id: 'leave' }));
}
function backupTile() {
  return tile('Backup', null, h('p.note', null, 'A file you hold yourself, in case you ever lose access. It has every entry, but not the history.'),
    h('div.actions', null, button('Download backup', () => { backup(store.get()); toast('Backup downloaded. It holds your money details, so keep it private.'); }, 'tinted', { id: 'backup' })),
    field('Restore a backup, or add days from a file', h('input', { id: 'restore', type: 'file', accept: '.json,application/json', onchange: readFile })));
}
export const backup = data => download(`life-dashboard-backup-${todayKey()}.json`, JSON.stringify({ kind: 'life-dashboard-backup', saved: todayKey(), data }, null, 1));
function wipeTile() {
  if (!ui.confirmWipe) return tile('Delete everything', null, h('p.note', null, sync.enabled ? 'Removes every entry and the history, here, on the server and on your other devices.' : 'Removes every entry.'), button('Delete everything', () => { ui.confirmWipe = true; refresh(); focusSoon('wipe-no'); }, 'link', { id: 'wipe' }));
  return tile('Delete everything?', { cls: 'ask' }, h('p', null, 'Every day, bill, habit, wheel and goal goes, with the whole history. A device that is offline is cleared when it next connects. Without a backup file this cannot be undone.'),
    h('div.actions', null, button('Keep my data', () => { ui.confirmWipe = false; refresh(); focusSoon('wipe'); }, 'outline', { id: 'wipe-no' }),
      button('Yes, delete it all', async e => {
        e.currentTarget.disabled = true;
        if (!await sync.wipe()) { toast('The server did not answer, so this may not have happened. Check the connection and try again.'); refresh(); return; }
        resetUi(); delete root.dataset.theme; try { saveTheme('auto'); } catch { /* already blocked */ }
        location.hash = 'today'; refresh(); toast('Everything is deleted.');
      }, 'ink', { id: 'wipe-yes' })));
}
