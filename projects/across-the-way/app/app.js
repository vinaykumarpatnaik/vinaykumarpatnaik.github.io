import { HOME, LOOK_EVERY, api } from './api.js';
import { makeScene } from './scene.js';
import * as store from './store.js';
import { explain } from './words.js';

const $ = id => document.getElementById(id);
const MAX = 600;
const entryScene = makeScene(), roomScene = makeScene();
$('entry-scene').append(entryScene.svg); $('room-scene').append(roomScene.svg);

let entry = { kind: 'new' };   // what the front page form does: new, join or key
let current = null;            // the room on screen
let timer = 0;

const say = text => { $('announce').textContent = ''; setTimeout(() => { $('announce').textContent = text; }, 50); };
const chars = text => [...text].length;
const setHash = () => history.replaceState(null, '', location.pathname);   // the demo has one sample room, so its address stays plain

/* ---------- Which view ---------- */

function showView(id) {
  for (const v of ['entry', 'room', 'gone']) $(v).hidden = v !== id;
  $('settings-open').hidden = id !== 'room';
}

// Secrets arrive only in the part after #, which browsers never send to a server.
function route() {
  clearTimeout(timer); current = null;
  for (const d of ['settings', 'confirm']) if ($(d).open) $(d).close();
  const [kind, id, secret] = (HOME || location.hash.slice(1)).split('.');
  const mine = store.rooms();
  if ((kind === 'join' || kind === 'device') && store.isRoom(id) && store.isSecret(secret)) {
    // Take the secret out of the address and this history entry before doing anything else.
    if (mine[id]) { setHash('room.' + id); return openRoom(id); }
    store.opened({ kind, id, secret }); setHash(kind);
    return showEntry({ kind, id, secret });
  }
  const held = store.opened();   // taken by link.js, or a reload of an invitation
  if (kind && held?.kind === kind && !id && store.isRoom(held.id) && store.isSecret(held.secret)) {
    if (!mine[held.id]) return showEntry(held);
    store.opened(null); setHash('room.' + held.id); return openRoom(held.id);
  }
  if (kind === 'room' && mine[id]) return openRoom(id);
  if (kind === 'room' && store.isRoom(id)) return showGone('closed', false);
  if (kind === 'join' || kind === 'device' || kind === 'key') return showEntry({ kind: 'broken' });
  store.opened(null);
  showEntry({ kind: 'new' });
}

const GONE = {
  closed: ['This room is closed to you.', 'It was deleted, or it went 90 days without a visit, or this browser no longer has the right key, or you are signed in as someone else.'],
  sign_in: ['Please sign in again.', 'Your sign-in has ended, so the room has been put away.'],
};
function showGone(why, canForget) {
  [$('gone-title').textContent, $('gone-words').textContent] = GONE[why];
  $('gone-forget').hidden = !canForget || why !== 'closed'; $('gone-reload').hidden = why !== 'sign_in';
  document.title = 'Across the Way'; showView('gone'); $('gone-title').focus();
}
$('gone-reload').addEventListener('click', () => location.reload());

