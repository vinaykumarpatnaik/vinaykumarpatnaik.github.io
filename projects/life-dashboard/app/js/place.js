// The demo is a folder of files with no server behind it, so its place is kept after a #.
export const here = () => location.hash.slice(1);
export const to = place => '#' + place;
export const show = (place, step) => history[step ? 'pushState' : 'replaceState'](null, '', to(place));
export const go = place => { location.hash = place; };
export const listen = moved => addEventListener('hashchange', moved);
