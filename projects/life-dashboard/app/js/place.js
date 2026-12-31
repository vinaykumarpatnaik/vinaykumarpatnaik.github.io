// The demo is a folder of files with no server behind it. Each page is a folder of its own, and what is open on it follows a ?:
// today/, money/?2026-11, settings/?backup. scripts/build-sections.mjs of the portfolio writes the folders.
const PAGE = /^(today|goals|money|wheel|year|settings)(\/|$)/, BASE = new URL('..', import.meta.url).pathname;
export const here = () => [location.pathname.slice(BASE.length).split('/')[0].replace('index.html', ''), location.search.slice(1)].filter(Boolean).join('/');
export const to = place => { const [page, ...rest] = place.split('/'); return BASE + page + '/' + (rest.length ? '?' + rest.join('/') : ''); };
export const show = (place, step) => history[step ? 'pushState' : 'replaceState'](null, '', to(place));
let moved = () => {};
export function go(place) { if (here() !== place) show(place, true); moved(); }

/** Calls back whenever the address leads somewhere else: a link, Back, or an address from before with # in it. */
export function listen(then) {
  moved = then;
  const old = () => { const place = location.hash.slice(1); if (PAGE.test(place)) show(place); return PAGE.test(place); };
  old();
  addEventListener('hashchange', () => { if (old()) moved(); });
  addEventListener('popstate', () => { if (!PAGE.test(location.hash.slice(1))) moved(); });
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href]'), url = a && new URL(a.href);
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download') || url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
    const place = [url.pathname.slice(BASE.length).split('/')[0], url.search.slice(1)].filter(Boolean).join('/');
    if (!PAGE.test(place)) return;
    e.preventDefault(); go(place);
  });
}