const ENTRY = {
  new: ['One question a day, for two.', 'Answer in private. You see each other’s words only when you have both written something.', 'Make a room', 'You get a link to send to one person. Were you sent one yourself? Open that link again instead.'],
  join: ['Someone wants to hear from you.', 'You have been invited to a room for two. One question a day, and neither of you sees the other’s answer until both are in.', 'Join the room', 'This link works once, for one person.'],
  device: ['Add this device.', 'This opens your own place in a room on this device.', 'Add this device', 'This link works once, for ten minutes.'],
  broken: ['That link is incomplete.', 'Part of the address is missing. Copy the whole link again and paste it into the address bar.', '', ''],
};
function showEntry(next) {
  entry = next;
  const [title, lede, button, note] = ENTRY[entry.kind];
  $('entry-title').textContent = title; $('entry-lede').textContent = lede;
  $('entry-submit').textContent = button; $('entry-note').textContent = note;
  $('entry-form').hidden = entry.kind === 'broken'; $('name-field').hidden = entry.kind === 'device';
  $('entry-warning').hidden = entry.kind !== 'device';
  $('entry-warning').textContent = 'Only continue if you copied this link from your own device. If someone sent it to you, they can read what you write. Ask them for an invite link instead.';
  $('entry-error').textContent = store.works() ? '' : 'This browser is blocking storage, so it could not keep the key to your room. Allow site data for this page first.';
  const mine = Object.entries(store.rooms());
  $('my-rooms').hidden = entry.kind !== 'new' || mine.length === 0;
  $('room-list').replaceChildren(...mine.map(([id, r]) => {
    const link = Object.assign(document.createElement('a'), { className: 'row', href: '#room.' + id });
    const when = document.createElement('span'), name = document.createElement('span');
    when.className = 'row-when'; when.textContent = 'With';
    name.className = 'row-title'; name.dir = 'auto'; name.textContent = r.partner || 'Nobody yet';
    link.append(when, name);
    const li = document.createElement('li'); li.append(link); return li;
  }));
  if (entry.kind === 'join') entryScene.show({ you: false, them: true, open: false, label: 'Two windows. Yours is dark. Across the way, one is lit behind closed shutters.' });
  else entryScene.show({ you: true, them: true, open: true, label: 'Two open, lit windows facing each other, with two notes on a line strung between them.' });
  showView('entry'); document.title = 'Across the Way';
}

$('entry-form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = $('name').value.trim(), button = $('entry-submit');
  $('entry-error').textContent = ''; $('name').removeAttribute('aria-invalid');
  if (entry.kind !== 'device' && (!name || chars(name) > 24)) {
    $('entry-error').textContent = name ? 'Use 24 characters or fewer for your name.' : 'Enter the name the other person knows you by.';
    $('name').setAttribute('aria-invalid', 'true'); $('name').focus(); return;
  }
  if (!store.works()) { showEntry(entry); return; }
  button.disabled = true;
  try {
    let { id } = entry;
    if (entry.kind === 'join' || entry.kind === 'device') {
      const key = store.pendingKey(id);
      if (entry.kind === 'join') await api('POST', `/${id}/join`, { body: { name, invite: entry.secret, key } });
      else await api('POST', `/${id}/device`, { body: { code: entry.secret, key } });
      store.save(id, { token: key, ...(entry.kind === 'join' && { seen: [] }) });
      store.clearPending(id); store.opened(null);
    } else {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const made = await api('POST', '', { body: { name, timeZone } });
      id = made.room; store.save(id, { token: made.token, invite: made.invite, seen: [] });
    }
    $('name').value = '';
    setHash('room.' + id); route(); scrollTo(0, 0);
  } catch (e) { $('entry-error').textContent = explain(e); }
  finally { button.disabled = false; }
});

/* ---------- The room ---------- */

function openRoom(id) {
  current = { id, token: store.rooms()[id].token, data: null, older: [], more: false, day: null, pinned: null, editing: false, asked: 0, shown: 0, sending: false };
  blankRoom();
  showView('room'); $('room').setAttribute('aria-busy', 'true');
  $('question').textContent = 'Fetching today’s question.';
  refresh();
}

/** Leaves no names, questions or answers anywhere in the page, shown or hidden. */
function blankRoom() {
  for (const part of ['composer', 'waiting', 'ready', 'opened', 'invite', 'device-alert', 'connection', 'history-more', 'back-today', 'invite-fallback', 'set-fallback', 'history-empty', 'tally']) $(part).hidden = true;
  for (const part of ['question', 'day-label', 'next-note', 'tally-number', 'tally-words', 'you-name', 'them-name', 'you-status', 'them-status', 'answer-hint', 'answer-count', 'answer-error', 'mine-locked', 'waiting-note', 'ready-note',
    'mine-title', 'mine-open', 'theirs-title', 'theirs-open', 'connection', 'announce', 'set-people', 'set-zone', 'device-note', 'set-message', 'invite-error', 'confirm-title', 'confirm-text']) $(part).textContent = '';
  for (const list of ['history-list', 'device-list']) $(list).replaceChildren();
  for (const box of ['answer', 'invite-link', 'set-link']) $(box).value = '';
  delete $('answer').dataset.for;
  roomScene.show({ you: false, them: false, open: false, label: 'Two dark windows.' });
}

