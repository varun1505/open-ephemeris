/**
 * Apparent place corrections: light time, gravitational light deflection by
 * the Sun, and relativistic aberration. Standard formulas from the
 * Explanatory Supplement to the Astronomical Almanac (3rd ed., ch. 7).
 */

import { C_AUDAY, Vec3, add, dot, norm, scale, sub, unit } from './math.ts';

/** 2 GM_sun / c^2 in AU. */
const SUN_SCHWARZSCHILD_AU = 1.97412574336e-8;

/**
 * Deflect the direction p (observer to body, unit vector) for a body at
 * heliocentric position q, seen by an observer at heliocentric position e.
 * Returns a new unit vector.
 */
export function deflect(p: Vec3, q: Vec3, e: Vec3): Vec3 {
  const em = norm(e);
  const eu = scale(e, 1 / em);
  const qu = unit(q);
  const qe = dot(qu, eu);
  // Rays that pass behind the Sun are not deflected sensibly; skip them.
  if (1 + qe < 1e-10) return p;
  const g = SUN_SCHWARZSCHILD_AU / em;
  const pq = dot(p, qu), ep = dot(eu, p);
  const d = add(p, scale(sub(scale(eu, pq), scale(qu, ep)), g / (1 + qe)));
  return unit(d);
}

/**
 * Relativistic aberration of the unit direction p for an observer moving with
 * barycentric velocity v (AU/day). Returns a unit vector.
 */
export function aberrate(p: Vec3, v: Vec3): Vec3 {
  const V = scale(v, 1 / C_AUDAY);
  const v2 = dot(V, V);
  const binv = Math.sqrt(1 - v2);
  const pv = dot(p, V);
  const f1 = pv;
  const f2 = 1 + f1 / (1 + binv);
  const r = scale(add(scale(p, binv), scale(V, f2)), 1 / (1 + f1));
  return unit(r);
}

export interface LightTimeResult {
  /** Body position (barycentric) at the retarded time. */
  pos: Vec3;
  /** Light time in days. */
  tau: number;
}

/**
 * Iterate the light-time equation: find the position of a body at t - tau
 * such that its distance to the observer at t equals c * tau.
 */
export function lightTime(posAt: (tt: number) => Vec3, observer: Vec3, tt: number): LightTimeResult {
  let tau = 0;
  let pos = posAt(tt);
  for (let i = 0; i < 4; i++) {
    const next = norm(sub(pos, observer)) / C_AUDAY;
    // 1e-9 day is 0.1 ms: far below any position effect.
    if (Math.abs(next - tau) < 1e-9) { tau = next; break; }
    tau = next;
    pos = posAt(tt - tau);
  }
  return { pos, tau };
}
