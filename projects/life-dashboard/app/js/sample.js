// Invented data for a person who does not exist. The same every time.
import { addDays, dueHabits, emptyState } from './core.js';

export function sample() {
  let seed = 41;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = list => list[Math.floor(rnd() * list.length)];
  const id = (kind, n) => `demo${kind}${String(n).padStart(5, '0')}`;
  const s = emptyState(), today = '2027-05-18', every = [0, 1, 2, 3, 4, 5, 6];
  s.ready = true; s.name = 'Sam';
  s.habits = [['Walk after lunch', every], ['Read ten pages', every], ['Strength training', [1, 3, 5]], ['Phone away by ten', every]].map(([name, days], i) => ({ id: id('habit', i), name, days, start: '2027-01-01', end: null }));
  s.goals = [['Run a 10K', 'body', true, ['Run 5K without stopping', 'Sign up for a race', 'Run 8K'], 3], ['Save three months of rent', 'money', false, [], 0, [2, 3]], ['Learn to bake bread', 'fun', false, ['Buy a scale', 'Bake one plain loaf', 'Keep a starter alive for a month', 'Bake for friends'], 2], ['Read twelve books', 'mind', false, [], 0, [5, 12]], ['Call home every Sunday', 'family', false, [], 0, [17, 52]], ['Run the workshop twice', 'work', false, ['Write the outline', 'Test it on two friends', 'First workshop', 'Second workshop'], 1]]
    .map(([text, area, done, steps, ticked, count], i) => ({ id: id('goal', i), text, area, done, year: 2027, steps: steps.map((t, n) => ({ id: id('step', i * 10 + n), text: t, done: n < ticked })), count: count ? { now: count[0], target: count[1] } : null }));
  s.later = ['Ask about the Saturday market', 'New laces for the running shoes', 'A birthday idea for Mira'].map((text, i) => ({ id: id('later', i), text }));
  const lines = ['Long walk by the water.', 'Good talk over dinner.', 'Slow morning, clear head.', 'The loaf finally rose.'];
  const jobs = ['Finish the slides', 'Call the plumber', 'Plan Saturday', 'Sort the garage shelf', 'Book train tickets', 'Reply to the landlord', 'Prepare the workshop', 'Return library books'];
  for (let key = '2027-01-01', i = 0; key <= today; key = addDays(key, 1), i++) {
    const g = Math.min(0.97, 0.4 + i / 240 + rnd() * 0.5 - 0.22), recent = key > '2027-05-10';
    if (rnd() > 0.06 || recent) {
      const due = dueHabits(s, key), at = Math.floor(rnd() * jobs.length);
      s.days[key] = { tasks: [0, 1, 2].map(n => ({ id: id('task', i * 3 + n), text: jobs[(at + n) % jobs.length], done: rnd() < g + 0.05 })), due, done: due.filter(() => rnd() < g + 0.1 || recent), water: Math.round(9 * g), sleep: 6 + Math.round(4 * g) / 2, move: Math.round(4 * g) * 10, mood: Math.min(5, Math.max(1, Math.round(g * 5))), energy: Math.min(5, Math.max(1, Math.round(g * 4.5))), line: i % 6 === 2 ? lines[i % 4] : '', body: { steps: 4200 + Math.floor(g * 6400), ...(i % 5 === 0 && { weight: Math.round((178 - i / 16) * 10) / 10 }) }, brought: false, goal: { ...s.daily } };
    }
    if (rnd() < 0.65) s.money.spending.push({ id: id('spend', i), name: pick(['Groceries', 'Lunch', 'Bus fare', 'Paperback', 'Dinner out', 'Pharmacy', 'Coffee beans']), amount: 500 + Math.floor(rnd() * 7000), date: key });
  }
  Object.assign(s.days[today], { tasks: [{ id: 'demotoday0', text: 'Finish the slides', done: true }, { id: 'demotoday1', text: 'Call the plumber', done: true }, { id: 'demotoday2', text: 'Plan Saturday', done: false }], done: s.days[today].due.slice(0, 2), water: 5, sleep: 7.5, move: 20, mood: 4, energy: 0, line: '' });
  s.money.income = [{ id: id('income', 0), name: 'Salary', amount: 380000, start: '2027-01', end: null }];
  s.money.bills = [['Rent', 125000, 1, true], ['Electricity', 7200, 12, true], ['Phone', 3500, 16, true], ['Internet', 5500, 21, false], ['Gym', 2900, 28, false]].map(([name, amount, day, paid], i) => ({ id: id('bill', i), name, amount, day, start: '2027-01', end: null, paid: ['2027-01', '2027-02', '2027-03', '2027-04', ...(paid ? ['2027-05'] : [])] }));
  s.money.savings = { name: 'Three months of rent', target: 375000, monthly: 35000, was: {}, entries: [1, 2, 3, 4, 5].map(m => ({ id: id('save', m), amount: 35000, date: `2027-0${m}-03` })) };
  const wheel = { home: [5, 5, 6, 7, 7], body: [4, 5, 5, 6, 7], mind: [5, 6, 6, 6, 6], money: [4, 4, 5, 6, 6], work: [7, 7, 6, 7, 8], love: [6, 7, 7, 7, 8], family: [6, 6, 7, 6, 7], fun: [5, 4, 4, 5, 4] };
  for (let m = 0; m < 5; m++) s.wheel[`2027-0${m + 1}`] = Object.fromEntries(Object.entries(wheel).map(([k, v]) => [k, v[m]]));
  return s;
}