/** The room no longer opens for whoever is here now: a new sign-in, an ended one, a cancelled key or a deleted room. */
function putAway(why) {
  const { id } = current;
  clearTimeout(timer); current = null;
  for (const d of ['settings', 'confirm']) if ($(d).open) $(d).close();
  blankRoom();
  if (why === 'closed') { store.dropDrafts(id); store.save(id, { partner: null }); }
  showGone(why, true);
}

async function roomCall(method, path = '', body) {
  const room = current;
  try { return await api(method, `/${room.id}${path}`, { token: room.token, body }); }
  catch (e) {
    if (room === current && (e.status === 404 || e.code === 'sign_in')) putAway(e.status === 404 ? 'closed' : 'sign_in');
    throw e;
  }
}

async function refresh() {
  const room = current; if (!room) return;
  clearTimeout(timer);
  const turn = ++room.asked;
  let wait = 60000;
  try {
    const data = await roomCall('GET');
    if (room !== current) return;
    if (turn > room.shown) accept(data, turn);
    wait = room.data.today.open ? 60000 : LOOK_EVERY;
    $('connection').hidden = true;
  } catch (e) {
    if (room !== current) return;
    $('connection').textContent = explain(e); $('connection').hidden = false;
    if (!room.data) $('question').textContent = 'Today’s question is not here yet.';
    if (e.code !== 'slow_down') wait = 20000;
  }
  schedule(wait);
}
function schedule(wait) {
  clearTimeout(timer);
  if (document.hidden || !current) return;
  const toNext = current.data ? current.data.nextAt - Date.now() + 1500 : wait;
  timer = setTimeout(refresh, Math.max(1000, Math.min(wait, toNext > 0 ? toNext : wait)));
}
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else refresh(); });
addEventListener('focus', () => { if (current?.data) refresh(); });   // the sign-in may have changed in another tab

function accept(data, turn) {
  const room = current, before = room.data;
  room.shown = turn;
  const saved = store.rooms()[room.id];
  // On a new device, days already in the history count as opened.
  if (!saved.seen) store.save(room.id, { seen: data.history.days.filter(d => d.open).map(d => d.day) });
  if (data.partner && saved.partner !== data.partner.name) store.save(room.id, { partner: data.partner.name, invite: null });
  if (before && before.today.day !== data.today.day) {
    room.older = [];
    // Midnight passed while someone was writing: let them finish.
    if (!room.day && !$('composer').hidden && $('answer').value.trim()) { room.day = before.today.day; room.pinned = before.today; say('A new question is out. You can still finish this one.'); }
  }
  if (before && data.partner && !before.partner) say(`${data.partner.name} has joined.`);
  else if (before && data.today.day === before.today.day && data.today.partnerAnswered && !before.today.partnerAnswered) say(`${data.partner.name} has answered.`);
  room.data = data;
  if (!room.older.length) room.more = data.history.more;
  render();
}

const allDays = () => [...current.data.history.days, ...current.older];
function shownDay() {
  const { data, day, pinned } = current;
  if (!day || day === data.today.day) return data.today;
  return allDays().find(d => d.day === day) || pinned || data.today;
}
const date = (day, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(day + 'T12:00:00Z'));
const seenDays = () => store.rooms()[current.id]?.seen || [];

function status(node, answered, words) {
  node.textContent = words; node.className = answered ? 'pill' : 'plain';
}

