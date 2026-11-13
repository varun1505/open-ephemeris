/** Fixtures for crates/open-ephemeris/tests/eclipse_search.rs. Run: npx vite-node scripts/rust-fixtures/eclipse_search.ts */
import { save, spread } from './lib.ts';
import * as S from '../../src/core/eclipse-search.ts';
import { utToTt } from '../../src/core/time.ts';
import { ECLIPSES, TARGETS, spec } from './eclipse_targets.ts';

const J2000 = 2451545;

/** Test functions, by number. The Rust test has the same list. */
export const FUNCS: ((t: number) => number)[] = [
  (t) => (t - 1.3) * (t - 1.3),
  (t) => Math.cos(t),
  (t) => Math.abs(t - 0.2),
  (t) => t * t * t * t - t,
  (t) => t * t * t - 2,
  (t) => 3 * t - 1.5,
  (t) => (t - 5) * (t - 5) - 0.0123,
  (t) => Math.exp(t) - 3,
  (t) => t,
  (t) => -1,
  (t) => NaN,
  (t) => (t < 0.4 ? -1 : 1),
];
const wrap = (x: number) => ((x + 180) % 360 + 360) % 360 - 180;
/** Longitude-difference style functions for nextZero, by number. */
export const ZFUNCS: ((t: number) => number)[] = [
  (t) => wrap(12.19 * (t - 100.3)),
  (t) => wrap(12.19 * (t - 100.3) + 6 * Math.sin(t / 4)),
  (t) => wrap(13.18 * t + 20 * Math.sin(t)),
  (t) => wrap(40 * t),
  (t) => 5,
];

// [func, a, b, tol, result]
const minimize: number[][] = [];
for (const [fi, a, b] of [[0, 0, 3], [0, -10, 1], [0, 1.3, 2], [1, 2, 4], [1, 0, 7], [2, -1, 1], [2, 0.2, 0.2], [3, 0, 1], [3, 1, 0], [9, 0, 1], [10, 0, 1]] as const)
  for (const tol of [1e-8, 1e-9, 1e-3, 0]) {
    if (tol === 0 && a !== b) continue; // tolerance 0 only ends on an empty interval
    minimize.push([fi, a, b, tol, S.minimize(FUNCS[fi]!, a, b, tol)]);
  }
minimize.push([0, 0, 3, -1, S.minimize(FUNCS[0]!, 0, 3)]);

// [func, a, b, tol, result]. Includes reversed brackets, a root at an end, and no sign change.
const root: number[][] = [];
for (const [fi, a, b] of [[4, 0, 2], [4, 2, 0], [4, 1, 1.3], [5, 0, 1], [5, 0.5, 1], [5, 0, 0.5], [5, -100, 1000], [7, 0, 5], [7, -50, 2],
  [1, 1, 2], [8, -1, 1], [8, -3, 1], [9, 0, 1], [10, 0, 1], [11, 0, 1], [6, 4, 5], [6, 5, 6], [4, 2, 3]] as const)
  for (const tol of [1e-9, 1e-12, 1e-3]) root.push([fi, a, b, tol, S.root(FUNCS[fi]!, a, b, tol)]);
root.push([4, 0, 2, -1, S.root(FUNCS[4]!, 0, 2)]);

// [func, t0, dir, step, maxSpan, result]
const crossing: number[][] = [];
for (const [fi, t0, dir, step, span] of [
  [6, 5, 1, 0.02, 0.6], [6, 5, -1, 0.02, 0.6], [6, 5, 1, 0.01, 0.3], [6, 5.05, -1, 0.002, 0.3], [6, 5, 1, 0.02, 0.1], [6, 5, 1, 0.02, 0.12],
  [6, 5, 1, 0.3, 0.6], [6, 5, 1, 0.7, 0.6], [6, 6, 1, 0.02, 0.6], [6, 5.1109053650640942, -1, 0.02, 0.6],
  [5, 0, 1, 0.1, 0.5], [5, 0, 1, 0.1, 0.4], [5, 0, -1, 0.1, 5], [9, 0, 1, 0.02, 0.6], [10, 0, 1, 0.02, 0.6], [1, 2, 1, 0.5, 10], [1, 2, -1, 0.05, 10],
  [11, 0, 1, 0.02, 0.6], [5, 0, 1, 0, 0],
] as const) {
  if (step === 0) continue; // a zero step never ends
  crossing.push([fi, t0, dir, step, span, S.crossing(FUNCS[fi]!, t0, dir, step, span)]);
}

// [func, tt, dir, rate, result]
const nextZero: number[][] = [];
for (const [zi, rate] of [[0, 12.19], [1, 12.19], [2, 13.18], [3, 12.19], [4, 12.19], [0, 13.18]] as const)
  for (const tt of [0, 100.3, 100.3 + 1e-11, 100.3 - 1e-11, 113.7, 250.123, -40.5]) for (const dir of [1, -1])
    nextZero.push([zi, tt, dir, rate, S.nextZero(ZFUNCS[zi]!, tt, dir, rate)]);

// lonDiff and geoSep: every target at a rotating date.
const dates = [...ECLIPSES.flatMap(([, ut]) => [utToTt(ut), utToTt(ut) - 6.3]), J2000, ...spread(6, J2000 - 365250 * 2.5, J2000 + 365250 * 2.5)];
const angles: number[][] = [];
dates.forEach((tt, i) => {
  for (const ti of [0, 1 + (i % (TARGETS.length - 1)), 1 + ((i * 5 + 3) % (TARGETS.length - 1))])
    angles.push([tt, ti, S.lonDiff(tt, TARGETS[ti]!), S.geoSep(tt, TARGETS[ti]!)]);
});

// Conjunctions: [tt, target, dir, result], then chains of consecutive ones.
const conj: number[][] = [];
dates.forEach((tt, i) => {
  for (const ti of [0, 1 + (i % (TARGETS.length - 1))]) for (const dir of [1, -1]) conj.push([tt, ti, dir, S.nextConjunction(tt, TARGETS[ti]!, dir)]);
});
// Starting exactly at a conjunction gives the next one, not the same one.
const tc0 = S.nextConjunction(dates[0]! - 5, TARGETS[0]!, 1);
for (const dir of [1, -1]) conj.push([tc0, 0, dir, S.nextConjunction(tc0, TARGETS[0]!, dir)]);
const chains = [[0, 1, J2000], [0, -1, J2000], [3, 1, 2455000.5], [5, -1, 2440000.5], [12, 1, 2457800.5], [13, -1, 2457800.5], [14, 1, 2415020.5], [9, 1, 2460000.5]]
  .map(([ti, dir, start]) => {
    const out: number[] = [];
    let tt = start!;
    for (let i = 0; i < 14; i++) { const tc = S.nextConjunction(tt, TARGETS[ti!]!, dir!); out.push(tc); tt = tc + dir! * 0.5; }
    return { ti, dir, start, out };
  });

const tryCall = (f: () => unknown) => { try { f(); return null; } catch (e) { return (e as Error).message; } };
const bad = { ipl: 15, star: null, radius: 0 };
const errors = {
  lonDiff: tryCall(() => S.lonDiff(J2000, bad)),
  geoSep: tryCall(() => S.geoSep(J2000, bad)),
  nextConjunction: tryCall(() => S.nextConjunction(J2000, bad, 1)),
};

save('eclipse_search', { DEG: S.DEG, targets: TARGETS.map(spec), minimize, root, crossing, nextZero, angles, conj, chains, errors });
