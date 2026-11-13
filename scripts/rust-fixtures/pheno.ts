import * as P from '../../src/core/pheno.ts';
import { F } from '../../src/core/calc.ts';
import { state, resetState } from '../../src/state.ts';
import { save, spread } from './lib.ts';

const J2000 = 2451545;
const dates = [
  J2000, 2433282.4235, 2469807.5 + 0.123, 2378496.5, 2305447.9, 2816787.5,
  // New Moon of 2000 Jan 6 and the hours around it (thin crescent law).
  2451550.26, 2451550.0, 2451551.2, 2451549.1,
  // Venus near inferior conjunction (2004 Jun 8 transit): large phase angles.
  2453164.85, 2453163.0, 2453168.0, 2453150.0,
  // Neptune's brightening: before 1980, between 1980 and 2000.
  2440000.5, 2447000.5,
  ...spread(8, J2000 - 20000, J2000 + 20000),
  ...spread(4, J2000 - 365250 * 2.9, J2000 + 365250 * 2.9),
];
const bodies = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const flagsets = [
  0, F.TRUEPOS, F.J2000, F.NONUT, F.NOGDEFL, F.NOABERR, F.TOPOCTR, F.JPLEPH, F.MOSEPH, F.SWIEPH,
  F.TOPOCTR | F.TRUEPOS, F.TOPOCTR | F.NOABERR | F.NOGDEFL, F.JPLEPH | F.MOSEPH | F.J2000,
  F.SPEED | F.SIDEREAL | F.HELCTR | F.XYZ | F.RADIANS | F.EQUATORIAL | F.BARYCTR | F.ICRS, -1, 0x7fffffff,
];

const r = (x: P.PhenoResult) => ({ flag: x.flag, error: x.error, data: x.data });
const tryCall = <T>(f: () => T): T | { throws: string } => {
  try { return f(); } catch (e) { return { throws: e instanceof Error ? e.message : String(e) }; }
};
const run = (tt: number, ipl: number, fl: number) => ({ in: [tt, ipl, fl], out: tryCall(() => r(P.phenoTT(tt, ipl, fl))) });

resetState();
state.topo = { lon: 73.86, lat: 18.52, alt: 560 };
state.sid = { mode: 1, bits: 0, t0: 0, ayanT0: 0 };

// Every body on every date, geocentric.
const main = bodies.flatMap((b) => dates.map((tt) => run(tt, b, 0)));
// Every body with every flag set, on rotating dates.
let k = 0;
const flags = bodies.flatMap((b) => flagsets.map((fl) => run(dates[(k++ * 7) % dates.length]!, b, fl)));
const bad = [-2, -1, 15, 17, 20, 21, 22, 23, 40, 48, 55, 999, 9999, 10001].flatMap((b) => [0, F.TOPOCTR].map((fl) => run(J2000, b, fl)));
// Times that are not numbers, and dates just outside the engine's range.
// (Dates far outside it, like 1e9, can make the engine's TT-to-UT loop run
// forever, so the magnitude branches for phase angles the Earth never sees
// (Mars beyond 50 degrees, Jupiter beyond 12, Saturn beyond 6.5) are not covered.)
const badDates = [NaN, Infinity, J2000 + 365250 * 3.2, J2000 - 365250 * 3.2].flatMap((tt) => [0, 1, 4, 5, 6, 10, 14].map((b) => run(tt, b, 0)));

state.topo = null;
const noTopo = [0, 1, 4, 10, 14, 15].flatMap((b) => [F.TOPOCTR, 0].map((fl) => run(J2000, b, fl)));
resetState();

const phenoFlag = [...flagsets, 1, 2, 3, 4, 5, 6, 7, 1 << 20, F.JPLEPH | F.SWIEPH | F.TOPOCTR].map((fl) => [fl, P.phenoFlag(fl)]);
const radius = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14, 15, 40].map((b) => [b, P.BODY_RADIUS_KM[b] ?? null]);

save('pheno', { main, flags, bad, badDates, noTopo, phenoFlag, radius });
