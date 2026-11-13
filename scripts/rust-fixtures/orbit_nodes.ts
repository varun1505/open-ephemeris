import * as N from '../../src/core/orbit-nodes.ts';
import { F } from '../../src/core/calc.ts';
import { state, resetState } from '../../src/state.ts';
import { save, spread } from './lib.ts';

const J2000 = 2451545;
const S = F.SPEED;
const dates = [J2000, 2433282.4235, 2469807.5 + 0.123, 2378496.5, 2305447.9, 2816787.5, ...spread(3, J2000 - 365250 * 2.5, J2000 + 365250 * 2.5)];
const bodies = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 14];
const B = N.NODBIT;
const methods = [0, B.MEAN, B.OSCU, B.OSCU_BAR, B.FOPOINT, B.MEAN | B.FOPOINT, B.OSCU | B.FOPOINT, B.OSCU_BAR | B.FOPOINT, B.MEAN | B.OSCU, B.OSCU | B.OSCU_BAR, 8, 1024];
const flagsets = [
  0, S, S | F.SIDEREAL, S | F.EQUATORIAL, S | F.J2000, S | F.NONUT, S | F.TRUEPOS, S | F.NOABERR, S | F.NOGDEFL,
  S | F.TOPOCTR, S | F.EQUATORIAL | F.SIDEREAL, S | F.J2000 | F.SIDEREAL, S | F.J2000 | F.NONUT, S | F.J2000 | F.EQUATORIAL,
  S | F.HELCTR, S | F.BARYCTR, S | F.XYZ, S | F.XYZ | F.EQUATORIAL, S | F.RADIANS, F.SPEED3, F.RADIANS,
  S | F.HELCTR | F.J2000 | F.XYZ, S | F.TOPOCTR | F.EQUATORIAL | F.NONUT, S | F.SIDEREAL | F.XYZ, S | F.SIDEREAL | F.RADIANS | F.TOPOCTR,
  F.XYZ | F.RADIANS | S, S | F.BARYCTR | F.TRUEPOS | F.ICRS, S | F.MOSEPH,
];

const r = (x: N.NodApsResult) => ({ flag: x.flag, error: x.error, data: [...x.data.ascending, ...x.data.descending, ...x.data.perihelion, ...x.data.aphelion] });
const tryCall = <T>(f: () => T): T | { throws: string } => {
  try { return f(); } catch (e) { return { throws: e instanceof Error ? e.message : String(e) }; }
};
const run = (tt: number, ipl: number, fl: number, method: number) => ({ in: [tt, ipl, fl, method], out: tryCall(() => r(N.nodApsTT(tt, ipl, fl, method))) });

resetState();
state.topo = { lon: 73.86, lat: 18.52, alt: 560 };
state.sid = { mode: 1, bits: 0, t0: 0, ayanT0: 0 };

// Every body with every method; flags and dates rotate so the file stays small.
let k = 0;
const main = bodies.flatMap((b) => methods.flatMap((m) => [0, 1].map(() => {
  const fl = flagsets[k % flagsets.length]!, tt = dates[(k * 5) % dates.length]!;
  k++;
  return run(tt, b, fl, m);
})));
// Every flag set on a few bodies, mean and osculating.
const flags = flagsets.flatMap((fl, i) => [0, 1, 4, 6].map((b, j) => run(dates[(i + j) % dates.length]!, b, fl, (i + j) % 2 ? B.OSCU : B.MEAN)));
const bad = [-2, -1, 10, 11, 12, 13, 15, 17, 20, 21, 22, 23, 40, 55, 999, 9999, 10000, 12345].flatMap((b) =>
  [0, S | F.TOPOCTR].map((fl) => run(J2000, b, fl, B.MEAN)));

state.topo = null;
const noTopo = [0, 1, 4, 15].flatMap((b) => [S | F.TOPOCTR, S].map((fl) => run(J2000, b, fl, B.OSCU)));
state.topo = { lon: -122.4, lat: -47.3, alt: 3000 };

// Other sidereal modes, a user-defined one and an invalid one (throws).
const sidereal = [0, 3, 27, 255, 47, 99].flatMap((mode) => {
  state.sid = { mode, bits: 0, t0: 2415020.5, ayanT0: 22.5 };
  return [1, 5].flatMap((b) => [S | F.SIDEREAL, S | F.SIDEREAL | F.EQUATORIAL, S | F.SIDEREAL | F.TOPOCTR].map((fl) => ({ mode, ...run(dates[mode % dates.length]!, b, fl, B.OSCU) })));
});
resetState();

save('orbit_nodes', { nodbit: [B.MEAN, B.OSCU, B.OSCU_BAR, B.FOPOINT], main, flags, bad, noTopo, sidereal });