function render(greet = false) {
  const { data } = current, d = shownDay(), today = d.day === data.today.day;
  const them = data.partner?.name, opened = d.open && seenDays().includes(d.day);
  $('room').removeAttribute('aria-busy');
  document.title = them ? `You and ${them} | Across the Way` : 'Your room | Across the Way';
  $('day-label').textContent = (today ? 'Today, ' : '') + date(d.day, { weekday: 'long', month: 'long', day: 'numeric' });
  $('back-today').hidden = today;
  $('question').textContent = d.question;

  $('you-name').textContent = 'You'; $('them-name').textContent = them || 'Your person';
  const youIn = d.mine !== null;
  status($('you-status'), youIn, youIn ? 'Answered' : 'Not answered');
  status($('them-status'), d.partnerAnswered, !them ? 'Not here yet' : d.partnerAnswered ? 'Answered' : 'Not answered');
  const lit = (name, on) => `${name} window is ${opened ? 'open' : on ? 'lit behind closed shutters' : 'dark'}.`;
  roomScene.show({ you: youIn, them: d.partnerAnswered, open: opened, greet, label: `Two windows. ${lit('Your', youIn)} ${lit('The other', d.partnerAnswered)}` });
  document.querySelector('.stage').classList.toggle('is-open', opened);

  const writing = d.canAnswer && (!youIn || current.editing);
  $('composer').hidden = !writing; $('ready').hidden = !(d.open && !opened); $('opened').hidden = !opened;
  $('waiting').hidden = writing || d.open;
  if (writing) composer(d, them, youIn);
  if (!writing && !d.open) {
    $('mine-locked').textContent = youIn ? d.mine : 'Nothing, this time.';
    $('waiting-note').textContent = !d.canAnswer ? 'This question closed after seven days with one answer.'
      : lockWords(data, 'this');
    $('answer-edit').hidden = !d.canAnswer;
  }
  if (d.open && !opened) $('ready-note').textContent = current.clash || `You and ${them} have both answered.`;
  if (opened) {
    $('mine-title').textContent = 'You wrote'; $('mine-open').textContent = d.mine;
    $('theirs-title').textContent = `${them} wrote`; $('theirs-open').textContent = d.theirs;
  }

  const at = new Date(data.nextAt), sameZone = data.timeZone === Intl.DateTimeFormat().resolvedOptions().timeZone;
  const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(at);
  const place = data.timeZone.split('/').pop().replaceAll('_', ' ');
  $('next-note').textContent = sameZone ? 'The next question comes at midnight.' : `The next question comes at ${clock} your time, which is midnight in ${place}.`;
  $('set-zone').textContent = sameZone ? `At midnight, ${place} time` : `At midnight in ${place}, ${clock} for you`;
  $('set-people').textContent = them ? `${data.you.name} (you) and ${them}` : `${data.you.name} (you). Nobody has joined yet.`;

  $('invite').hidden = Boolean(them);
  showDevices(data);
  // One filled button at a time: inviting comes first while you are alone.
  $('answer-save').classList.toggle('filled', Boolean(them)); $('answer-save').classList.toggle('outlined', !them);

  $('tally').hidden = data.openedCount === 0;
  $('tally-number').textContent = data.openedCount;
  $('tally-words').textContent = data.openedCount === 1 ? 'question you have both answered.' : 'questions you have both answered.';
  historyRows();
}

/** Says only what is true. Without sign-in, any device on your own place can read your answer, whoever holds it. */
function lockWords({ partner, signedIn, devices }, it) {
  const them = partner?.name || 'your person';
  if (signedIn) return `Hidden from ${them} until you have both answered.`;
  if (hasStranger({ signedIn, devices })) return `Another device is open on your place and can read ${it}. Check it below before you write.`;
  return `Locked for ${them} until you have both answered. Every device on your own place can read ${it}.`;
}

function composer(d, them, youIn) {
  const box = $('answer'), key = d.day + (youIn ? '.edit' : '');
  if (box.dataset.for !== key) {
    box.dataset.for = key;
    box.value = store.draft(current.id, d.day) ?? d.mine ?? '';
    $('answer-error').textContent = ''; box.removeAttribute('aria-invalid');
  }
  $('answer-save').textContent = youIn ? 'Save changes' : 'Lock in my answer';
  $('answer-cancel').hidden = !youIn;
  $('answer-hint').textContent = lockWords(current.data, 'it');
  count();
}
function count() { $('answer-count').textContent = `${chars($('answer').value.trim())} of ${MAX}`; }

