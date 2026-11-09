/**
 * Crossings: when does the Sun, the Moon or a planet (heliocentric) reach a
 * given longitude, and when does the Moon cross the ecliptic?
 *
 * All searches use the body's own longitude from calcTT (so every flag, the
 * sidereal zodiac and the equatorial frame work as in swe_calc), a first
 * guess from the mean motion, then Newton steps on the true speed.
 */

import { BODY, CalcError, F, calcTT } from './calc.ts';
import { degnorm } from './math.ts';
import { state } from '../state.ts';

/** Precision of the result, degrees. */
const EPS = 1e-10;
const MAX_ITER = 60;

export class CrossError extends Error {}

/** Signed difference a - b folded into [-180, 180). */
function diff(a: number, b: number): number {
  let d = (a - b) % 360;
  if (d >= 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/** Longitude and speed of a body, or a CrossError. */
function lonSpeed(tt: number, ipl: number, flags: number): [number, number] {
  let r;
  try {
    r = calcTT(tt, ipl, flags | F.SPEED);
  } catch (e) {
    if (e instanceof CalcError) throw new CrossError(e.message);
    throw e;
  }
  const [lon, , , spd] = r.data;
  if (!Number.isFinite(lon) || !Number.isFinite(spd)) throw new CrossError('open-ephemeris: date outside the ephemeris range');
  return [lon, spd];
}

/** Checks shared by every crossing search. */
function checkInputs(x: number, tt: number, flags: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(tt)) throw new CrossError('open-ephemeris: invalid crossing input');
  if ((flags & F.TOPOCTR) && !state.topo) throw new CrossError('geographic position has not been set');
  if (flags & (F.XYZ | F.RADIANS)) throw new CrossError('open-ephemeris: XYZ and RADIANS flags are not supported for crossings');
}

/** Newton search for lon(t) = x, starting at t0. */
function newton(ipl: number, x: number, t0: number, flags: number): number {
  let t = t0;
  for (let i = 0; i < MAX_ITER; i++) {
    const [lon, spd] = lonSpeed(t, ipl, flags);
    const d = diff(lon, x);
    if (Math.abs(d) < EPS) return t;
    t -= d / spd;
  }
  return t;
}

/** Next time (TT) the Sun reaches longitude x after tt. */
export function solcrossTT(x: number, tt: number, flags: number): number {
  checkInputs(x, tt, flags);
  const target = degnorm(x);
  const [lon] = lonSpeed(tt, BODY.SUN, flags);
  const t0 = tt + degnorm(target - lon) / 0.9856473;
  return newton(BODY.SUN, target, t0, flags);
}

/** Next time (TT) the Moon reaches longitude x after tt. */
export function mooncrossTT(x: number, tt: number, flags: number): number {
  checkInputs(x, tt, flags);
  const target = degnorm(x);
  const [lon] = lonSpeed(tt, BODY.MOON, flags);
  const t0 = tt + degnorm(target - lon) / 13.17639646;
  return newton(BODY.MOON, target, t0, flags);
}

/** Moon latitude at tt. */
function moonLat(tt: number, flags: number): number[] {
  try {
    return calcTT(tt, BODY.MOON, flags | F.SPEED).data;
  } catch (e) {
    if (e instanceof CalcError) throw new CrossError(e.message);
    throw e;
  }
}

/**
 * Next time (TT) the Moon crosses the ecliptic (either node) after tt.
 * Returns the time and the Moon's longitude and latitude then.
 */
export function mooncrossNodeTT(tt: number, flags: number): { tt: number; lon: number; lat: number } {
  checkInputs(0, tt, flags);
  const step = 1;
  let t = tt;
  let a = moonLat(t, flags)[1]!;
  if (!Number.isFinite(a)) throw new CrossError('open-ephemeris: date outside the ephemeris range');
  // Step forward until the latitude changes sign; nodes are ~13.6 days apart.
  for (let i = 0; i < 40; i++) {
    const b = moonLat(t + step, flags)[1]!;
    if ((a <= 0) !== (b <= 0)) break;
    a = b;
    t += step;
  }
  // Newton on latitude inside the bracket [t, t + step].
  let x = t + step / 2;
  for (let i = 0; i < MAX_ITER; i++) {
    const d = moonLat(x, flags);
    const lat = d[1]!, spd = d[4]!;
    if (Math.abs(lat) < EPS) break;
    x -= lat / spd;
  }
  const d = moonLat(x, flags);
  return { tt: x, lon: d[0]!, lat: d[1]! };
}

/** Mean heliocentric daily motion, degrees per day, by body number. */
const HELIO_MOTION: Record<number, number> = {
  2: 4.0923, 3: 1.6021, 4: 0.5240, 5: 0.0831, 6: 0.0335, 7: 0.0117, 8: 0.0060, 9: 0.0040, 14: 0.9856,
};

/** Bodies helio_cross refuses, by body number. */
export function helioCrossRefused(ipl: number): boolean {
  return ipl === BODY.SUN || ipl === BODY.MOON || (ipl >= BODY.MEAN_NODE && ipl <= BODY.OSCU_APOG) ||
    ipl === BODY.INTP_APOG || ipl === BODY.INTP_PERG || ipl === BODY.ECL_NUT;
}

/**
 * Next (dir >= 0) or previous (dir < 0) time (TT) a planet reaches
 * heliocentric longitude x. BARYCTR in the flags switches to barycentric.
 */
export function helioCrossTT(ipl: number, x: number, tt: number, flags: number, dir: number): number {
  checkInputs(x, tt, flags);
  const f = (flags & F.BARYCTR) ? flags : flags | F.HELCTR;
  const target = degnorm(x);
  const [lon, spd] = lonSpeed(tt, ipl, f);
  const n = HELIO_MOTION[ipl] ?? Math.max(Math.abs(spd), 1e-4);
  const ahead = degnorm(target - lon);
  const t0 = dir < 0 ? tt - (360 - ahead) / n : tt + ahead / n;
  // Barycentric motion of the Sun-bound planets can wobble; refine with
  // Newton and fall back to bisection if Newton jumps out of the window.
  const t = newton(ipl, target, t0, f);
  if (Math.abs(diff(lonSpeed(t, ipl, f)[0], target)) < 1e-6 && (dir < 0 ? t <= tt : t >= tt)) return t;
  return bisect(ipl, target, tt, dir, n, f);
}

/** Robust fallback: scan in steps, then bisect the bracket. */
function bisect(ipl: number, x: number, tt: number, dir: number, n: number, f: number): number {
  const sgn = dir < 0 ? -1 : 1;
  const step = sgn * Math.min(30, 10 / n);
  let t = tt;
  let a = diff(lonSpeed(t, ipl, f)[0], x);
  for (let i = 0; i < 100000; i++) {
    const t2 = t + step;
    const b = diff(lonSpeed(t2, ipl, f)[0], x);
    // A real crossing (not the 180-degree wrap) changes sign with small values.
    if ((a <= 0) !== (b <= 0) && Math.abs(a - b) < 180) {
      let lo = t, hi = t2, fa = a;
      for (let k = 0; k < 100; k++) {
        const m = (lo + hi) / 2;
        const fm = diff(lonSpeed(m, ipl, f)[0], x);
        if ((fm <= 0) === (fa <= 0)) { lo = m; fa = fm; } else hi = m;
        if (Math.abs(hi - lo) < 1e-9) break;
      }
      return (lo + hi) / 2;
    }
    t = t2; a = b;
  }
  throw new CrossError('open-ephemeris: crossing not found');
}
