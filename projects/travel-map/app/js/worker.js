// Runs off the main thread, so a large file never freezes the page. The real positions stay here;
// only the masked result is sent back to be drawn.
import { readFiles, TimelineFileError } from './parse.js';
import { buildYear, dataRange, makeTrack, pickYear } from './build.js';
import { decodeMap } from './geo.js';

let segments = null, track = null, atlas = null;
const get = async f => { const r = await fetch(new URL('../data/' + f, import.meta.url)); if (!r.ok) throw new Error(f); return r.json(); };
const readAtlas = () => atlas ? null : Promise.all([get('world.json'), get('states.json'), get('places.json')])
  .then(([w, s, places]) => { atlas = { world: decodeMap(w), states: decodeMap(s), places }; }).catch(() => {});

const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const buffers = y => [y.x, y.y, y.t, y.off, y.km, y.mode, y.w, y.gap].map(v => v.buffer);

onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === 'load') {
      let shown = 0; const atlasReady = readAtlas();
      const r = await readFiles(data.files, p => { if (p - shown > 0.01 || p === 1) { shown = p; postMessage({ id, type: 'progress', p }); } });
      const next = makeTrack(r.segments); await atlasReady;
      if (next.rows.length < 2) throw new TimelineFileError('Only one position was found, so there is nothing to draw.');
      segments = r.segments; track = next;
      postMessage({ id, type: 'loaded', range: dataRange(segments), year: pickYear(track.rows, data.want), junk: r.junk, dropped: track.dropped, formats: r.formats, problems: r.problems, named: !!atlas });
    } else if (type === 'build') {
      const year = buildYear(segments, track, data.opts, atlas, random);
      postMessage({ id, type: 'built', year }, year ? buffers(year) : []);
    }
  } catch (err) {
    postMessage({ id, type: 'error', message: err instanceof TimelineFileError ? err.message
      : err?.name === 'NotReadableError' ? 'The browser could not read that file. If it is in iCloud or Drive, download it to this device first.'
      : 'Something went wrong while reading the file. Try exporting it again.' });
  }
};
