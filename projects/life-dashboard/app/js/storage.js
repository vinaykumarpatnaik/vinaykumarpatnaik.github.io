// Demo storage: memory only. Nothing is read from or kept on the device.
const kept = new Map();
export const PREFIX = 'life-dashboard-demo';
export const read = key => kept.get(key) ?? null;
export const write = (key, text) => { kept.set(key, text); };
export const remove = key => { kept.delete(key); };
export const list = start => [...kept.keys()].filter(k => k.startsWith(start)).sort();
export const saveTheme = () => {};
export const onOtherTab = () => {};
