/** Fixtures for crates/open-ephemeris/tests/horizon_rise.rs. Run: npx vite-node scripts/rust-fixtures/horizon_rise.ts */
import { save } from './lib.ts';
import { riseTrans } from '../../src/core/horizon-rise.ts';
import { setBuiltinStars } from '../../src/core/stars.ts';
import { loadBuiltinStars } from '../../src/data/stars.ts';
import { state, resetState } from '../../src/state.ts';

setBuiltinStars(loadBuiltinStars);
resetState();
state.ephePath = '';

const RISE = 1, SET = 2, MTRANSIT = 4, ITRANSIT = 8;
const NO_ECL_LAT = 128, CENTER = 256, NO_REFR = 512, CIVIL = 1024, NAUTIC = 2048, ASTRO = 4096, BOTTOM = 8192, FIXED = 16384, SLOW = 32768;

type Case = { in: [number, number, string | null, number, number, number, number, number, number, number, number]; out: unknown; topo: unknown };
const cases: Case[] = [];
const seen = new Set<string>();
function add(
  ut: number, ipl: number, star: string | null, eph: number, rsmi: number, geo: number[], press: number, temp: number, hor: number,
): void {
  const args: Case['in'] = [ut, ipl, star, eph, rsmi, geo[0]!, geo[1]!, geo[2]!, press, temp, hor];
  const key = JSON.stringify(args);
  if (seen.has(key)) return;
  seen.add(key);
  state.topo = null;
  let out: unknown;
  try { out = riseTrans(ut, ipl, star, eph, rsmi, geo, press, temp, hor); } catch (e) { out = { throws: e instanceof Error ? e.message : String(e) }; }
  cases.push({ in: args, out, topo: state.topo });
}

const pune = [73.86, 18.52, 560];
const dates = [2451545, 2451716.75, 2451900.3, 2460000.5, 2415020.9, 2440587.123];
const events = [RISE, SET, MTRANSIT, ITRANSIT];
const bits = [
  0, NO_ECL_LAT, CENTER, NO_REFR, CIVIL, NAUTIC, ASTRO, BOTTOM, FIXED, SLOW, CENTER | NO_REFR, BOTTOM | FIXED, BOTTOM | NO_REFR,
  NO_ECL_LAT | CENTER | NO_REFR, CIVIL | NAUTIC | ASTRO, CIVIL | NAUTIC, CENTER | BOTTOM, FIXED | CENTER, ASTRO | BOTTOM | NO_REFR, 1 << 16,
];

// Sun and Moon: every event with every option bit.
let k = 0;
for (const ipl of [0, 1]) for (const ev of events) for (const b of bits) add(dates[k++ % dates.length]!, ipl, null, 2, ev | b, pune, 0, 0, 0);
// Every combination of the four event bits, for the Sun, the Moon, a planet and a star, in both search methods.
for (let ev = 0; ev < 16; ev++) for (const b of [0, SLOW]) {
  add(2451545.1, 0, null, 2, ev | b, pune, 1013.25, 15, 0);
  add(2451545.1, 1, null, 2, ev | b, [10, 52, 100], 1013.25, 15, 0);
  add(2451545.1, 4, null, 2, ev | b, [10, 62, 100], 0, 10, 0);
  add(2451545.1, 0, 'Sirius', 2, ev | b, [-70, -33, 500], 0, 10, 0);
}
// Planets and Pluto, the other bodies the pipeline can compute, with the disc options.
for (const ipl of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 21, 22, 40, 48]) for (const [ev, b] of [[RISE, 0], [SET, BOTTOM], [MTRANSIT, 0], [RISE, CENTER | NO_REFR], [SET, FIXED], [ITRANSIT, NO_ECL_LAT], [RISE, NO_ECL_LAT]] as const) {
  add(dates[k++ % dates.length]!, ipl, null, [0, 1, 2, 4, 7, 256][k % 6]!, ev | b, [[-122.4, 37.8, 16], pune, [139.7, -35.7, 40]][k % 3]!, k % 2 ? 0 : 1000, 12, 0);
}
// Stars: lookup by name, by designation, by number; twilight bits do not apply to a star.
for (const star of ['Sirius', 'spica', ',alLyr', 'Polaris', 'Canopus', '5', 'Rigil', 'Great Attractor', ' Aldebaran '])
  for (const [ev, b] of [[RISE, 0], [SET, 0], [MTRANSIT, 0], [ITRANSIT, 0], [RISE, CIVIL], [SET, BOTTOM | FIXED], [RISE | SET, 0], [RISE, NO_ECL_LAT], [SET, NO_REFR]] as const)
    for (const geo of [pune, [18.4, -33.9, 10], [25, 69.6, 50]]) add(dates[k++ % dates.length]!, 99, star, 2, ev | b, geo, 0, 5, 0);
