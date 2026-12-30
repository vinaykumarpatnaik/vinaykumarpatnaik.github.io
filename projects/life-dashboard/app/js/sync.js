// The demo has no server. Changes are confirmed on the spot, in memory.
import * as store from './store.js';
import { toItems } from './changes.js';
import { sample } from './sample.js';
export const enabled = false;
export const info = () => ({ status: 'saved', keepMonths: 12, devices: [], notice: '' });
export const onStatus = () => {};
export const online = () => true;
export const setKeep = () => {}, renameDevice = () => {}, leave = () => {}, history = async () => ({ entries: [], more: false });
const empty = () => store.welcome({ epoch: 'demo', rev: 1, full: true, wiped: false, items: [] });
export function start() { store.open('demo'); store.welcome({ epoch: 'demo', rev: 1, full: true, wiped: false, items: [...toItems(sample())] }); }
export async function wipe() { store.forget(); empty(); return true; }
