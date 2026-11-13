/** The few angle and vector helpers `api/util.ts` needs. Copied from the core. */

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

export function degnorm(x: number): number {
  let y = x % 360;
  if (y < 0) y += 360;
  // -1e-15 % 360 gives a tiny negative, which becomes 360 after the add.
  if (y >= 360) y -= 360;
  return y;
}

export function radnorm(x: number): number {
  const t = 2 * Math.PI;
  let y = x % t;
  if (y < 0) y += t;
  if (y >= t) y -= t;
  return y;
}

/** Signed difference a - b folded into [-180, 180). */
export function difdeg2n(a: number, b: number): number {
  let d = degnorm(a - b);
  if (d >= 180) d -= 360;
  return d;
}

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): number => Math.sqrt(dot(a, a));

export function mxv(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

/** Rotation of the coordinate frame about the x axis by angle a (radians). */
export function rotX(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [[1, 0, 0], [0, c, s], [0, -s, c]];
}

/** Cartesian to [lon (rad, 0..2pi), lat (rad), r]. */
export function toPolar(v: Vec3): Vec3 {
  const r = norm(v);
  if (r === 0) return [0, 0, 0];
  const lon = radnorm(Math.atan2(v[1], v[0]));
  const lat = Math.asin(Math.max(-1, Math.min(1, v[2] / r)));
  return [lon, lat, r];
}

export function fromPolar(lon: number, lat: number, r: number): Vec3 {
  const cl = Math.cos(lat);
  return [r * cl * Math.cos(lon), r * cl * Math.sin(lon), r * Math.sin(lat)];
}