// High latitudes: midnight sun, polar night, the limit between the fast and the slow method.
for (const lat of [59.9, 60.1, 64.9, 65.1, 66, 67.5, 70, 78.2, 85, 89.9, 90, -60.1, -66, -70, -78, -90])
  for (const ut of [2451716.75, 2451900.3, 2451623.5]) for (const ipl of [0, 1, 5])
    for (const rsmi of [RISE, SET, RISE | SET, MTRANSIT, ITRANSIT, RISE | CIVIL, SET | ASTRO, RISE | CENTER | NO_REFR])
      if ((k++ % 3) === 0 || lat === 70 || lat === -70) add(ut, ipl, null, 2, rsmi, [15, lat, 0], 0, 0, 0);
// Refraction inputs, observer height and the height of the horizon (rise_trans_true_hor).
for (const [press, temp] of [[0, 0], [1013.25, 15], [1013.25, -30], [700, 5], [2000, 40]] as const)
  for (const height of [0, 560, 3000, 8848, -100]) for (const hor of [0, 2, 0.5, -0.5, -1.2, -3, 10])
    for (const [ipl, rsmi] of [[0, RISE], [1, SET | BOTTOM], [0, SET | NO_REFR], [4, RISE | CENTER]] as const)
      if ((k++ % 4) === 0) add(2451545.4, ipl, null, 2, rsmi, [73.86, 18.52, height], press, temp, hor);
// The lapse rate setting changes the dip for a horizon below it.
for (const rate of [0, 0.0034, 0.02]) {
  state.lapseRate = rate;
  for (const hor of [0, -1.2, -3]) cases.push((() => {
    const args: Case['in'] = [2451545.4, 0, null, 2, RISE, 73.86, 18.52, 3000, 1013.25, 15, hor];
    return { in: args, out: riseTrans(2451545.4, 0, null, 2, RISE, [73.86, 18.52, 3000], 1013.25, 15, hor), topo: rate };
  })());
}
state.lapseRate = 0.0065;
const lapseCases = cases.splice(cases.length - 9, 9).map((c) => ({ rate: c.topo, in: c.in, out: c.out }));
// Far dates and odd start times.
for (const ut of [1721057.5, 2086308.25, 2816787.5, 3000000.7, 2451545.999999, 2451544.5 + 1e-7])
  for (const [ipl, rsmi] of [[0, RISE], [1, SET], [0, MTRANSIT], [1, ITRANSIT], [5, RISE]] as const) add(ut, ipl, null, 2, rsmi, pune, 0, 0, 0);
// Error paths: unknown stars, an empty name (means: use the body), bodies without data, bad numbers.
for (const star of ['Nosuchstar', ' ', ',zz', '99999', '0']) for (const rsmi of [RISE, MTRANSIT]) add(2451545, 0, star, 2, rsmi, pune, 0, 0, 0);
add(2451545, 0, '', 2, RISE, pune, 0, 0, 0);
for (const ipl of [15, 17, 20, 23, 39, 55, 999, 9001, 10433, -1, -2, -5])
  for (const rsmi of [RISE, SET, MTRANSIT, ITRANSIT, RISE | NO_ECL_LAT]) if ((k++ % 2) === 0 || ipl === -1) add(2451545, ipl, null, 2, rsmi, pune, 0, 0, 0);
add(NaN, 0, null, 2, RISE, pune, 0, 0, 0);
add(2451545, 0, null, 2, RISE, [NaN, 18.52, 0], 0, 0, 0);
add(2451545, 0, null, 2, RISE, [73.86, NaN, 0], 0, 0, 0);
add(2451545, 0, null, 2, RISE, pune, 0, 0, NaN);
add(2451545, 0, null, 2, RISE, pune, NaN, 0, 0);
add(2451545, 1, null, 2, SET, [73.86, 18.52, NaN], 0, 0, 0);
add(2451545, 0, null, 2, MTRANSIT, [NaN, 18.52, 0], 0, 0, 0);

save('horizon_rise', { cases, lapseCases });
const count = (p: (c: Case) => boolean) => cases.filter(p).length;
console.log(cases.length, 'cases;', count((c) => (c.out as { flag?: number }).flag === 0), 'found;',
  count((c) => (c.out as { flag?: number }).flag === -2), 'circumpolar;', count((c) => (c.out as { flag?: number }).flag === -1), 'errors;',
  count((c) => 'throws' in (c.out as object)), 'throws');
