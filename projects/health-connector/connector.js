// A made-up example of the rule the connector follows. Nothing is stored or sent.
{
  const $ = id => document.getElementById(id), KINDS = ['steps', 'sleep', 'weight'];
  const LABEL = { steps: 'Steps', sleep: 'Sleep', weight: 'Weight' };
  const WEEK = [['Wed', 7420], ['Thu', 9105], ['Fri', 6380], ['Sat', 11240], ['Sun', 8015], ['Mon', 8790]];
  // The same phone, later and later in one made-up day.
  const PHONE = [{ steps: 8214, sleep: 7.2, weight: 172.4 }, { steps: 9640, sleep: 7.2, weight: 172.4 }, { steps: 10385, sleep: 7.2, weight: 172.4 }];
  const show = n => n.toLocaleString('en-US'), list = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`, names = l => list(l.map(k => LABEL[k].toLowerCase()));
  const start = () => ({ weight: { value: 171, by: 'hand' } });
  let day = start(), times = 0, phone = {};

  function take(day, sent) {
    for (const [name, value] of Object.entries(sent)) {
      const now = day[name];
      if (!now || now.by === 'phone') day[name] = { value, by: 'phone' };
    }
    return day;
  }

  const bars = [...WEEK, ['Today', 0]].map(([name]) => {
    const s = document.createElement('span'); s.textContent = name; $('names').append(s);
    return $('bars').appendChild(document.createElement('i'));
  });
  function draw() {
    for (const k of KINDS) {
      const it = day[k], box = $('v-' + k);
      box.value = it ? it.value : '';
      box.parentElement.classList.toggle('filled', it?.by === 'phone');
      $('n-' + k).textContent = !it ? 'Nothing yet' : it.by === 'phone' ? 'Sent by the phone' : phone[k] && phone[k] !== it.value ? `Typed by hand. Phone said ${show(phone[k])}` : 'Typed by hand';
    }
    const steps = day.steps?.value, all = [...WEEK.map(([, n]) => n), steps], top = Math.max(12000, steps || 0);
    bars.forEach((bar, i) => { bar.classList.toggle('none', all[i] === undefined); bar.style.setProperty('--h', (all[i] || 0) / top); });
    $('today-steps').textContent = steps === undefined ? 'Empty' : show(steps); $('today-steps').classList.toggle('no', steps === undefined);
    $('today-note').textContent = steps === undefined ? 'nothing sent for today yet' : 'steps today';
    $('bars').setAttribute('aria-label', 'Steps for seven made-up days. ' + [...WEEK, ['Today', steps]].map(([n, v]) => `${n}: ${v === undefined ? 'nothing yet' : show(v)}`).join(', ') + '.');
  }
  $('send').addEventListener('click', () => {
    const before = { ...day };
    phone = PHONE[Math.min(times++, PHONE.length - 1)]; take(day, phone); draw();
    const filled = KINDS.filter(k => !before[k]), grown = KINDS.filter(k => before[k]?.by === 'phone' && before[k].value !== day[k].value), kept = KINDS.filter(k => before[k]?.by === 'hand');
    $('said').textContent = [filled.length && `Filled: ${names(filled)}.`, grown.length && `Updated: ${names(grown)}.`, !filled.length && !grown.length && 'Nothing new to write.', kept.length && `Left alone: ${names(kept)}, typed by hand.`].filter(Boolean).join(' ');
    $('send').textContent = 'Send again, later in the day';
  });
  $('again').addEventListener('click', () => {
    day = start(); times = 0; phone = {}; draw();
    $('send').textContent = 'Send today’s numbers'; $('said').textContent = 'Back to the start. Nothing leaves this page.';
  });
  for (const k of KINDS) $('v-' + k).addEventListener('change', e => {
    const box = e.target, value = box.valueAsNumber, empty = box.value === '' && !box.validity.badInput, n = k === 'steps' ? Math.round(value) : Math.round(value * 10) / 10;
    if (empty) { delete day[k]; $('said').textContent = `${LABEL[k]} is empty again, so the phone may fill it.`; }
    else if (!(value >= +box.min && value <= +box.max)) $('said').textContent = `${LABEL[k]} is a number from ${box.min} to ${show(+box.max)}.`;
    else if (day[k]?.value !== n) { day[k] = { value: n, by: 'hand' }; $('said').textContent = `${LABEL[k]} is typed by hand now. The phone will not change it.`; }
    draw();
  });
  draw();
}
