/** Numeric helpers for eclipse searches: minima, roots, conjunctions. */

import { DEG, RAD, Vec3, dot, norm } from './math.ts';
import { meanObliquity } from './frames.ts';
import { bodies, type Target } from './eclipse-geom.ts';

const PHI = (Math.sqrt(5) - 1) / 2;

/** Golden-section minimum of f on [a, b]. */
export function minimize(f: (t: number) => number, a: number, b: number, tol = 1e-8): number {
  let c = b - PHI * (b - a), d = a + PHI * (b - a);
  let fc = f(c), fd = f(d);
  while (b - a > tol) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - PHI * (b - a); fc = f(c); }
    else { a = c; c = d; fc = fd; d = a + PHI * (b - a); fd = f(d); }
  }
  return (a + b) / 2;
}

/** Root of f between a and b, where f(a) and f(b) differ in sign. Bisection plus secant. */
export function root(f: (t: number) => number, a: number, b: number, tol = 1e-9): number {
  let fa = f(a), fb = f(b);
  if (fa === 0) return a;
  if (fb === 0) return b;
  for (let i = 0; i < 200 && Math.abs(b - a) > tol; i++) {
    // Secant guess, kept inside the bracket; fall back to the midpoint.
    let m = b - fb * (b - a) / (fb - fa);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (!(m > lo + 0.05 * (hi - lo) && m < hi - 0.05 * (hi - lo))) m = (a + b) / 2;
    const fm = f(m);
    if (fm === 0) return m;
    if ((fm < 0) === (fa < 0)) { a = m; fa = fm; } else { b = m; fb = fm; }
  }
  return (a + b) / 2;
}

/**
 * Find where f crosses zero going outward from t0 (where f < 0), in direction
 * dir (+1 later, -1 earlier), stepping by `step` days up to `maxSpan`.
 * Returns NaN when no crossing is found.
 */
export function crossing(f: (t: number) => number, t0: number, dir: number, step: number, maxSpan: number): number {
  let a = t0, fa = f(a);
  if (fa >= 0) return NaN;
  for (let s = step; s <= maxSpan + 1e-12; s += step) {
    const b = t0 + dir * s, fb = f(b);
    if (fb >= 0) return root(f, a, b);
    a = b; fa = fb;
  }
  return NaN;
}

/** Ecliptic longitude difference Moon minus target, degrees in [-180, 180). */
export function lonDiff(tt: number, tgt: Target): number {
  const { M, T } = bodies(tt, tgt);
  const eps = meanObliquity(tt);
  const lon = (v: Vec3) => Math.atan2(v[1] * Math.cos(eps) + v[2] * Math.sin(eps), v[0]);
  let d = (lon(M) - lon(T)) * RAD;
  d = ((d + 180) % 360 + 360) % 360 - 180;
  return d;
}

/** Geocentric angular separation Moon to target, degrees. */
export function geoSep(tt: number, tgt: Target): number {
  const { M, T } = bodies(tt, tgt);
  return Math.acos(Math.max(-1, Math.min(1, dot(M, T) / (norm(M) * norm(T))))) * RAD;
}

/**
 * Next (dir = 1) or previous (dir = -1) zero of a longitude difference f
 * (degrees, in [-180, 180), increasing with time at roughly `rate` deg/day),
 * strictly after/before tt. Secant steps from a linear first guess.
 */
export function nextZero(f: (t: number) => number, tt: number, dir: number, rate: number): number {
  const d0 = f(tt);
  // Degrees still to go until f next reaches zero in the search direction.
  let togo = dir > 0 ? -d0 : d0;
  if (togo <= 1e-9) togo += 360;
  let a = tt, fa = d0;
  let b = tt + dir * togo / rate;
  const wrap = (x: number) => ((x + 180) % 360 + 360) % 360 - 180;
  for (let i = 0; i < 30; i++) {
    const fb = f(b);
    if (Math.abs(fb) < 1e-8) return b;
    let slope = wrap(fb - fa) / (b - a);
    if (!(slope > rate / 3 && slope < rate * 3)) slope = rate;
    a = b; fa = fb;
    b = b - fb / slope;
  }
  return b;
}

/** Next or previous conjunction in ecliptic longitude of the Moon with the target. */
export function nextConjunction(tt: number, tgt: Target, dir: number): number {
  const rate = tgt.ipl === 0 && !tgt.star ? 12.19 : 13.18;
  return nextZero((t) => lonDiff(t, tgt), tt, dir, rate);
}

export { DEG };
