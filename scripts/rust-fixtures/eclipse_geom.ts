/** Fixtures for crates/open-ephemeris/tests/eclipse_geom.rs. Run: npx vite-node scripts/rust-fixtures/eclipse_geom.ts */
import { save, spread } from './lib.ts';
import * as G from '../../src/core/eclipse-geom.ts';
import { scale } from '../../src/core/math.ts';
import { ECLIPSES, TARGETS, spec } from './eclipse_targets.ts';

const J2000 = 2451545;
const GEOS: number[][] = [
  [0, 0, 0], [73.86, 18.52, 560], [-104.1, 25.3, 1200], [10.0, 48.5, 300], [-87.6, 36.9],
  [0, 90, 0], [120, -89.9, 2800], [179.9, -45, 0], [-179.9, 66.6, 8848],
];

// Dates: around each eclipse, plus dates with no eclipse, near and far.
const dates: number[] = [];
for (const [, ut] of ECLIPSES) for (const off of [0, -0.07, 0.11, 0.2, -3.4]) dates.push(G.utToTt(ut) + off);
dates.push(J2000, J2000 + 0.03125, J2000 - 1 / 64, ...spread(8, J2000 - 365250 * 2.5, J2000 + 365250 * 2.5));

let k = 0;
const one = (tt: number, ti: number) => {
  const tgt = TARGETS[ti]!;
  const b = G.bodies(tt, tgt);
  const sh = G.shadow(tt, tgt);
  const hit = G.axisHit(sh);
  const Q = hit ? hit.Q : scale(sh.P, G.EARTH_A / sh.rho);
  const views = [0, 1].map(() => {
    const geo = GEOS[k++ % GEOS.length]!;
    const v = G.localView(tt, geo, tgt);
    return { geo, v: [...v.m, ...v.t, v.rm, v.rt, v.sep], azalt: [...G.azAlt(tt, geo, v.t), ...G.azAlt(tt, geo, v.m)], obs: G.observerVec(tt, geo) };
  });
  return {
    tt, ti,
    bodies: [...b.M, ...b.T],
    shadow: [...sh.u, ...sh.M, sh.x, ...sh.P, sh.rho, sh.D, sh.rT],
    radii: [G.umbraR(sh, sh.x), G.umbraR(sh, 0.37 * sh.x), G.penumbraR(sh, sh.x), G.penumbraR(sh, -1000)],
    hit: hit ? [...hit.Q, hit.s] : null,
    core: G.coreShadow(sh),
    lonlat: G.surfaceLonLat(tt, Q),
    gast: G.gastTT(tt),
    views,
  };
};

// The Sun at every date; one other target per date, in rotation.
const cases = dates.flatMap((tt, i) => [one(tt, 0), one(tt, 1 + (i % (TARGETS.length - 1)))]);
// Every target at one eclipse date.
const all = TARGETS.map((_, ti) => one(G.utToTt(ECLIPSES[2]![1]), ti));

// surfaceLonLat on its own: points all over the sphere, including the poles and the date line.
const lonlat: number[][] = [];
for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0.5, -0.6, 0.62], [-0.7, 1e-9, -0.71], [-0.7, -1e-9, 0.2]]) {
  const Qs: [number, number, number] = [x! * G.EARTH_A, y! * G.EARTH_A, z! * G.EARTH_A];
  for (const tt of [J2000, dates[3]!]) lonlat.push([tt, ...Qs, ...G.surfaceLonLat(tt, Qs)]);
}

// coveredFraction: every branch.
const covered: number[][] = [];
for (const r1 of [0, -1, 0.25, 0.2667, 1]) for (const r2 of [0.2, 0.2667, 0.28, 2])
  for (const d of [0, 1e-9, 0.01, 0.05, Math.abs(r1 - r2), 0.3, 0.5, r1 + r2, 0.6, 3.5]) covered.push([r1, r2, d, G.coveredFraction(r1, r2, d)]);

// Errors: a body calc cannot do.
const tryCall = (f: () => unknown) => { try { f(); return null; } catch (e) { return (e as Error).message; } };
const bad = { ipl: 15, star: null, radius: 0 };
const errors = {
  bodies: tryCall(() => G.bodies(J2000, bad)),
  shadow: tryCall(() => G.shadow(J2000, bad)),
  localView: tryCall(() => G.localView(J2000, [0, 0, 0], bad)),
};

// The cache: results must not change when it is cleared, overflows, or the engine is replaced.
// The Rust test recomputes these after doing each of those things.
const cache = [J2000 + 10.123, G.utToTt(ECLIPSES[0]![1])].map((tt) => {
  const b = G.bodies(tt, TARGETS[3]!);
  return [tt, ...b.M, ...b.T];
});

save('eclipse_geom', {
  constants: { R_SUN: G.R_SUN, R_MOON: G.R_MOON, EARTH_A: G.EARTH_A, EARTH_F: G.EARTH_F, SUN_TARGET: spec(G.SUN_TARGET) },
  radius: [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14, 15, 40].map((i) => [i, G.PLANET_RADIUS[i] ?? null]),
  targets: TARGETS.map(spec),
  cases, all, lonlat, covered, errors, cache,
});
