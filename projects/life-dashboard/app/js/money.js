import { activeIn, addMonths, billStatus, dateIn, daysInMonth, endItem, formatDate, formatMoney, formatMonth, isDate, monthOf, monthSummary, monthsToSave, setPlan, spendingBy, parseMoney, savedTotal, todayKey } from './core.js';
import * as store from './store.js';
import { cleanText } from './schema.js';
import { h, ui, icons, button, field, tile, feature, statement, act, refresh, toast, focusSoon, eased, $ } from './ui.js';

const cash = v => formatMoney(v, store.get().currency);
const plain = v => (v / 100).toFixed(v % 100 ? 2 : 0);
const shortDate = key => formatDate(key, { month: 'short', day: 'numeric' });
const amountInput = (id, value) => h('input', { id, inputmode: 'decimal', autocomplete: 'off', value, placeholder: '0.00', 'data-draft': value === undefined });
export function readAmount(id, zero = false) {
  const el = $(id), v = parseMoney(el.value);
  if (v !== null && (zero || v >= 1)) return v;
  el.setCustomValidity('Enter an amount such as 12.50'); el.reportValidity();
  el.addEventListener('input', () => el.setCustomValidity(''), { once: true });
  return null;
}

export function spendForm(date) {
  return h('form.line-form', { id: 'spend-form', novalidate: true, onsubmit: e => {
    e.preventDefault();
    const amount = readAmount('spend-amount'); if (amount === null) return;
    const when = $('spend-date').value;
    if (!isDate(when)) { toast('Choose a date between 2000 and 2099.'); $('spend-date').focus(); return; }
    const name = cleanText($('spend-name').value).slice(0, 80) || 'Spending';
    if (act(() => store.change(s => { s.money.spending.push({ id: store.newId(), name, amount, date: when }); }), `Added ${cash(amount)}.`, { undo: true })) { $('spend-amount').value = ''; $('spend-name').value = ''; $('spend-amount').focus(); }
  } },
    field('Amount', amountInput('spend-amount')),
    field('What for', h('input', { id: 'spend-name', maxlength: 80, autocomplete: 'off', placeholder: 'Groceries', 'data-draft': true })),
    field('Date', h('input', { id: 'spend-date', type: 'date', value: date, min: '2000-01-01', max: '2099-12-31' })),
    h('button.tinted', { type: 'submit' }, 'Add spending'));
}

