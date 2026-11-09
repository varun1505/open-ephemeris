/**
 * Osculating Keplerian elements from a state vector (the swe_get_orbital_elements
 * family), and the orbit's extreme distances.
 *
 * Planets are heliocentric, the Moon geocentric, the Earth is the Earth-Moon
 * barycentre. Vectors are geometric (no light time) on the ecliptic and
 * equinox of J2000, whatever flags the caller passes. That matches what
 * sweph reports. The method is the standard two-body one from any
 * celestial-mechanics text (e.g. Vallado, "Fundamentals of Astrodynamics").
 */

import { BODY } from './calc.ts';
import { meanObliquity } from './frames.ts';
import { J2000, KM_PER_AU, RAD, Vec3, add, cross, degnorm, dot, equToEcl, norm, scale, sub } from './math.ts';
import { getEngine, type EngineBody } from '../engine/index.ts';

/** Gaussian gravitational constant, radians per day. */
export const GAUSS_K = 0.01720209895;
const K2 = GAUSS_K * GAUSS_K;
/** Earth/Moon mass ratio. */
export const EARTH_MOON_RATIO = 81.30056907419062;
/** GM of Earth + Moon (km^3/s^2) as sweph uses it for the Moon's orbit. */
const GM_EM_KM = 403503.2487767971;
const MU_EM = GM_EM_KM * 86400 * 86400 / KM_PER_AU ** 3;

/**
 * Sun/planet mass ratios. Values match what sweph uses, recovered by probing
 * (they are close to DE431's). sweph uses Mercury's mass for Pluto too; we copy
 * that so the semi-major axes agree.
 */
const MASS_RATIO: Record<number, number> = {
  2: 6030155.79, 3: 408553.842, 4: 3100437.56, 5: 1047.348842, 6: 3497.904009,
  7: 22903.0747, 8: 19412.3280, 9: 6030155.79, 14: 328900.56,
};

/** Year length sweph uses to express the sidereal period, days (probed). */
const SIDEREAL_YEAR_UNIT = 365.2427273059706;

const ENGINE_BODY: Record<number, EngineBody> = {
  2: 'Mercury', 3: 'Venus', 4: 'Mars', 5: 'Jupiter', 6: 'Saturn', 7: 'Uranus',
  8: 'Neptune', 9: 'Pluto',
};

export function orbitSupported(ipl: number): boolean {
  return ipl === BODY.MOON || ipl === BODY.EARTH || ENGINE_BODY[ipl] !== undefined;
}

/** Geometric state on the J2000 ecliptic: heliocentric (Moon: geocentric). */
export function orbitState(tt: number, ipl: number): { r: Vec3; v: Vec3; mu: number } {
  const eng = getEngine();
  const eps = meanObliquity(J2000);
  const rot = (x: Vec3) => equToEcl(x, eps);
  if (ipl === BODY.MOON) {
    const m = eng.geocentricMoon(tt);
    return { r: rot(m.pos), v: rot(m.vel), mu: MU_EM };
  }
  const sun = eng.barycentric('Sun', tt);
  let pos: Vec3, vel: Vec3;
  if (ipl === BODY.EARTH) {
    const e = eng.barycentric('Earth', tt), m = eng.geocentricMoon(tt);
    const q = 1 / (1 + EARTH_MOON_RATIO);
    pos = add(e.pos, scale(m.pos, q));
    vel = add(e.vel, scale(m.vel, q));
  } else {
    const p = eng.barycentric(ENGINE_BODY[ipl]!, tt);
    pos = p.pos; vel = p.vel;
  }
  return { r: rot(sub(pos, sun.pos)), v: rot(sub(vel, sun.vel)), mu: K2 * (1 + 1 / MASS_RATIO[ipl]!) };
}

export type Elements17 = [number, number, number, number, number, number, number, number, number,
  number, number, number, number, number, number, number, number];

/** The 17 slots of swe_get_orbital_elements, from a state vector. */
export function elementsFromState(tt: number, ipl: number, r: Vec3, v: Vec3, mu: number): Elements17 {
  const h = cross(r, v);
  const rn = norm(r);
  const a = 1 / (2 / rn - dot(v, v) / mu);
  const ev = sub(scale(cross(v, h), 1 / mu), scale(r, 1 / rn));
  const e = norm(ev);
  const hn = norm(h);
  const inc = Math.acos(h[2] / hn);
  const node = Math.atan2(h[0], -h[1]);
  // Node direction and the in-plane axis 90 degrees ahead of it.
  const nx: Vec3 = [Math.cos(node), Math.sin(node), 0];
  const ny = cross(scale(h, 1 / hn), nx);
  const argPeri = Math.atan2(dot(ev, ny), dot(ev, nx));
  const u = Math.atan2(dot(r, ny), dot(r, nx));
  const nu = u - argPeri;
  const E = 2 * Math.atan(Math.sqrt((1 - e) / (1 + e)) * Math.tan(nu / 2));
  const M = E - e * Math.sin(E);

  const nodeD = degnorm(node * RAD), periD = degnorm(argPeri * RAD);
  const Md = degnorm(M * RAD);
  const lonPeri = degnorm(nodeD + periD);

  // Daily motion: Gaussian law without the planet's mass (as sweph does).
  // For the Moon sweph scales by a slightly different constant (probed).
  const n = ipl === BODY.MOON
    ? MOON_N_FACTOR * Math.sqrt(mu) * a ** -1.5 * RAD
    : GAUSS_K * a ** -1.5 * RAD;
  const sidereal = 360 / (n * SIDEREAL_YEAR_UNIT);
  // Tropical period: the sidereal rate plus general precession in longitude.
  // Coefficients fitted to sweph's output (relative error about 4e-6).
  const t = (tt - J2000) / 36525;
  const tropical = 360 / (365.228017380237 * n + 0.0139681 + 6.1e-6 * t);
  const nEarth = GAUSS_K * RAD;
  // Negative for bodies faster than the Earth (inner planets, the Moon).
  const synodic = ipl === BODY.EARTH ? 0 : 360 / (nEarth - n);
  return [
    a, e, inc * RAD, nodeD, periD, lonPeri, Md, degnorm(nu * RAD), degnorm(E * RAD), degnorm(Md + lonPeri),
    sidereal, n, tropical, synodic, tt - Md / n, a * (1 - e), a * (1 + e),
  ];
}