$('answer').addEventListener('input', () => {
  count();
  if (current?.data) store.draft(current.id, shownDay().day, $('answer').value || null);
});
$('composer').addEventListener('submit', async event => {
  event.preventDefault();
  const room = current, text = $('answer').value.trim(), { day } = shownDay();
  if (room.sending) return;
  $('answer-error').textContent = ''; $('answer').removeAttribute('aria-invalid');
  if (!text || chars(text) > MAX) {
    const over = chars(text) - MAX;
    $('answer-error').textContent = text ? `That is ${over} ${over === 1 ? 'character' : 'characters'} too long. The limit is ${MAX}.` : 'Write a few words first.';
    $('answer').setAttribute('aria-invalid', 'true'); $('answer').focus(); return;
  }
  room.sending = true; $('answer-save').disabled = true;
  const turn = ++room.asked;
  const done = () => { store.draft(room.id, day, null); room.editing = false; delete $('answer').dataset.for; };
  try {
    const data = await roomCall('PUT', `/answers/${day}`, { text });
    if (room !== current) return;
    done(); accept(data, turn); schedule(LOOK_EVERY);
    const d = shownDay();
    say(d.open ? 'Both answers are in.' : 'Your answer is locked in.');
    (d.open ? $('open-shutters') : $('answer-edit')).focus();
  } catch (e) {
    if (room !== current) return;
    if (e.code === 'already_open') { room.clash = `${room.data.partner?.name || 'They'} answered before you saved, so your earlier answer stands.`; done(); refresh(); }
    else $('answer-error').textContent = explain(e);
  } finally { room.sending = false; $('answer-save').disabled = false; }
});
$('answer-edit').addEventListener('click', () => { current.editing = true; render(); $('answer').focus(); });
$('answer-cancel').addEventListener('click', () => {
  store.draft(current.id, shownDay().day, null); current.editing = false; delete $('answer').dataset.for; render(); $('answer-edit').focus();
});
$('open-shutters').addEventListener('click', () => {
  current.clash = null;
  store.save(current.id, { seen: [...seenDays(), shownDay().day] });
  render(true); $('question').focus({ preventScroll: true });
});

/* ---------- History ---------- */

function historyRows() {
  const { data } = current, them = data.partner?.name, days = allDays(), seen = seenDays();
  const list = $('history-list'), focused = list.contains(document.activeElement) ? document.activeElement.dataset.day : null;
  $('history-empty').hidden = days.length > 0; $('history-more').hidden = !current.more;
  list.replaceChildren(...days.map(d => {
    const [row, when, what, title, detail, state] = ['button', 'span', 'span', 'span', 'span', 'span'].map(t => document.createElement(t));
    row.type = 'button'; row.className = 'row'; row.dataset.day = d.day;
    if (current.day === d.day) row.setAttribute('aria-current', 'true');
    when.className = 'row-when'; when.textContent = date(d.day, { month: 'short', day: 'numeric' });
    title.className = 'row-title'; title.textContent = d.question;
    detail.className = 'row-detail'; state.className = 'row-state pill';
    if (d.open && seen.includes(d.day)) { detail.dir = 'auto'; detail.textContent = `${them}: ${d.theirs}`; state.textContent = 'Opened'; }
    else if (d.open) { detail.textContent = 'You have both answered.'; state.textContent = 'Ready to open'; }
    else if (d.canAnswer && d.mine === null) { detail.textContent = `${them} has answered.`; state.textContent = 'Your turn'; }
    else if (d.canAnswer) { detail.textContent = `You wrote: ${d.mine}`; state.textContent = 'Waiting'; }
    else { detail.textContent = d.mine !== null ? `You wrote: ${d.mine}` : `Only ${them} answered.`; state.textContent = 'Closed'; state.className = 'row-state row-when'; }
    what.append(title, detail); row.append(when, what, state);
    row.addEventListener('click', () => showDay(d.day));
    const li = document.createElement('li'); li.append(row); return li;
  }));
  if (focused) list.querySelector(`[data-day="${focused}"]`)?.focus();
}
function showDay(day) {
  current.day = day; current.editing = false; render();
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  $('question').focus({ preventScroll: true });
}
$('back-today').addEventListener('click', () => { current.pinned = null; showDay(null); });
async function loadOlder() {
  const room = current, page = await roomCall('GET', `/history?before=${allDays().at(-1).day}`);
  room.older.push(...page.days); room.more = page.more;
}
$('history-more').addEventListener('click', async () => {
  const room = current;
  try { await loadOlder(); if (room === current) render(); }
  catch (e) { say(explain(e)); $('connection').textContent = explain(e); $('connection').hidden = false; }
});

