import * as O from '../../src/core/orbit.ts';
import type { Vec3 } from '../../src/core/math.ts';
import { resetState } from '../../src/state.ts';
import { save, spread } from './lib.ts';

const J2000 = 2451545;
const dates = [J2000, 2433282.4235, 2469807.5 + 0.123, 2378496.5, 2305447.9, 2816787.5, ...spread(4, J2000 - 365250 * 2.9, J2000 + 365250 * 2.9)];
const supportedBodies = [1, 2, 3, 4, 5, 6, 7, 8, 9, 14];
const allBodies = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 21, 22, 23, 40, 55, 9999, 10001];

// Anything thrown, Error or not (astronomy-engine throws strings), becomes { throws }.
const tryCall = <T>(f: () => T): T | { throws: string } => {
  try { return f(); } catch (e) { return { throws: e instanceof Error ? e.message : String(e) }; }
};

resetState();

const supported = allBodies.map((b) => [b, O.orbitSupported(b)]);
const states = supportedBodies.flatMap((b) => dates.map((tt) => {
  const s = O.orbitState(tt, b);
  return { in: [tt, b], out: [...s.r, ...s.v, s.mu] };
}));
const elements = supportedBodies.flatMap((b) => dates.map((tt) => ({ in: [tt, b], out: O.orbitalElements(tt, b) })));

// Hand-made states: circular, eccentric, inclined, retrograde, equatorial, parabolic and hyperbolic.
const K2 = O.GAUSS_K * O.GAUSS_K;
const synthetic: { r: Vec3; v: Vec3; mu: number }[] = [
  { r: [1, 0, 0], v: [0, O.GAUSS_K, 0], mu: K2 },
  { r: [1, 0, 0], v: [0, O.GAUSS_K * 0.8, 0.003], mu: K2 },
  { r: [0.3, -0.9, 0.2], v: [0.015, 0.004, -0.002], mu: K2 * 1.001 },
  { r: [-2.1, 1.3, -0.4], v: [0.004, 0.009, 0.001], mu: K2 },
  { r: [5, 1, 0.1], v: [0.001, -0.007, 0.0005], mu: K2 * 1.00095 },
  { r: [1, 0, 0], v: [0, O.GAUSS_K * Math.SQRT2, 0], mu: K2 },
  { r: [1, 0, 0], v: [0, O.GAUSS_K * 2, 0.001], mu: K2 },
  { r: [0, 0, 1], v: [0.01, 0, 0], mu: K2 },
  { r: [0.0025, 0.0003, -0.0001], v: [-0.00005, 0.0006, 0.00005], mu: 8.997011e-10 },
  { r: [1, 2, 3], v: [1, 2, 3], mu: K2 },
  { r: [0, 0, 0], v: [0, 0, 0], mu: K2 },
];
const fromState = synthetic.flatMap((s, i) => [1, 4, 14].map((b) => {
  const tt = dates[i % dates.length]!;
  return { in: [tt, b, ...s.r, ...s.v, s.mu], out: O.elementsFromState(tt, b, s.r, s.v, s.mu) };
}));

const mm = (x: O.MaxMinTrue) => [x.max, x.min, x.true];
const maxMin = [0, ...supportedBodies].flatMap((b) => [false, true].flatMap((helio) => dates.slice(0, 5).map((tt) =>
  ({ in: [tt, b, helio ? 1 : 0], out: mm(O.orbitMaxMinTrue(tt, b, helio)) }))));

// Unsupported bodies throw. So does a time that is not a number.
const errors = [0, -1, 10, 13, 15, 21, 40, 10001].map((b) => ({
  in: [J2000, b],
  state: tryCall(() => { const s = O.orbitState(J2000, b); return [...s.r, ...s.v, s.mu]; }),
  elements: tryCall(() => O.orbitalElements(J2000, b)),
  maxMin: tryCall(() => mm(O.orbitMaxMinTrue(J2000, b, false))),
  maxMinHelio: tryCall(() => mm(O.orbitMaxMinTrue(J2000, b, true))),
}));
// Dates far outside the engine's range (like 1e9) are left out: the engine's
// TT-to-UT loop can run forever there.
const badDates = [NaN, Infinity, J2000 + 365250 * 3.2, J2000 - 365250 * 3.2].flatMap((tt) => [1, 4, 14].map((b) => ({ in: [tt, b], out: tryCall(() => O.orbitalElements(tt, b)) })));

save('orbit', {
  consts: { GAUSS_K: O.GAUSS_K, EARTH_MOON_RATIO: O.EARTH_MOON_RATIO },
  supported, states, elements, fromState, maxMin, errors, badDates,
});
