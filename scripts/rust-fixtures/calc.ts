import * as C from '../../src/core/calc.ts';
import * as A from '../../src/core/ayanamsa.ts';
import { state, resetState } from '../../src/state.ts';
import { save, spread } from './lib.ts';
import type { Vec3 } from '../../src/core/math.ts';

const F = C.F;
const J2000 = 2451545;
const S = F.SPEED;
const dates = [J2000, 2433282.4235, 2469807.5 + 0.123, 2378496.5, 2305447.9, 2816787.5];
const bodies = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 21, 22, 40, 41, 42, 44, 47, 48, 49, 50, 51, 52, 53, 54];
const badBodies = [-2, 15, 20, 23, 39, 55, 60, 999, 1000, 9001, 9999, 10001, 10433, 110000, 1e6];
const flagsets = [
  0, S, S | F.SIDEREAL, S | F.EQUATORIAL, S | F.J2000, S | F.NONUT, S | F.TRUEPOS, S | F.NOABERR, S | F.NOGDEFL,
  S | F.TOPOCTR, S | F.EQUATORIAL | F.SIDEREAL, S | F.J2000 | F.SIDEREAL, S | F.MOSEPH, S | F.ICRS | F.J2000,
  S | F.HELCTR, S | F.BARYCTR, S | F.XYZ, S | F.XYZ | F.EQUATORIAL, S | F.RADIANS, F.SPEED3, S | F.JPLEPH | F.MOSEPH,
  S | F.HELCTR | F.J2000 | F.XYZ, S | F.TOPOCTR | F.EQUATORIAL | F.NONUT, S | F.SIDEREAL | F.XYZ, S | F.SIDEREAL | F.RADIANS | F.TOPOCTR,
  F.XYZ | F.RADIANS | S, S | F.BARYCTR | F.TRUEPOS | F.ICRS,
];

const r = (x: C.CalcResult) => ({ flag: x.flag, error: x.error, data: x.data });
const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: (e as Error).message }; } };

resetState();
state.topo = { lon: 73.86, lat: 18.52, alt: 560 };
state.sid = { mode: 1, bits: 0, t0: 0, ayanT0: 0 };

// Every body with every flag set, on a rotating date so the file stays small.
let k = 0;
const main = bodies.flatMap((b) => flagsets.map((fl) => { const tt = dates[k++ % dates.length]!; return { in: [tt, b, fl], out: r(C.calcSafe(tt, b, fl)) }; }));
const far = [0, 1, 2, 5, 9, 11, 13, 21].flatMap((b) => spread(6, J2000 - 365250 * 2.9, J2000 + 365250 * 2.9).map((tt) => ({ in: [tt, b, S], out: r(C.calcSafe(tt, b, S)) })));
const bad = badBodies.flatMap((b) => [0, S | F.TOPOCTR].map((fl) => ({ in: [J2000, b, fl], out: r(C.calcSafe(J2000, b, fl)) })));
const normalise = [...flagsets, 7, 3, 5, 6, 1 << 20, -1, 0x7fffffff].map((fl) => [fl, C.normaliseFlags(fl)]);
const meanNode = dates.map((tt) => [tt, C.meanNodeLon(tt)]);
const observer = dates.flatMap((tt) => [0, F.BARYCTR, F.HELCTR, F.TOPOCTR].map((fl) => { const o = C.observerState(tt, fl); return { in: [tt, fl], out: [...o.pos, ...o.vel] }; }));
const custom = flagsets.map((fl, i) => {
  const tt = dates[i % dates.length]!;
  const src = (t: number, f: number): Vec3 => [1.5 + 0.01 * (t - tt), -0.7 + 0.002 * (t - tt), 0.3 + (f & F.NOABERR ? 0.1 : 0)];
  return { in: [tt, fl], out: r(C.calcCustomTT(tt, fl, src)) };
});
const pctr = [[0, 4], [1, 14], [14, 1], [4, 4], [5, 0], [9, 3], [3, 9], [10, 4], [4, 10], [4, 15], [77, 4], [2, 1]].flatMap(([ipl, ctr]) =>
  [0, S, S | F.NOGDEFL, S | F.HELCTR | F.EQUATORIAL, S | F.TOPOCTR | F.XYZ].map((fl, i) => { const tt = dates[i]!; return { in: [tt, ipl, ctr, fl], out: r(C.calcPctrSafe(tt, ipl!, ctr!, fl)) }; }));

// Without set_topo, a topocentric request fails, except for nodes and apogees.
state.topo = null;
const noTopo = [0, 1, 10, 11, 12, 13, 21, 22, 40, -1].map((b) => ({ in: [J2000, b, S | F.TOPOCTR], out: r(C.calcSafe(J2000, b, S | F.TOPOCTR)) }));
const observerNoTopo = (() => { const o = C.observerState(J2000, F.TOPOCTR); return [...o.pos, ...o.vel]; })();
state.topo = { lon: -122.4, lat: -47.3, alt: 3000 };

// Every sidereal mode, with and without the ECL_T0 option.
const modes: number[] = [];
for (let m = 0; m < 47; m++) modes.push(m);
const sidereal = [...modes, 255, 47, 99].flatMap((mode) => [0, 256].map((bits, j) => {
  state.sid = { mode, bits, t0: 2415020.5, ayanT0: 22.5 };
  const tt = dates[(mode + j) % dates.length]!;
  return {
    mode, bits, tt,
    valid: A.isValidMode(mode), name: A.ayanamsaName(mode),
    mean: tryCall(() => A.ayanamsaMean(tt)), epoch: tryCall(() => { const e = A.siderealEpoch(tt); return e ? [e.t0, e.ayaT0] : null; }),
    sun: tryCall(() => r(C.calcSafe(tt, 0, S | F.SIDEREAL))),
    moonEq: tryCall(() => r(C.calcSafe(tt, 1, S | F.SIDEREAL | F.EQUATORIAL))),
    node: tryCall(() => r(C.calcSafe(tt, 11, S | F.SIDEREAL | F.J2000))),
    marsXyz: tryCall(() => r(C.calcSafe(tt, 4, F.SIDEREAL | F.XYZ | F.TOPOCTR))),
  };
}));
const equinox = dates.flatMap((tt) => [J2000, 2415020.5, 1684532.5].map((t0) => [tt, t0, A.equinoxLongitudeInEclipticOf(tt, t0)]));
resetState();

save('calc', { main, far, bad, normalise, meanNode, observer, custom, pctr, noTopo, observerNoTopo, sidereal, equinox });
