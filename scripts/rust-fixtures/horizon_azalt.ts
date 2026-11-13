/** Fixtures for crates/open-ephemeris/tests/horizon_azalt.rs. Run: npx vite-node scripts/rust-fixtures/horizon_azalt.ts */
import { save, spread } from './lib.ts';
import { azaltCore, azaltRevCore, eclToEquDeg, equToEclDeg, localSiderealDeg } from '../../src/core/horizon-azalt.ts';
import { utToTt } from '../../src/core/time.ts';
import { state, resetState } from '../../src/state.ts';

resetState();

const lons = [0, 0.001, 45, 90, 123.456, 180, 270, 359.999, 360, -30, 400];
const lats = [0, 1e-9, 23.4, -23.4, 45, -66.6, 89.999, 90, -90];
const epss = [0.4090926, 0.4, 0, -0.41];

// Each row is the inputs followed by the outputs.
const ecl_to_equ: number[][] = [];
const equ_to_ecl: number[][] = [];
for (const l of lons) for (const b of lats) for (const e of epss) {
  ecl_to_equ.push([l, b, e, ...eclToEquDeg(l, b, e)]);
  equ_to_ecl.push([l, b, e, ...equToEclDeg(l, b, e)]);
}

const uts = [2451545, 2451545.25, 2433282.4235, 2469807.623, 2378496.5, 2816787.5, 1721057.5, 2459000.123456];
const local_sidereal = uts.flatMap((ut) => [0, 73.86, -122.4, 180, 359.5, -180].map((lon) => [ut, lon, localSiderealDeg(ut, utToTt(ut), lon)]));

const places: number[][] = [
  [73.86, 18.52, 560], [0, 0, 0], [-122.4, 37.8, 16], [139.7, -35.7, 40], [25, 89.9, 0], [-70, -89.9, 2800],
  [10, 66.6, 5000], [180, 45, -10], [-180, -45, 8848], [360, 0, 100000],
];
const points: number[][] = [];
for (const a of spread(9, 0, 360)) for (const b of [-89, -60, -20, -0.5, 0, 0.3, 15, 60, 90]) points.push([a, b]);

// azalt: every flag value, a pressure of zero (estimated from the height) and given ones.
let k = 0;
const azalt: unknown[] = [];
for (const flag of [0, 1, 2, -1]) for (const geopos of places) for (const [press, temp] of [[0, 0], [1013.25, 15], [600, -30], [0, 40]] as const) {
  for (let j = 0; j < 4; j++) {
    const ut = uts[k % uts.length]!, xin = points[(k * 7) % points.length]!;
    k++;
    azalt.push({ in: [ut, flag, ...geopos, press, temp, ...xin], out: azaltCore(ut, flag, geopos, press, temp, xin) });
  }
}
// The lapse rate setting changes the dip of the horizon for a high observer.
const lapse: unknown[] = [];
for (const rate of [0.0065, 0, 0.0034, 0.02]) {
  state.lapseRate = rate;
  for (const alt of [-3, -1.5, -0.5, 0, 10]) for (const geopos of [[10, 0, 0], [10, 0, 3000], [10, 0, 20000]]) {
    // On the equator at lon = LST, a point on the celestial equator is in the prime vertical: use declination as the knob.
    const xin = [200, alt];
    lapse.push({ rate, in: [2451545.3, 1, ...geopos, 1013.25, 10, ...xin], out: azaltCore(2451545.3, 1, geopos, 1013.25, 10, xin) });
  }
}
state.lapseRate = 0.0065;

k = 0;
const azalt_rev: unknown[] = [];
for (const flag of [0, 1, 2, -1]) for (const geopos of places) for (let j = 0; j < 6; j++) {
  const ut = uts[k % uts.length]!, xin = points[(k * 11) % points.length]!;
  k++;
  azalt_rev.push({ in: [ut, flag, ...geopos, ...xin], out: azaltRevCore(ut, flag, geopos, xin) });
}
// NaN inputs pass through.
const nan = [
  azaltCore(NaN, 1, [0, 0, 0], 0, 0, [10, 10]), azaltCore(2451545, 1, [0, 0, 0], 0, 0, [NaN, 10]),
  azaltCore(2451545, 0, [0, NaN, 0], 1000, 0, [10, 10]),
];

save('horizon_azalt', { ecl_to_equ, equ_to_ecl, local_sidereal, azalt, lapse, azalt_rev, nan });