export function moneyView() {
  const s = store.get(), today = todayKey(), ym = ui.month ?? monthOf(today), m = monthSummary(s, ym, today);
  const go = n => () => { const t = addMonths(ym, n); ui.month = t === monthOf(today) ? null : t; ui.edit = null; refresh(); };
  const name = formatMonth(ym, { month: 'long' });
  const date = m.phase === 'now' ? today : m.phase === 'past' ? dateIn(ym, 31) : ym + '-01';
  const l = lead(m, name);
  return [
    statement(l.title, l.lede, [
      h('span.month', null, formatMonth(ym)),
      ui.month && button('This month', () => { ui.month = null; ui.edit = null; refresh(); }, 'link', { id: 'month-now' }),
      button(icons.prev(), go(-1), 'round', { id: 'month-prev', 'aria-label': 'Previous month', disabled: ym <= '2020-01' }),
      button(icons.next(), go(1), 'round', { id: 'month-next', 'aria-label': 'Next month', disabled: ym >= '2090-12' })]),
    feature('Safe to spend',
      h('div.feature-grid', null,
        h('div.lead', null, h('p.figure.big' + (l.big === 'Not set' ? '.quiet' : l.big.length > 10 ? '.longer' : ''), { id: 'safe' }, l.big), h('p.lead-label', null, l.label), h('p.note', null, l.note)),
        ledger(m)),
      monthStrip(s, ym, today, name)),
    h('div.columns', null,
      h('div.column', null, itemsBlock('bills', s, ym, today, name), itemsBlock('income', s, ym, today, name), whereItWent(s, ym, name)),
      h('div.column', null, tile('Spending', null, spendForm(date), spendList(s, ym)), savingsBlock(s, ym, today))),
  ];
}
function lead(m, name) {
  if (!m.income && !m.over) return { title: 'Know what is safe to spend.', lede: 'Add income first, then bills. The rest is one line a day.', big: 'Not set', label: 'Safe to spend', note: 'Add your income below to see this number.' };
  if (m.phase === 'past') return { title: m.over ? `${name} ended over.` : `${name} is closed.`, lede: 'You can still correct bills and spending.', big: cash(m.left), label: m.over ? 'Over at the end of the month' : 'Left at the end of the month', note: 'After bills, planned savings and spending.' };
  const each = m.phase === 'now' ? 'Safe to spend today' : 'Safe to spend each day';
  if (m.over) return { title: `${name} is over its limit.`, lede: 'Trim a bill, lower planned savings or pause spending.', big: cash(0), label: each, note: `You are ${cash(m.over)} over for the month.` };
  return { title: m.perDay ? `${name} is on course.` : `${name} is fully used.`, lede: `${cash(m.left)} is left for ${m.daysLeft === 1 ? 'the last day' : `${m.daysLeft} days`}, with every bill already set aside.`, big: cash(m.perDay), label: each, note: m.phase === 'now' && m.daysLeft > 1 ? 'Spend less and tomorrow’s number goes up.' : '' };
}
function ledger(m) {
  const row = (sign, label, detail, v, cls = '') => h('tr' + cls, null, h('th', { scope: 'row' }, h('span.sign', { 'aria-hidden': 'true' }, sign), label), h('td', null, detail), h('td.num', null, v));
  return h('table.sum' + (cash(Math.max(m.income, Math.abs(m.left))).length > 11 ? '.tight' : ''), { id: 'ledger' }, h('tbody', null,
    row('', 'Income', '', cash(m.income)), row('−', 'Bills', m.bills ? `${cash(m.paid)} paid` : '', cash(m.bills)), row('−', 'Planned savings', '', cash(m.savings)), row('−', 'Spent so far', '', cash(m.spent)), row('=', 'Left', '', cash(m.left), '.total'),
    m.phase !== 'past' && row('÷', 'Days left', m.phase === 'now' ? 'Counting today' : 'Whole month', String(m.daysLeft))));
}

// One column per day: spending as bars, bills as markers on their due date.
function monthStrip(s, ym, today, name) {
  const n = daysInMonth(ym), totals = Array(n + 1).fill(0), bills = activeIn(s.money.bills, ym);
  for (const x of s.money.spending) if (monthOf(x.date) === ym) totals[+x.date.slice(8)] += x.amount;
  const max = Math.max(...totals), spent = totals.reduce((a, b) => a + b, 0);
  if (!max && !bills.length) return null;
  const days = Array.from({ length: n }, (_, i) => {
    const d = i + 1, key = dateIn(ym, d), due = bills.filter(b => dateIn(ym, b.day) === key);
    const tip = [shortDate(key), totals[d] ? `${cash(totals[d])} spent` : 'Nothing spent', ...due.map(b => `${b.name}, ${cash(b.amount)}${b.paid.includes(ym) ? ', paid' : ' due'}`)].join('\n');
    return h('div.sday' + (key === today ? '.now' : ''), { 'data-tip': tip }, h('span.marks', null, due.length > 0 && h('i', { class: due.every(b => b.paid.includes(ym)) ? 'on' : '' })), h('span.bar', { class: totals[d] ? 'bar' : 'bar none', vars: { '--v': String(max ? totals[d] / max : 0) } }), h('span.sn', null, d === 1 || (d % 5 === 0 && d < 30) || d === n ? String(d) : ''));
  });
  return h('figure.strip', null, h('div.sdays', { role: 'img', 'aria-label': `${cash(spent)} spent in ${name}. ${bills.length} ${bills.length === 1 ? 'bill' : 'bills'}. The lists below give every item.`, vars: { '--n': String(n) } }, days),
    h('figcaption', null, h('span', null, h('i.key'), max ? `Spent that day, highest ${cash(max)}` : 'Spent that day'), bills.length > 0 && [h('span', null, h('i.key.due'), 'Bill due'), h('span', null, h('i.key.due.on'), 'Bill paid')]));
}

