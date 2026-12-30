// Demo only: kept in memory, gone when the page closes. Nothing is written to the browser.
let all = {}, drafts = {};
export const DEMO_ID = 'demo';
const fresh = () => ({ [DEMO_ID]: { token: 'demo', partner: 'Mina' } });
all = fresh();
export const isRoom = v => v === DEMO_ID;
export const isSecret = () => false;
export const rooms = () => structuredClone(all);
export function save(id, changes) { all[id] = { ...all[id], ...changes }; }
export function forget() { all = fresh(); drafts = {}; }
export const pendingKey = () => null, clearPending = () => {}, opened = () => null;
export const dropDrafts = () => {};
export const works = () => true;
export function draft(id, day, text) {
  if (text === undefined) return drafts[day] ?? null;
  if (text === null) delete drafts[day]; else drafts[day] = text;
  return null;
}
