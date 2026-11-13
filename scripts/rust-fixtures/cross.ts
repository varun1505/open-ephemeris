import * as X from '../../src/core/cross.ts';
import { F } from '../../src/core/calc.ts';
import { state, resetState } from '../../src/state.ts';
import { save, spread } from './lib.ts';

const J2000 = 2451545;
const dates = [J2000, 2433282.4235, 2469807.5 + 0.123, 2378496.5, 2305447.9, 2816787.5, ...spread(3, J2000 - 365250 * 2.5, J2000 + 365250 * 2.5)];
const targets = [0, 90, 123.456, 180, 270, 359.999999, -45, 725.5, 1e-9];
const flagsets = [
  0, F.SIDEREAL, F.EQUATORIAL, F.J2000, F.NONUT, F.TRUEPOS, F.NOABERR, F.NOGDEFL, F.TOPOCTR, F.SPEED,
  F.SIDEREAL | F.EQUATORIAL, F.J2000 | F.SIDEREAL, F.TOPOCTR | F.EQUATORIAL | F.NONUT, F.MOSEPH, F.ICRS | F.J2000,
];

// A CrossError is { throws }; any other error is { throwsOther }.
const tryCall = <T>(f: () => T): T | { throws: string } | { throwsOther: string } => {
  try { return f(); } catch (e) {
    if (e instanceof X.CrossError) return { throws: e.message };
    return { throwsOther: e instanceof Error ? e.message : String(e) };
  }
};

resetState();
state.topo = { lon: 73.86, lat: 18.52, alt: 560 };
state.sid = { mode: 1, bits: 0, t0: 0, ayanT0: 0 };

let k = 0;
const pick = <T>(a: T[], mul: number) => a[(k * mul) % a.length]!;
const sol = targets.flatMap((x) => flagsets.map((fl) => { const tt = pick(dates, 5); k++; return { in: [x, tt, fl], out: tryCall(() => X.solcrossTT(x, tt, fl)) }; }));
const moon = targets.flatMap((x) => flagsets.map((fl) => { const tt = pick(dates, 5); k++; return { in: [x, tt, fl], out: tryCall(() => X.mooncrossTT(x, tt, fl)) }; }));
const node = dates.flatMap((tt) => [0, 3.3, 9.7, 14.1].flatMap((off, i) => {
  const fl = flagsets[(k++) % flagsets.length]!;
  return [fl, i === 0 ? 0 : F.SIDEREAL].map((f2) => ({
    in: [tt + off, f2],
    out: tryCall(() => { const r = X.mooncrossNodeTT(tt + off, f2); return [r.tt, r.lon, r.lat]; }),
  }));
}));

// Heliocentric and barycentric crossings, both directions. Bodies the API
// refuses (Sun, Moon, mean node and apogee) are included: the core still has
// to agree. The true node (11), the osculating apogee (13) and the interpolated
// apogee and perigee (21, 22) are left out: their longitude swings back and
// forth, so Newton hops between several roots and the last bits of the speed
// decide where it ends.
const helioBodies = [2, 3, 4, 5, 6, 7, 8, 9, 14, 0, 1, 10, 12, 40, 44, 48, 55];
const helioFlags = [0, F.BARYCTR, F.SIDEREAL, F.EQUATORIAL, F.J2000, F.NONUT, F.TRUEPOS, F.HELCTR, F.BARYCTR | F.SIDEREAL, F.TOPOCTR];
const helio = helioBodies.flatMap((b) => [1, -1, 0].flatMap((dir) => [0, 1, 2].map(() => {
  const x = pick(targets, 1), tt = pick(dates, 5), fl = pick(helioFlags, 3);
  k++;
  return { in: [b, x, tt, fl, dir], out: tryCall(() => X.helioCrossTT(b, x, tt, fl, dir)) };
})));
// The Sun about the barycentre wobbles: Newton can fail and bisection takes over.
const wobble = [0, 2, 5].flatMap((b) => targets.slice(0, 6).flatMap((x, i) => [1, -1].map((dir) => {
  const tt = dates[i % 4]!;
  return { in: [b, x, tt, F.BARYCTR, dir], out: tryCall(() => X.helioCrossTT(b, x, tt, F.BARYCTR, dir)) };
})));

// Failure paths.
const each = (x: number, tt: number, fl: number) => ({
  in: [x, tt, fl],
  sol: tryCall(() => X.solcrossTT(x, tt, fl)),
  moon: tryCall(() => X.mooncrossTT(x, tt, fl)),
  node: tryCall(() => { const r = X.mooncrossNodeTT(tt, fl); return [r.tt, r.lon, r.lat]; }),
  helio: tryCall(() => X.helioCrossTT(4, x, tt, fl, 1)),
  helioBack: tryCall(() => X.helioCrossTT(4, x, tt, fl, -1)),
});
const bad = [
  each(NaN, J2000, 0), each(Infinity, J2000, 0), each(10, NaN, 0), each(10, -Infinity, 0),
  each(10, J2000, F.XYZ), each(10, J2000, F.RADIANS), each(10, J2000, F.XYZ | F.RADIANS | F.TOPOCTR),
  each(10, J2000 + 365250 * 3.2, 0), each(10, J2000 - 365250 * 3.2, 0),
  each(10, J2000, F.HELCTR), each(10, J2000, F.BARYCTR),
];
const badBodies = [-1, 15, 17, 20, 23, 999, 9999, 10001].flatMap((b) => [1, -1].map((dir) =>
  ({ in: [b, 100, J2000, 0, dir], out: tryCall(() => X.helioCrossTT(b, 100, J2000, 0, dir)) })));

state.topo = null;
const noTopo = [each(10, J2000, F.TOPOCTR), each(10, J2000, 0)];
state.topo = { lon: -122.4, lat: -47.3, alt: 3000 };
// An invalid sidereal mode is not a CrossError.
state.sid = { mode: 99, bits: 0, t0: 0, ayanT0: 0 };
const badSidereal = [each(10, J2000, F.SIDEREAL)];
state.sid = { mode: 255, bits: 0, t0: 2415020.5, ayanT0: 22.5 };
const userSidereal = [each(10, J2000, F.SIDEREAL), each(200, 2433282.4235, F.SIDEREAL | F.TOPOCTR)];
resetState();

const refused = [-2, -1, 0, 1, 2, 5, 9, 10, 11, 12, 13, 14, 15, 20, 21, 22, 23, 40].map((b) => [b, X.helioCrossRefused(b)]);

save('cross', { sol, moon, node, helio, wobble, bad, badBodies, noTopo, badSidereal, userSidereal, refused });