function itemForm(kind, ym, item, name) {
  const bill = kind === 'bills', p = item ? 'edit' : kind;
  const save = e => {
    e.preventDefault();
    const label = cleanText($(p + '-name').value).slice(0, 80);
    if (!label) { toast(bill ? 'Name the bill first.' : 'Name where the income comes from first.'); $(p + '-name').focus(); return; }
    const amount = readAmount(p + '-amount'); if (amount === null) return;
    const day = bill ? Number($(p + '-day').value) : 0;
    if (bill && !(Number.isInteger(day) && day >= 1 && day <= 31)) { toast('The due day is a number from 1 to 31.'); $(p + '-day').focus(); return; }
    const changes = { name: label, amount, ...(bill && { day }) }, id = store.newId(), once = $(p + '-repeat')?.value === 'once';
    if (!act(() => item ? store.editRepeating(kind, item.id, ym, changes) : store.change(s => {
      s.money[kind].push({ id, ...changes, ...(bill && { paid: [] }), start: ym, end: once ? ym : null });
    }), item ? 'Changes saved.' : `Added ${label}.`, { undo: true })) return;
    if (item) { ui.edit = null; refresh(); } else { for (const f of ['-name', '-amount', '-day']) if ($(p + f)) $(p + f).value = ''; $(p + '-name').focus(); }
  };
  return h('form.line-form', { id: p + '-form', novalidate: true, onsubmit: save },
    field(bill ? 'Bill' : 'Source', h('input', { id: p + '-name', maxlength: 80, autocomplete: 'off', value: item?.name, placeholder: bill ? 'Rent' : 'Salary', 'data-draft': !item })),
    field('Amount', amountInput(p + '-amount', item && plain(item.amount))),
    bill && field('Due day', h('input', { id: p + '-day', type: 'number', inputmode: 'numeric', min: 1, max: 31, value: item?.day, placeholder: '1', 'data-draft': !item })),
    !item && field('Repeats', h('select', { id: p + '-repeat', 'data-draft': true }, h('option', { value: 'monthly' }, 'Monthly'), h('option', { value: 'once' }, `${name} only`))),
    h('button.tinted', { type: 'submit' }, item ? 'Save changes' : bill ? 'Add bill' : 'Add income'),
    item && button(item.start < ym ? `Remove from ${name} on` : 'Remove', () => { ui.edit = null; act(() => store.change(s => { s.money[kind] = endItem(s.money[kind], item.id, ym); }), `Removed ${item.name}.`, { undo: true }); }, 'link', { id: 'edit-remove' }),
    item && button('Cancel', () => { ui.edit = null; refresh(); }, 'link', { id: 'edit-cancel' }),
    item && item.start < ym && h('p.note.wide', null, 'Earlier months stay as they were.'));
}

function itemsBlock(kind, s, ym, today, name) {
  const bill = kind === 'bills', list = activeIn(s.money[kind], ym).toSorted((a, b) => bill ? a.day - b.day : 0);
  const rows = list.map(x => {
    if (ui.edit === x.id) return h('li.editing', null, itemForm(kind, ym, x, name));
    const edit = h('button.name', { type: 'button', id: 'open-' + x.id, 'aria-label': `Edit ${x.name}`, onclick: () => { ui.edit = x.id; refresh(); focusSoon('edit-name'); } }, x.name);
    if (!bill) return h('li.row.item', null, h('span.when', null, x.end === x.start ? 'Once' : 'Monthly'), edit, h('span.amount', null, cash(x.amount)));
    const st = billStatus(x, ym, today), paid = st.status === 'paid', n = Math.abs(st.days);
    const word = paid ? 'Paid' : st.status === 'late' ? `${n} ${n === 1 ? 'day' : 'days'} late` : st.status === 'today' ? 'Due today' : n <= 7 ? `In ${n} ${n === 1 ? 'day' : 'days'}` : 'Upcoming';
    return h('li.row.item' + (paid ? '.done' : ''), null, h('span.when', null, shortDate(st.due)), edit, h('span.amount', null, cash(x.amount)),
      h('button', { type: 'button', class: 'pill paid ' + st.status, id: 'paid-' + x.id, 'aria-pressed': String(paid), 'aria-label': `${x.name}: ${word}. ${paid ? 'Mark as unpaid' : 'Mark as paid'}`, onclick: () => {
        const last = !paid && list.every(b => b.id === x.id || b.paid.includes(ym));
        act(() => store.change(n => { const b = n.money.bills.find(b => b.id === x.id); b.paid = paid ? b.paid.filter(k => k !== ym) : [...b.paid, ym]; }), last && `Every bill for ${name} is paid. Clear water ahead.`);
      } }, h('span.tick', { 'aria-hidden': 'true' }, icons.check()), word));
  });
  return tile(bill ? 'Bills' : 'Income', null, rows.length ? h('ul.rows', null, rows) : h('p.empty', null, bill ? `No bills in ${name}. Start with rent or a subscription.` : `No income in ${name}. Start with your take-home pay.`), itemForm(kind, ym, null, name));
}

