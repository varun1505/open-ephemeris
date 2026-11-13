/** Fixtures for crates/open-ephemeris/tests/eclipse_lunar.rs. Run: npx vite-node scripts/rust-fixtures/eclipse_lunar.ts */
import { save, spread } from './lib.ts';
import * as U from '../../src/core/eclipse-lunar.ts';
import { julday, utToTt } from '../../src/core/time.ts';
import { state, resetState } from '../../src/state.ts';

resetState();
state.ephePath = '';

const jd = (y: number, m: number, d: number, h = 0) => julday(y, m, d, h, 1);
type Geo = number[];
const PLACES: Geo[] = [[73.86, 18.52, 560], [0, 0, 0], [-122.4, 37.8, 16], [25, 78.2, 0], [-70, -89.9, 2800], [139.7, 35.7, 40], [-58.4, -34.6]];
/** Lunar eclipses, about the UT of the maximum. */
const LUNAR: [string, number][] = [
  ['2018-07-27 total', jd(2018, 7, 27, 20.37)],
  ['2019-01-21 total', jd(2019, 1, 21, 5.2)],
  ['2021-11-19 partial', jd(2021, 11, 19, 9.05)],
  ['2023-05-05 penumbral', jd(2023, 5, 5, 17.38)],
  ['2022-11-08 total', jd(2022, 11, 8, 10.98)],
  ['2023-10-28 partial', jd(2023, 10, 28, 20.23)],
];

// earthShadow and the magnitudes: [tt, dk, U, P, sep, M x y z, umbralMag, penumbralMag].
const J2000 = 2451545;
const shadowDates = [...LUNAR.flatMap(([, ut]) => [0, -0.05, 0.12, 3.3].map((o) => utToTt(ut) + o)), J2000, ...spread(6, J2000 - 365250 * 2.5, J2000 + 365250 * 2.5)];
const shadow = shadowDates.map((tt) => { const s = U.earthShadow(tt); return [tt, s.dk, s.U, s.P, s.sep, ...s.M, U.umbralMag(s), U.penumbralMag(s)]; });

// lunarSearch: every filter, forward and backward.
const filters = [0, 4, 16, 64, 4 | 16, 16 | 64, 4 | 64, 4 | 16 | 64, 8, 32, 8 | 4, 1, 2, 3, 4 | 1, 16 | 2, 128, 256 | 64, 1024, -1];
const search: unknown[] = [];
for (const f of filters) for (const back of [false, true]) {
  const start = jd(2020, 3, 1) + (f % 7) * 100;
  const r = U.lunarSearch(start, f, back);
  search.push({ in: [start, f, back], out: r });
}
// Chains: 30 eclipses in a row, forward and backward, then far dates.
const chain = (start: number, back: boolean, n: number, f = 0) => {
  const out: unknown[] = [];
  let t = start;
  for (let i = 0; i < n; i++) { const r = U.lunarSearch(t, f, back); out.push({ in: [t, f, back], out: r }); t = r.data[0]!; }
  return out;
};
search.push(...chain(jd(2000, 1, 1), false, 30), ...chain(jd(2030, 1, 1), true, 30), ...chain(jd(-700, 1, 1), false, 6), ...chain(jd(2950, 1, 1), true, 6), ...chain(jd(2010, 1, 1), false, 8, 4));
// A start within 0.0001 day of a maximum skips that eclipse; just outside finds it.
const m0 = U.lunarSearch(jd(2018, 7, 1), 0, false).data[0]!;
for (const off of [0, 5e-5, -5e-5, 1.5e-4, -1.5e-4]) for (const back of [false, true]) search.push({ in: [m0 + off, 0, back], out: U.lunarSearch(m0 + off, 0, back) });

// lunarHow: at the maximum, at each contact and away from the eclipse, from several places.
const how: unknown[] = [];
let k = 0;
for (const [, ut] of LUNAR) {
  const r = U.lunarSearch(ut - 2, 0, false);
  const times = [r.data[0]!, ...r.data.slice(2).filter((t) => t !== 0).map((t, i) => t + (i % 2 ? 1e-4 : -1e-4)), r.data[0]! + 0.02, r.data[0]! - 0.4, r.data[0]! + 9];
  for (const t of times) for (let j = 0; j < 2; j++) { const g = PLACES[k++ % PLACES.length]!; how.push({ in: [t, g], out: U.lunarHow(t, g) }); }
}

// lunarLocal: from several starts and places, both directions.
const local: unknown[] = [];
for (const g of PLACES.filter((p) => p.length === 3)) for (const [start, back] of [[jd(2018, 1, 1), false], [jd(2023, 6, 1), true], [jd(2021, 6, 1), false]] as const) {
  let t = start;
  for (let i = 0; i < 4; i++) { const r = U.lunarLocal(t, g, back); local.push({ in: [t, g, back], out: r }); t = r.data[0]! || t + 30; }
}
const flags: Record<number, number> = {};
for (const c of local) { const f = (c as { out: { flag: number } }).out.flag; flags[f] = (flags[f] ?? 0) + 1; }
console.log('local flags', JSON.stringify(flags));
console.log('search flags', JSON.stringify(search.map((c) => (c as { out: { flag: number } }).out.flag)));

save('eclipse_lunar', { DEG: U.DEG, shadow, search, how, local, topoAfter: state.topo });
