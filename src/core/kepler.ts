/** Two-body motion: state propagation, and elliptic elements to a position. */

import { DEG, type Vec3 } from './math.ts';

/** Gaussian gravitational constant squared: GM_sun in AU^3/day^2. */
export const MU_SUN = 0.01720209895 ** 2;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Propagate an elliptic state (r0, v0) by dt days under central mass mu,
 * with f and g functions; robust for near-circular orbits.
 */
export function propagate(r0: Vec3, v0: Vec3, dt: number, mu = MU_SUN): { r: Vec3; v: Vec3 } {
  const r0m = Math.sqrt(dot(r0, r0));
  const a = 1 / (2 / r0m - dot(v0, v0) / mu);
  const n = Math.sqrt(mu / (a * a * a));
  const sigma = dot(r0, v0) / Math.sqrt(mu * a);
  const c0 = 1 - r0m / a;
  // Solve n dt = dE - c0 sin dE + sigma (1 - cos dE) for the change in eccentric anomaly.
  const M = n * dt;
  let dE = M;
  for (let i = 0; i < 50; i++) {
    const s = Math.sin(dE), c = Math.cos(dE);
    const f = dE - c0 * s + sigma * (1 - c) - M;
    const fp = 1 - c0 * c + sigma * s;
    const step = f / fp;
    dE -= step;
    if (Math.abs(step) < 1e-15) break;
  }
  const s = Math.sin(dE), c = Math.cos(dE);
  const f = 1 - (a / r0m) * (1 - c);
  const g = dt - (dE - s) / n;
  const r: Vec3 = [f * r0[0] + g * v0[0], f * r0[1] + g * v0[1], f * r0[2] + g * v0[2]];
  const rm = Math.sqrt(dot(r, r));
  const fd = -Math.sqrt(mu * a) * s / (rm * r0m);
  const gd = 1 - (a / rm) * (1 - c);
  const v: Vec3 = [fd * r0[0] + gd * v0[0], fd * r0[1] + gd * v0[1], fd * r0[2] + gd * v0[2]];
  return { r, v };
}

/** Solve Kepler's equation E - e sin E = M (radians) for E, 0 <= e < 1. */
export function solveKepler(M: number, e: number): number {
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 50; i++) {
    const step = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= step;
    if (Math.abs(step) < 1e-15) break;
  }
  return E;
}

/**
 * Heliocentric position (AU) from elliptic elements, in the frame the
 * angles are referred to. Angles in degrees: inclination i, longitude of
 * the ascending node node, argument of perihelion w, mean anomaly M.
 */
export function ellipticPosition(a: number, e: number, i: number, node: number, w: number, M: number): Vec3 {
  const E = solveKepler((M % 360) * DEG, e);
  // Position in the orbital plane, x towards perihelion.
  const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w * DEG), sw = Math.sin(w * DEG);
  const cn = Math.cos(node * DEG), sn = Math.sin(node * DEG);
  const ci = Math.cos(i * DEG), si = Math.sin(i * DEG);
  const x1 = cw * xp - sw * yp, y1 = sw * xp + cw * yp;
  return [cn * x1 - sn * ci * y1, sn * x1 + cn * ci * y1, si * y1];
}