/* ---------- Inviting ---------- */

async function copy(text, fallback, input) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch { fallback.hidden = false; input.value = text; input.focus(); input.select(); return false; }
}
const link = (kind, secret) => `${location.origin}/#${kind}.${current.id}.${secret}`;
async function newInvite() {
  const { invite } = await roomCall('POST', '/invite');
  store.save(current.id, { invite }); return invite;
}
async function copyInvite(fresh) {
  const button = $(fresh ? 'invite-new' : 'invite-copy'), words = fresh ? 'Make a new link' : 'Copy invite link';
  $('invite-error').textContent = ''; button.disabled = true;
  try {
    const invite = (!fresh && store.rooms()[current.id].invite) || await newInvite();
    if (await copy(link('join', invite), $('invite-fallback'), $('invite-link'))) {
      button.textContent = 'Copied'; say(fresh ? 'New link copied. The old one no longer works.' : 'Invite link copied.');
      setTimeout(() => { button.textContent = words; }, 2000);
    }
  } catch (e) { if (e.code === 'room_full') refresh(); else $('invite-error').textContent = explain(e); }
  finally { button.disabled = false; }
}
$('invite-copy').addEventListener('click', () => copyInvite(false));
$('invite-new').addEventListener('click', () => copyInvite(true));

/* ---------- Settings ---------- */

$('settings-open').addEventListener('click', () => {
  if (!current?.data) return;
  $('set-message').textContent = ''; $('set-fallback').hidden = true; $('settings').showModal();
});
$('settings-close').addEventListener('click', () => $('settings').close());
$('set-device').addEventListener('click', async () => {
  $('set-message').textContent = '';
  try {
    const { code } = await roomCall('POST', '/devices');
    if (await copy(link('device', code), $('set-fallback'), $('set-link'))) $('set-message').textContent = 'Copied. It works once, for ten minutes. Open it on your own device only.';
  } catch (e) { $('set-message').textContent = explain(e); }
});

