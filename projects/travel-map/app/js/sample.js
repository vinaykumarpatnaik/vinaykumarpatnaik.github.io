// A made-up year, written in the Android export shape so the sample goes through the real reader.
import { distanceKm } from './geo.js';
const HOME = [39.712, -104.962], WORK = [39.751, -105.0], DEN = [39.856, -104.674];
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

export function makeSample(year = new Date().getFullYear()) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = [], pad = n => String(n).padStart(2, '0');
  const iso = (t, off) => { const d = new Date(t + off * MIN), a = Math.abs(off); return d.toISOString().slice(0, 23) + (off < 0 ? '-' : '+') + pad(Math.floor(a / 60)) + ':' + pad(a % 60); };
  const ll = p => `${p[0].toFixed(7)}°, ${p[1].toFixed(7)}°`;
  let now = Date.UTC(year, 0, 1, 7), at = HOME, off = -420;
  const stay = (p, until, type = 'UNKNOWN') => {
    if (until <= now) return;
    out.push({ startTime: iso(now, off), endTime: iso(until, off), visit: { hierarchyLevel: 0, probability: 0.9, topCandidate: { placeId: 'made-up', semanticType: type, probability: 0.8, placeLocation: { latLng: ll(p) } } } });
    now = until; at = p;
  };
  const go = (to, type, via = [], offTo = off) => {
    const kmh = { FLYING: 780, IN_PASSENGER_VEHICLE: 85, IN_TRAIN: 210, IN_FERRY: 35 }[type];
    const pts = [at, ...via, to]; let km = 0; for (let i = 1; i < pts.length; i++) km += distanceKm(...pts[i - 1], ...pts[i]);
    const road = type === 'IN_PASSENGER_VEHICLE' ? 1.12 : 1.02, end = now + Math.max(8 * MIN, km * road / kmh * HOUR);
    if (type !== 'FLYING') {
      const path = []; let run = 0;
      for (let i = 1; i < pts.length; i++) {
        const leg = distanceKm(...pts[i - 1], ...pts[i]), n = Math.max(1, Math.ceil(leg / 12)), bend = type === 'IN_PASSENGER_VEHICLE' ? 0.2 * (rnd() - 0.5) : 0.03;
        for (let k = 1; k <= n; k++) {
          const f = k / n, s = Math.sin(f * Math.PI), dy = pts[i][0] - pts[i - 1][0], dx = pts[i][1] - pts[i - 1][1], j = k < n && km > 60 ? (rnd() - 0.5) * 0.03 : 0;
          path.push({ point: ll([pts[i - 1][0] + dy * f + dx * bend * s + j, pts[i - 1][1] + dx * f - dy * bend * s + j]), time: iso(now + (end - now) * (run + leg * f) / km, off) });
        }
        run += leg;
      }
      out.push({ startTime: iso(now, off), endTime: iso(end, off), timelinePath: path });
    }
    out.push({ startTime: iso(now, off), endTime: iso(end, offTo), activity: { start: { latLng: ll(at) }, end: { latLng: ll(to) }, distanceMeters: Math.round(km * road * 1000), topCandidate: { type, probability: 0.9 } } });
    now = end; at = to; off = offTo;
  };
  const day = (m, d, h = 8) => Date.UTC(year, m - 1, d, h) - off * MIN;
  const homeUntil = target => {
    while (now < target) {
      const d = new Date(now + off * MIN), work = d.getUTCDay() % 6 !== 0, morning = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), work ? 8 : 10, 20) - off * MIN;
      if (morning > now && morning + 12 * HOUR < target) {
        stay(HOME, morning, 'HOME');
        const to = work ? WORK : [HOME[0] + (rnd() - 0.5) * 0.5, HOME[1] - rnd() * 0.5];
        go(to, 'IN_PASSENGER_VEHICLE'); stay(to, now + (work ? 8.5 : 3) * HOUR, work ? 'WORK' : 'UNKNOWN'); go(HOME, 'IN_PASSENGER_VEHICLE');
      }
      stay(HOME, Math.min(target, now + 9 * HOUR), 'HOME');
    }
  };
  const fly = (p, offTo) => { go(DEN, 'IN_PASSENGER_VEHICLE'); stay(DEN, now + 1.8 * HOUR); go(p, 'FLYING', [], offTo); stay(p, now + 0.8 * HOUR); };
  const flyHome = airport => { go(airport, 'IN_PASSENGER_VEHICLE'); stay(airport, now + 2 * HOUR); go(DEN, 'FLYING', [], -420); stay(DEN, now + 0.7 * HOUR); go(HOME, 'IN_PASSENGER_VEHICLE'); };
  const drive = (p, ...via) => go(p, 'IN_PASSENGER_VEHICLE', via), nights = (p, n) => stay(p, now + n * DAY - 8 * HOUR);

  homeUntil(day(1, 16)); drive([39.19, -106.82], [39.74, -105.5], [39.62, -106.1], [39.55, -107.32]); nights(at, 3); drive(HOME, [39.55, -107.32], [39.62, -106.1]);
  homeUntil(day(2, 20)); fly([19.436, -99.072], -360); drive([19.42, -99.165]); nights(at, 5); flyHome([19.436, -99.072]);
  homeUntil(day(3, 27)); drive([38.573, -109.55], [39.62, -106.1], [39.07, -108.55]); nights(at, 3); drive([36.06, -112.14], [37.15, -109.86]); nights(at, 2);
  drive([35.687, -105.94], [35.2, -111.65], [35.08, -106.65]); nights(at, 2); drive(HOME, [37.17, -104.5], [38.27, -104.61]);
  homeUntil(day(5, 8)); fly([51.47, -0.454], 60); go([51.51, -0.13], 'IN_TRAIN'); nights(at, 4); go([48.86, 2.35], 'IN_TRAIN', [[51.13, 1.3]], 120); nights(at, 4);
  go([45.44, 12.33], 'IN_TRAIN', [[45.76, 4.84], [45.46, 9.19]]); nights(at, 3); flyHome([45.505, 12.35]);
  homeUntil(day(6, 26)); drive([43.48, -110.76], [41.14, -104.82], [41.59, -109.2]); nights(at, 2); drive([44.46, -110.83]); nights(at, 3); drive([46.87, -113.99], [45.68, -111.04]); nights(at, 2);
  drive(HOME, [45.78, -108.5], [44.8, -106.96], [42.85, -106.31]);
  homeUntil(day(8, 14)); fly([40.64, -73.78], -240); drive([40.73, -73.99]); nights(at, 4); go([42.36, -71.06], 'IN_TRAIN', [[41.3, -72.92], [41.82, -71.41]]); nights(at, 2); flyHome([42.365, -71.01]);
  homeUntil(day(9, 25)); fly([35.55, 139.78], 540); go([35.69, 139.7], 'IN_TRAIN'); nights(at, 5); go([35.01, 135.77], 'IN_TRAIN', [[35.18, 136.9]]); nights(at, 4);
  go([34.43, 135.24], 'IN_TRAIN'); stay(at, now + 2 * HOUR); go([-37.01, 174.79], 'FLYING', [], 780); drive([-36.85, 174.76]); nights(at, 3); drive([-38.14, 176.25]); nights(at, 3); flyHome([-37.01, 174.79]);
  homeUntil(day(11, 24)); fly([47.45, -122.31], -480); drive([47.61, -122.33]); nights(at, 2); go([48.53, -123.01], 'IN_FERRY', [[48.1, -122.6]]); nights(at, 2); go([47.61, -122.33], 'IN_FERRY', [[48.1, -122.6]]); flyHome([47.45, -122.31]);
  homeUntil(day(12, 28));
  return { semanticSegments: out, rawSignals: [], userLocationProfile: {} };
}
