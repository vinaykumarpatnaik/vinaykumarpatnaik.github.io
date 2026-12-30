// Distance, projection and map-shape maths. No browser features, so Node can test it.
export const EARTH_KM = 6371.0088;
export const KM_PER_MILE = 1.609344;
const RAD = Math.PI / 180;

export function distanceKm(lat1, lng1, lat2, lng2) {
  const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lng2 - lng1) * RAD / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export const wrapLng = lng => ((lng + 180) % 360 + 360) % 360 - 180;
/** Shortest signed step in longitude, so 179 to -179 is +2, not -358. */
export const lngStep = (from, to) => wrapLng(to - from);

/** Mercator, one world wide = 1. y grows downwards. */
export const mercX = lng => (lng + 180) / 360;
export function mercY(lat) {
  const s = Math.sin(Math.max(-84, Math.min(84, lat)) * RAD);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}
export const unmercY = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;

/** Points strictly between two places along the great circle: [lat, lng, fraction]. */
export function greatCircle(lat1, lng1, lat2, lng2, steps) {
  const v = (la, lo) => [Math.cos(la * RAD) * Math.cos(lo * RAD), Math.cos(la * RAD) * Math.sin(lo * RAD), Math.sin(la * RAD)];
  const a = v(lat1, lng1), b = v(lat2, lng2), out = [];
  const w = distanceKm(lat1, lng1, lat2, lng2) / EARTH_KM, s = Math.sin(w);
  if (s < 1e-9) return out;
  for (let i = 1; i < steps; i++) {
    const f = i / steps, p = Math.sin((1 - f) * w) / s, q = Math.sin(f * w) / s;
    const x = p * a[0] + q * b[0], y = p * a[1] + q * b[1], z = p * a[2] + q * b[2];
    out.push([Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD, f]);
  }
  return out;
}

/** Moves a point by a distance and compass bearing. */
export function offsetPoint(lat, lng, km, bearing) {
  const d = km / EARTH_KM, b = bearing * RAD, la = lat * RAD;
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
  const lo2 = lng * RAD + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return [la2 / RAD, wrapLng(lo2 / RAD)];
}

/** Makes a line continuous where it crosses the date line, so it can run past 180 degrees. */
function unroll(pts) {
  let shift = 0;
  return pts.map((p, i) => { if (i && Math.abs(p[1]) < 89.9) { const d = p[0] - pts[i - 1][0]; if (d > 180) shift -= 360; else if (d < -180) shift += 360; } return [p[0] + shift, p[1]]; });
}
/** Turns a bundled map file into shapes of [lng, lat] rings plus the raw border lines. */
export function decodeMap(t) { const g = decodeSteps(t); for (;;) { const r = g.next(); if (r.done) return r.value; } }
/** The same work with a pause after every piece, for a page that must stay quick to the touch. */
export function* decodeSteps(t) {
  const lines = t.arcs.map(arc => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * t.scale[0] + t.translate[0], (y += dy) * t.scale[1] + t.translate[1]]);
  });
  const uses = new Uint8Array(lines.length);
  const ring = ids => {
    const out = [];
    for (const id of ids) {
      const n = id < 0 ? ~id : id; uses[n] = Math.min(uses[n] + 1, 9);
      const l = id < 0 ? lines[n].slice().reverse() : lines[n];
      for (let i = out.length ? 1 : 0; i < l.length; i++) out.push(l[i]);
    }
    const r = unroll(out), turn = r[r.length - 1][0] - r[0][0];
    // Antarctica goes all the way round, so close it along the pole.
    if (Math.abs(turn) > 180) r.push([r[r.length - 1][0], -90], [r[0][0], -90]);
    return r;
  };
  yield; const shapes = [];
  for (const s of t.shapes) {
    const polys = [];
    for (const p of s.polys) {
      const rings = p.map(ring), box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const r of rings) for (const [x, y] of r) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
      polys.push({ rings, box }); yield;
    }
    shapes.push({ name: s.name, polys });
  }
  // A line used by two shapes is a shared border; used once, it is a coast.
  return { shapes, borders: lines.filter((_, i) => uses[i] > 1).map(unroll) };
}

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
/** Name of the shape holding a point, or null. Looks a few km around, because coasts are simplified. */
export function shapeAt(map, lat, lng, slackDeg = 0.12) {
  const tries = [[0, 0]];
  for (const r of [slackDeg / 2, slackDeg]) for (let k = 0; k < 8; k++) tries.push([r * Math.sin(k * Math.PI / 4), r * Math.cos(k * Math.PI / 4)]);
  for (const [dy, dx] of tries) {
    const y = lat + dy;
    for (const s of map.shapes) for (const p of s.polys) for (const x of [lng + dx, lng + dx + 360, lng + dx - 360]) {
      if (x < p.box[0] || x > p.box[2] || y < p.box[1] || y > p.box[3]) continue;
      if (p.rings.filter(r => inRing(r, x, y)).length % 2) return s.name;
    }
  }
  return null;
}