function spendList(s, ym) {
  const list = s.money.spending.filter(x => monthOf(x.date) === ym).reverse().toSorted((a, b) => b.date.localeCompare(a.date));
  if (!list.length) return h('p.empty', null, 'Nothing spent in this month yet.');
  const shown = ui.allSpend === ym ? list : list.slice(0, 10);
  return [h('ul.rows', { id: 'spend-list' }, shown.map(x => h('li.row.item', null, h('span.when', null, shortDate(x.date)), h('span.name', null, x.name), h('span.amount', null, cash(x.amount)),
    button(icons.close(), () => act(() => store.change(n => { n.money.spending = n.money.spending.filter(i => i.id !== x.id); }), `Removed ${x.name}.`, { undo: true }), 'round.faint', { id: 'del-' + x.id, 'aria-label': `Remove ${x.name}, ${cash(x.amount)}` })))),
  list.length > shown.length && button(`Show all ${list.length}`, () => { ui.allSpend = ym; refresh(); }, 'link', { id: 'spend-all' })];
}

// What this month's spending was for. Tapping a line shows its share of the month.
function whereItWent(s, ym, name) {
  const all = spendingBy(s, ym), total = all.reduce((a, x) => a + x.amount, 0);
  if (all.length < 2) return null;
  const top = all.slice(0, 5), rest = all.slice(5);
  if (rest.length) top.push({ name: `${rest.length} more`, amount: rest.reduce((a, x) => a + x.amount, 0), times: rest.reduce((a, x) => a + x.times, 0) });
  return tile(`Where ${name} went`, null, h('ul.went', null, top.map(x => h('li', { 'data-tip': `${x.name}\n${x.times} ${x.times === 1 ? 'time' : 'times'}, ${Math.round(x.amount / total * 100)}% of the month`, tabindex: 0 }, h('span.name', null, x.name), h('span.amount', null, cash(x.amount)), eased(h('span.meter', { 'aria-hidden': 'true' }), `went-${ym}-${x.name}`, { '--p': x.amount / top[0].amount })))));
}

// Slide to see how much sooner a little more each month gets you there. Nothing changes until it is chosen.
function saveMore(s, need, now, putIn) {
  const g = s.money.savings, base = g.monthly, step = Math.max(500, Math.round(base / 10 / 500) * 500), months = monthsToSave(need, base);
  if (!base || need <= 0 || months < 2 || months > 600) return null;
  const words = h('p.note', { id: 'more-words', 'aria-live': 'polite' }), use = button('Use this plan', () => { const v = base + Number($('more').value) * step; act(() => store.change(n => setPlan(n.money.savings, v, now)), `Planning ${cash(v)} a month.`, { undo: true }); }, 'tinted', { id: 'more-use' });
  const show = n => {
    const m = monthsToSave(need, base + n * step), sooner = months - m; use.disabled = !n;
    words.textContent = !n ? 'Slide to see what a little more would do.' : `${cash(n * step)} more a month gets you there in ${formatMonth(addMonths(now, m - 1 + putIn))}${sooner ? `, ${sooner} ${sooner === 1 ? 'month' : 'months'} sooner` : ''}.`;
  };
  show(0);
  return h('div.more-box', null, h('label', { for: 'more' }, 'Save a bit more'), h('input', { id: 'more', type: 'range', min: 0, max: 10, step: 1, value: '0', 'aria-describedby': 'more-words', vars: { '--p': '0' }, oninput: e => { e.target.style.setProperty('--p', String(e.target.value / 10)); show(Number(e.target.value)); } }), words, use);
}

