// Talks to the worker. A worker that fails is replaced only when it is needed again: when the device
// is offline, starting it again at once would fail again, without end.
export function makeAsk(create) {
  let worker = null, nextId = 1, heard = false; const waiting = new Map();
  function start() {
    worker = create(); heard = false;
    worker.onmessage = ({ data }) => {
      heard = true; const w = waiting.get(data.id); if (!w) return;
      if (data.type === 'progress') { w.onProgress?.(data.p); return; }
      waiting.delete(data.id); if (data.type === 'error') w.no(new Error(data.message)); else w.ok(data);
    };
    worker.onerror = () => {
      const why = heard ? 'This device ran out of room for the map. Try it on a computer.' : 'Part of the page could not be loaded. Reload the page and try again.';
      const list = [...waiting.values()]; waiting.clear(); worker.terminate(); worker = null;
      for (const w of list) w.no(new Error(why));
    };
  }
  start();
  return (msg, onProgress) => new Promise((ok, no) => { if (!worker) start(); const id = nextId++; waiting.set(id, { ok, no, onProgress }); worker.postMessage({ ...msg, id }); });
}
