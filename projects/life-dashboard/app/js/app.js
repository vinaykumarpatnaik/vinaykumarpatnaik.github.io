import { todayKey } from './core.js';
import * as store from './store.js';
import { $, h, ui, icons, render, refresh, setView, toast } from './ui.js';
import { todayView } from './today.js';
import { moneyView } from './money.js';
import { wheelView } from './wheel.js';
import { yearView } from './year.js';
import { goalsView } from './goals.js';
import { settingsView } from './settings.js';
import { moveTile, waitingView, welcomeView } from './welcome.js';
import * as sync from './sync.js';

const PAGES = [['today', 'Today', todayView], ['goals', 'Goals', goalsView], ['money', 'Money', moneyView], ['wheel', 'Wheel', wheelView], ['year', 'Year', yearView], ['settings', 'Settings', settingsView]];
const HISTORY = null;
const page = () => sync.enabled && location.hash === '#history' ? HISTORY : PAGES.find(([k]) => k === location.hash.slice(1)) ?? PAGES[0];

for (const id of ['nav-top', 'nav-bar']) $(id).append(...PAGES.map(([k, n]) => h('a', { href: '#' + k, 'data-page': k }, id === 'nav-bar' && icons[k](), h('span', null, n))).flat());
$('skip').addEventListener('click', e => { e.preventDefault(); $('main').focus(); });

setView(() => {
  const [key, name, view] = page(), s = store.get(), { status } = sync.info();
  document.title = `${name}, Life dashboard`;
  document.querySelectorAll('[data-page]').forEach(a => a.dataset.page === (key === 'history' ? 'settings' : key) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('main').dataset.view = key;
  $('problem').hidden = !store.getBlocked();
  showStatus();
  if (!store.isOpen() || (!store.isKnown() && !store.pending().length)) return waitingView(status);
  if (!s.ready && key !== 'settings' && key !== 'history') return welcomeView();
  return key === 'today' ? [moveTile(), view()] : view();
});

/* The quiet line in the header. It opens the history, or the sign-in page when the session is over. */
function showStatus() {
  const { status } = sync.info(), n = store.pending().length, box = $('status');
  if (!sync.enabled) return;
  const text = { opening: 'Opening', saved: 'Saved', syncing: 'Syncing', offline: 'Offline', signin: 'Sign in again', waiting: 'Waiting' }[status];
  const full = n && status !== 'syncing' && status !== 'opening' ? `${text}, ${n} to send` : store.heldBack().length ? 'Needs a look' : text;
  box.hidden = false; box.dataset.status = store.heldBack().length ? 'held' : status;
  if (box.textContent !== full) box.replaceChildren(h('i', { 'aria-hidden': 'true' }), h('span', null, full));
  box.setAttribute('aria-label', `${full}. Open history`);
}
$('status').addEventListener('click', e => { if (sync.info().status === 'signin') { e.preventDefault(); location.reload(); } });
sync.onStatus(next => { if (next?.notice) toast(next.notice); if (store.isOpen()) showStatus(); if (next?.devices || !store.isKnown() || next?.keepMonths) refresh(); });
store.onChange(refresh);
render();
sync.start();

addEventListener('hashchange', () => {
  ui.edit = null; ui.confirmWipe = false; ui.scene = null; ui.pending = null; ui.pendingError = ''; ui.keepAsk = null;
  render({ keep: false });
  scrollTo({ top: 0 });
  $('main').querySelector('h1')?.focus({ preventScroll: true });
});

// When the date rolls over with the page open, move on to the new day.
let shown = todayKey();
const tick = () => { const t = todayKey(); if (t !== shown) { shown = t; refresh(); } };
setInterval(tick, 30000);
document.addEventListener('visibilitychange', tick);

// One tooltip for the charts, by hover or keyboard focus.
const tip = $('tip');
function showTip(e) {
  const el = e.target.closest?.('[data-tip]');
  if (!el) { tip.hidden = true; return; }
  tip.replaceChildren(...el.dataset.tip.split('\n').map((t, i) => h(i ? 'span' : 'strong', null, t)));
  tip.hidden = false;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, tall = tip.offsetHeight;
  tip.style.setProperty('left', Math.max(8, Math.min(document.documentElement.clientWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px');
  tip.style.setProperty('top', (r.top - tall - 8 < 8 ? r.bottom + 8 : r.top - tall - 8) + 'px');
}
addEventListener('pointerover', showTip);
addEventListener('focusin', showTip);
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
addEventListener('keydown', e => { if (e.key === 'Escape') tip.hidden = true; });