function savingsBlock(s, ym, today) {
  const g = s.money.savings, saved = savedTotal(s);
  if (ui.edit === 'savings') return tile('Savings', null, h('form.line-form', { id: 'savings-form', novalidate: true, onsubmit: e => {
    e.preventDefault();
    const target = readAmount('save-target', true); if (target === null) return;
    const monthly = readAmount('save-monthly', true); if (monthly === null) return;
    const name = cleanText($('save-name').value).slice(0, 80);
    if (act(() => store.change(n => { Object.assign(n.money.savings, { name, target }); setPlan(n.money.savings, monthly, monthOf(today)); }), 'Savings goal saved.')) { ui.edit = null; refresh(); }
  } }, field('Saving for', h('input', { id: 'save-name', maxlength: 80, value: g.name, placeholder: 'Emergency fund', autocomplete: 'off' })), field('Target', amountInput('save-target', plain(g.target))), field('Plan each month', amountInput('save-monthly', plain(g.monthly))),
    h('button.tinted', { type: 'submit' }, 'Save goal'), button('Cancel', () => { ui.edit = null; refresh(); }, 'link', { id: 'save-cancel' })));
  const open = button(g.target || g.monthly ? 'Edit goal' : 'Set a goal', () => { ui.edit = 'savings'; refresh(); focusSoon('save-name'); }, 'link', { id: 'save-open' });
  if (!g.target && !g.monthly && !g.entries.length) return tile('Savings', { side: open }, h('p.empty', null, 'No goal yet. What you plan to save is held back from safe to spend.'));
  const inMonth = g.entries.filter(e => monthOf(e.date) === ym).reduce((a, e) => a + e.amount, 0);
  const need = g.target - saved, months = g.monthly && need > 0 ? Math.ceil(need / g.monthly) : 0, share = g.target ? Math.min(1, saved / g.target) : 0;
  const now = monthOf(today), putIn = g.entries.some(e => monthOf(e.date) === now) ? 1 : 0; // this month already done
  return tile('Savings', { side: open },
    h('p.save-line', null, h('strong', null, g.name || 'Savings'), h('span', null, g.target ? `${cash(saved)} of ${cash(g.target)}` : cash(saved))),
    g.target > 0 && h('span.meter.wide', { role: 'img', 'aria-label': `${Math.floor(share * 100)} percent saved`, vars: { '--p': String(share) } }),
    h('p.note', null, g.target && need <= 0 ? 'Goal reached.' : months > 600 ? `Planning ${cash(g.monthly)} a month.` : months ? `At ${cash(g.monthly)} a month you get there in ${formatMonth(addMonths(now, months - 1 + putIn))}.` : `Planning ${cash(g.monthly)} a month.`,
      inMonth > g.monthly && ` You put in ${cash(inMonth)} this month, more than planned. Raise the plan so safe to spend counts it.`),
    saveMore(s, need, now, putIn),
    h('form.line-form', { id: 'deposit-form', novalidate: true, onsubmit: e => {
      e.preventDefault();
      const amount = readAmount('deposit-amount'); if (amount === null) return;
      if (act(() => store.change(n => { n.money.savings.entries.push({ id: store.newId(), amount, date: today }); }), need > 0 && amount >= need ? 'Savings goal reached. Well sailed.' : `Put ${cash(amount)} into savings.`, { undo: true })) $('deposit-amount').value = '';
    } }, field('Put into savings', amountInput('deposit-amount')), h('button.tinted', { type: 'submit' }, 'Add to savings')),
    g.entries.length > 0 && h('ul.rows', null, g.entries.toReversed().slice(0, 6).map(x => h('li.row.item', null, h('span.when', null, shortDate(x.date)), h('span.name', null, 'Into savings'), h('span.amount', null, cash(x.amount)),
      button(icons.close(), () => act(() => store.change(n => { n.money.savings.entries = n.money.savings.entries.filter(i => i.id !== x.id); }), 'Removed from savings.', { undo: true }), 'round.faint', { id: 'del-' + x.id, 'aria-label': `Remove ${cash(x.amount)} from savings` })))));
}
