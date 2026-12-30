import { AREAS, formatMonth, monthOf, todayKey, wheelStats } from './core.js';
import * as store from './store.js';
import { cleanText } from './schema.js';
import { h, ui, button, field, tile, feature, statement, act, refresh, $ } from './ui.js';
import { addStep } from './today.js';

const NAME = Object.fromEntries(AREAS);
const STEP = { home: 'Clear one surface', body: 'Walk for ten minutes', mind: 'Read five pages', money: 'Check last week’s spending', work: 'Finish one overdue thing', love: 'Plan an evening together', family: 'Call someone', fun: 'Book something to look forward to' };
const at = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [(Math.cos(a) * r).toFixed(2), (Math.sin(a) * r).toFixed(2)]; };
const R = v => 14 + v * 8.6; // rating 1..10 -> radius

function petal(i, v, gap = 2.2) {
  const r = R(v), a = i * 45 - 22.5 + gap, b = i * 45 + 22.5 - gap, [x1, y1] = at(a, 12), [x2, y2] = at(a, r), [x3, y3] = at(b, r), [x4, y4] = at(b, 12);
  return `M${x1} ${y1}L${x2} ${y2}A${r} ${r} 0 0 1 ${x3} ${y3}L${x4} ${y4}A12 12 0 0 0 ${x1} ${y1}Z`;
}
function wheelSvg(ratings, { previous, small, onRate } = {}) {
  const { lowest, average } = wheelStats(ratings);
  const label = ([k, n], i) => {
    const [x, y] = at(i * 45, i % 2 ? 113 : 110), side = i === 0 || i === 4 ? 'middle' : i < 4 ? 'start' : 'end';
    return h('text', { x, y: +y + (i === 0 ? 0 : i === 4 ? 8 : 4), 'text-anchor': side, class: 'wl' + (lowest.includes(k) ? ' low' : '') }, n);
  };
  const svg = h('svg.wheel' + (small ? '.small' : ''), { viewBox: small ? '-102 -102 204 204' : '-142 -124 284 248', role: 'img', 'aria-label': AREAS.map(([k, n]) => `${n} ${ratings?.[k] ?? 'not rated'}`).join(', ') },
    !small && [2, 4, 6, 8, 10].map(v => h('circle.ring', { r: R(v) })),
    !small && AREAS.map(([k], i) => h('path.spot', { d: petal(i, 10), 'data-area': k })),
    AREAS.map(([k], i) => ratings?.[k] ? h('path', { d: petal(i, ratings[k]), class: 'petal' + (lowest.includes(k) ? ' low' : '') }) : null),
    !small && previous && AREAS.map(([k], i) => previous[k] ? h('path.ghost', { d: edge(i, previous[k]) }) : null),
    !small && AREAS.map(label));
  if (!small && average !== null) svg.append(h('circle.hub', { r: 11.5 }), h('text.avg', { y: 3.5, 'text-anchor': 'middle' }, average.toFixed(1)));
  // Pointer shortcut; the sliders beside the wheel do the same job by keyboard.
  if (onRate) svg.addEventListener('click', e => {
    const m = svg.getScreenCTM(), x = (e.clientX - m.e) / m.a, y = (e.clientY - m.f) / m.d, r = Math.hypot(x, y);
    if (r > 104) return;
    const i = Math.round(((Math.atan2(y, x) * 180 / Math.PI + 450) % 360) / 45) % 8;
    onRate(AREAS[i][0], Math.min(10, Math.max(1, Math.ceil((r - 14) / 8.6))));
  });
  return svg;
}

// Only the outer edge of last time's petal, so the two months stay easy to tell apart.
function edge(i, v) {
  const r = R(v), [x1, y1] = at(i * 45 - 20.3, r), [x2, y2] = at(i * 45 + 20.3, r);
  return `M${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}`;
}