/** Moon daily-motion scale relative to sqrt(GM(E+M)) / a^1.5, probed. */
const MOON_N_FACTOR = 0.994739;

export function orbitalElements(tt: number, ipl: number): Elements17 {
  const { r, v, mu } = orbitState(tt, ipl);
  return elementsFromState(tt, ipl, r, v, mu);
}

// --- extreme distances ---------------------------------------------------------

interface Ellipse { P: Vec3; Q: Vec3; a: number; b: number; c: number }

/** Ellipse geometry (focus at the origin) from a state vector. */
function ellipseOf(r: Vec3, v: Vec3, mu: number): Ellipse {
  const h = cross(r, v);
  const rn = norm(r);
  const a = 1 / (2 / rn - dot(v, v) / mu);
  const ev = sub(scale(cross(v, h), 1 / mu), scale(r, 1 / rn));
  const e = norm(ev);
  const W = scale(h, 1 / norm(h));
  const P = e > 1e-14 ? scale(ev, 1 / e) : scale(r, 1 / rn);
  return { P, Q: cross(W, P), a, b: a * Math.sqrt(1 - e * e), c: a * e };
}

/** Point of an ellipse at eccentric anomaly E. */
function ellipsePoint(o: Ellipse, E: number): Vec3 {
  return add(scale(o.P, o.a * Math.cos(E) - o.c), scale(o.Q, o.b * Math.sin(E)));
}

/**
 * Smallest (sign = 1) or largest (sign = -1) distance between points of two
 * ellipses: a coarse grid over both eccentric anomalies, then a shrinking
 * pattern search around the best cell.
 */
function extremeDistance(o1: Ellipse, o2: Ellipse, sign: 1 | -1): number {
  const f = (x: number, y: number) => sign * norm(sub(ellipsePoint(o1, x), ellipsePoint(o2, y)));
  const N = 180;
  const starts: [number, number, number][] = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = 2 * Math.PI * i / N, y = 2 * Math.PI * j / N;
    starts.push([f(x, y), x, y]);
  }
  starts.sort((p, q) => p[0] - q[0]);
  let best = Infinity;
  // Refine a few of the best cells; distinct local extremes can be close.
  for (const [, x0, y0] of starts.slice(0, 6)) {
    let x = x0, y = y0, v = f(x, y), step = 2 * Math.PI / N;
    while (step > 1e-11) {
      let moved = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
        const w = f(x + dx * step, y + dy * step);
        if (w < v) { v = w; x += dx * step; y += dy * step; moved = true; break; }
      }
      if (!moved) step /= 2;
    }
    best = Math.min(best, v);
  }
  return sign * best;
}

export interface MaxMinTrue { max: number; min: number; true: number }

/** swe_orbit_max_min_true_distance on TT, heliocentric when `helio`. */
export function orbitMaxMinTrue(tt: number, ipl: number, helio: boolean): MaxMinTrue {
  if (ipl === BODY.MOON) {
    const { r, v, mu } = orbitState(tt, ipl);
    const el = elementsFromState(tt, ipl, r, v, mu);
    return { max: el[16], min: el[15], true: norm(r) };
  }
  const isSun = ipl === BODY.SUN;
  const body = isSun ? BODY.EARTH : ipl;
  const s = orbitState(tt, body);
  const el = elementsFromState(tt, body, s.r, s.v, s.mu);
  if (helio && !isSun) return { max: el[16], min: el[15], true: norm(s.r) };
  if (isSun) return { max: el[16], min: el[15], true: norm(s.r) };
  const e = orbitState(tt, BODY.EARTH);
  if (ipl === BODY.EARTH) return { max: el[15] + el[16], min: 0, true: 0 };
  const o1 = ellipseOf(s.r, s.v, s.mu), o2 = ellipseOf(e.r, e.v, e.mu);
  return { max: extremeDistance(o1, o2, -1), min: extremeDistance(o1, o2, 1), true: norm(sub(s.r, e.r)) };
}