/* Only your own devices are listed. The other person never sees them. */
const mineToo = () => store.rooms()[current.id]?.devices || [];
function showDevices({ devices, signedIn }) {
  const short = day => date(day, { month: 'short', day: 'numeric' });
  $('device-list').replaceChildren(...devices.map(d => {
    const li = document.createElement('li'), words = document.createElement('span'), name = document.createElement('strong');
    li.className = 'device'; name.textContent = d.current ? 'This device' : 'Another device';
    words.append(name, `Added ${short(d.added)}, last used ${short(d.lastSeen)}`); li.append(words);
    if (!d.current) {
      const cancel = Object.assign(document.createElement('button'), { type: 'button', className: 'link', textContent: 'Cancel it' });
      cancel.addEventListener('click', () => cancelDevice(d.id, cancel)); li.append(cancel);
    }
    return li;
  }));
  $('device-note').textContent = signedIn
    ? 'Your place is tied to your sign-in. A device link is useless to anyone else.'
    : 'This site has no sign-in. A device you do not recognize can read what you write, and may belong to the person who sent you the link.';
  $('device-alert').hidden = !hasStranger({ devices, signedIn });
}
function hasStranger({ devices, signedIn }) {
  const known = mineToo();
  return !signedIn && devices.some(d => !d.current && !known.includes(d.id));
}
async function cancelDevice(id, button) {
  button.disabled = true; $('set-message').textContent = '';
  try { await roomCall('DELETE', `/devices/${id}`); $('set-message').textContent = 'Cancelled. That device can no longer open the room.'; await refresh(); }
  catch (e) { button.disabled = false; $('set-message').textContent = explain(e); if (e.code === 'no_such_device') refresh(); }
}
$('device-check').addEventListener('click', () => $('settings-open').click());
$('device-known').addEventListener('click', () => {
  store.save(current.id, { devices: current.data.devices.map(d => d.id) }); render(); $('question').focus({ preventScroll: true });
});
// Every line of an answer is marked, so words inside one can never pass for another entry.
const quoted = text => text.replace(/[\u202a-\u202e\u2066-\u2069]/g, '').split(/\r\n|[\n\r\u2028\u2029]/).map(line => '> ' + line).join('\n');
$('set-download').addEventListener('click', async () => {
  try {
    while (current.more) await loadOlder();
    const { data } = current, them = data.partner?.name, seen = seenDays();
    const lines = [data.today, ...allDays()].filter(d => d.mine !== null || d.partnerAnswered).map(d => {
      const theirs = !d.partnerAnswered ? '' : d.open && seen.includes(d.day) ? `${them} wrote:\n${quoted(d.theirs)}` : `${them} has answered. Not opened yet.`;
      return [d.day, d.question, d.mine === null ? '' : `${data.you.name} wrote:\n${quoted(d.mine)}`, theirs].filter(Boolean).join('\n');
    });
    const url = URL.createObjectURL(new Blob([`Across the Way\nLines that start with > are what people wrote.\n\n${lines.join('\n\n')}\n`], { type: 'text/plain;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'across-the-way.txt' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('set-message').textContent = 'Downloaded. The file is readable by anyone who can open it.';
    render();
  } catch (e) { $('set-message').textContent = explain(e); }
});

let onYes = null;
function confirm(title, text, yes, action) {
  $('settings').close();
  $('confirm-title').textContent = title; $('confirm-text').textContent = text; $('confirm-yes').textContent = yes; $('confirm-error').textContent = '';
  onYes = action; $('confirm').showModal();
}
$('confirm-no').addEventListener('click', () => $('confirm').close());
$('confirm-yes').addEventListener('click', async () => {
  $('confirm-yes').disabled = true;
  try { await onYes(); if ($('confirm').open) $('confirm').close(); } catch (e) { $('confirm-error').textContent = explain(e); }
  finally { $('confirm-yes').disabled = false; }
});
function leave(id, words) { store.forget(id); setHash(''); route(); $('entry-title').focus(); scrollTo(0, 0); say(words); }
$('set-forget').addEventListener('click', () => {
  const { id } = current;
  const { devices } = current.data, self = devices.find(d => d.current);
  confirm('Remove the room from this device?', devices.length > 1 ? 'This browser’s key is cancelled. You can still use the room on your other devices.'
    : 'This is your only device here. Its key is cancelled and nobody, including you, can take your place again. To keep your place, add another device first.', 'Remove it', async () => {
    try { await roomCall('DELETE', `/devices/${self.id}`); } catch (e) { if (e.status !== 404) throw e; }
    leave(id, 'Removed from this device.');
  });
});
$('set-delete').addEventListener('click', () => {
  const { id } = current;
  confirm('Delete this room for both of you?', 'Every question and answer is erased straight away. In the demo, the sample room then starts again.', 'Delete the room', async () => {
    try { await roomCall('DELETE'); } catch (e) { if (e.status !== 404) throw e; }
    leave(id, 'The room was deleted.');
  });
});
$('gone-forget').addEventListener('click', () => leave(location.hash.split('.')[1], 'Removed from this device.'));

document.querySelector('.wordmark').addEventListener('click', e => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); route(); scrollTo(0, 0); });
addEventListener('hashchange', route);
route();