export function wheelView() {
  const s = store.get(), now = monthOf(todayKey()), ym = ui.wheelMonth ?? now;
  const ratings = s.wheel[ym] ?? {}, stats = wheelStats(ratings), months = Object.keys(s.wheel).sort();
  const prevKey = months.filter(m => m < ym).at(-1), prev = s.wheel[prevKey];
  const rate = (k, v) => act(() => store.change(n => { const r = { ...n.wheel[ym] }; if (v) r[k] = v; else delete r[k]; if (Object.keys(r).length) n.wheel[ym] = r; else delete n.wheel[ym]; }));
  const low = stats.lowest.map(k => NAME[k]), first = stats.lowest[0];
  const names = low.map((n, i) => i ? n.toLowerCase() : n).join(low.length > 2 ? ', ' : ' and ').replace(/, (\w+)$/, ' and $1');
  const title = !stats.count ? 'How is life, really?' : !first ? stats.count < 2 ? 'A good start.' : 'Everything is level.' : low.length > 3 ? `${low.length} areas need care.` : `${names} ${low.length > 1 ? 'need' : 'needs'} the most care.`;
  const lede = !stats.count ? 'Rate eight areas from 1 to 10. Each month keeps its own wheel, so you can see what moved.' : `${formatMonth(ym)}. ${stats.count === 8 ? `Average ${stats.average.toFixed(1)} of 10.` : `${stats.count} of 8 areas rated.`}`;
  const slider = ([k, n]) => {
    const v = ratings[k] ?? 0, out = h('output', { for: 'rate-' + k }, v ? String(v) : 'Not rated');
    return h('div.slider', null, h('label', { for: 'rate-' + k }, n, stats.lowest.includes(k) && h('span.pill', null, 'Lowest')), out,
      h('input', { id: 'rate-' + k, type: 'range', min: 0, max: 10, step: 1, value: String(v), 'aria-valuetext': v ? `${v} of 10` : 'Not rated', vars: { '--p': String(v / 10) },
        oninput: e => { out.textContent = e.target.value === '0' ? 'Not rated' : e.target.value; e.target.style.setProperty('--p', String(e.target.value / 10)); }, onchange: e => rate(k, Number(e.target.value)) }));
  };
  const meaning = [['1 to 3', 'It weighs on you most days.'], ['4 to 6', 'It works, with things to change.'], ['7 to 10', 'You would be glad if it stayed.']];
  return [
    statement(title, lede, ym !== now && button('Back to this month', () => { ui.wheelMonth = null; refresh(); }, 'link', { id: 'wheel-now' })),
    feature('Life wheel', h('div.wheel-grid', null,
      h('div.wheel-box', null, wheelSvg(ratings, { previous: prev, onRate: rate }), prev && h('p.note', null, h('i.key.ghost-key'), `Dashed line: ${formatMonth(prevKey)}`)),
      h('div.sliders', null, AREAS.map(slider),
        prev && !stats.count && button(`Start from ${formatMonth(prevKey, { month: 'long' })}`, () => act(() => store.change(n => { n.wheel[ym] = { ...n.wheel[prevKey] }; }), 'Copied. Now move what changed.'), 'outline', { id: 'wheel-copy' })))),
    h('div.columns', null,
      h('div.column', null, first
        ? tile(`One small step for ${NAME[first].toLowerCase()}`, null, h('p.note', null, 'Small enough to do today.'),
          h('form.line-form', { id: 'step-form', novalidate: true, onsubmit: e => { e.preventDefault(); const t = cleanText($('step-text').value).slice(0, 80) || STEP[first]; if (addStep(first, t)) $('step-text').value = ''; } },
            field('Step', h('input', { id: 'step-text', maxlength: 80, autocomplete: 'off', placeholder: STEP[first], 'data-draft': true })), h('button.tinted', { type: 'submit' }, 'Add to today')))
        : tile('What the numbers mean', null, h('ul.rows', null, meaning.map(([a, b]) => h('li.row', null, h('span.when', null, a), h('span.name', null, b)))))),
      h('div.column', null, tile('Every month', null, months.length ? h('ul.shots', null, months.toReversed().map(m => {
        const avg = wheelStats(s.wheel[m]).average.toFixed(1);
        return h('li', null, h('button.shot', { type: 'button', id: 'shot-' + m, 'aria-pressed': String(m === ym), 'aria-label': `Open ${formatMonth(m)}, average ${avg}`, onclick: () => { ui.wheelMonth = m === now ? null : m; refresh(); scrollTo({ top: 0 }); } },
          wheelSvg(s.wheel[m], { small: true }), h('strong', null, formatMonth(m, { month: 'short', year: 'numeric' })), h('span', null, `Average ${avg}`)));
      })) : h('p.empty', null, 'Your first wheel appears here once you rate an area.')))),
  ];
}
