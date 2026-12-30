// Two windows facing each other. Dark: no answer. Light through the slats: answered. Open: both answered.
const NS = 'http://www.w3.org/2000/svg';
function el(name, attrs, ...children) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}
function shutter(side, x) {
  const slats = [];
  for (let y = 126; y <= 226; y += 14) slats.push(el('line', { class: 'slat', x1: x + 11, x2: x + 34, y1: y, y2: y }));
  return el('g', { class: `shutter ${side}` }, el('rect', { x, y: 110, width: 45, height: 132, rx: 3 }), ...slats);
}
function windowAt(x, side) {
  const cx = x + 45, dir = side === 'right' ? 1 : -1;
  const person = el('g', {}, el('circle', { class: 'person', cx, cy: 178, r: 15 }), el('path', { class: 'person', d: `M${cx - 25} 241 v-20 a25 23 0 0 1 50 0 v20 z` }),
    el('path', { class: `arm ${side}`, d: `M${cx + dir * 19} 216 L${cx + dir * 32} 180` }));
  return el('g', { class: 'window' }, el('rect', { class: 'frame', x, y: 110, width: 90, height: 132, rx: 3 }), person,
    shutter('left', x), shutter('right', x + 45), el('line', { class: 'sill', x1: x - 8, x2: x + 98, y1: 249, y2: 249 }));
}
function note(kind, x) {
  return el('g', { class: `note-sheet ${kind}` }, el('rect', { class: 'note-paper', x: x - 19, y: 80, width: 38, height: 46, rx: 4 }),
    el('path', { class: 'note-fold', d: `M${x - 10} 96h20M${x - 10} 105h20M${x - 10} 114h11` }), el('line', { class: 'peg', x1: x, x2: x, y1: 68, y2: 84 }));
}

export function makeScene() {
  const you = windowAt(60, 'right'), them = windowAt(410, 'left');
  const yours = note('from-you', 230), theirs = note('from-them', 330);
  const svg = el('svg', { class: 'scene', viewBox: '0 48 560 212', role: 'img' },
    el('path', { class: 'line', d: 'M105 62 Q280 88 455 62' }), you, them, yours, theirs);
  return {
    svg,
    show({ you: youIn, them: themIn, open, greet = false, label }) {
      you.classList.toggle('lit', youIn); them.classList.toggle('lit', themIn);
      yours.classList.toggle('out', youIn); theirs.classList.toggle('out', themIn);
      svg.classList.toggle('open', open); svg.classList.toggle('greeting', greet);
      svg.setAttribute('aria-label', label);
    },
  };
}
