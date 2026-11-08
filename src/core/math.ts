/** Small vector and angle helpers shared by every module. */

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;
export const ARCSEC = DEG / 3600;
export const J2000 = 2451545.0;
/** Speed of light in AU per day. */
export const C_AUDAY = 173.1446326742403;
/** Kilometres per astronomical unit. */
export const KM_PER_AU = 149597870.7;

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

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): number => Math.sqrt(dot(a, a));
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec3): Vec3 => scale(a, 1 / norm(a));

export function mxv(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

/** Transpose times vector: applies the inverse of a rotation matrix. */
export function mtxv(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
    m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
    m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
  ];
}

export function mxm(a: Mat3, b: Mat3): Mat3 {
  const r: Mat3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      r[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
  return r;
}

/** Rotation of the coordinate frame about the x axis by angle a (radians). */
export function rotX(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [[1, 0, 0], [0, c, s], [0, -s, c]];
}

export function rotZ(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [[c, s, 0], [-s, c, 0], [0, 0, 1]];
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

/** Rotate a vector from equatorial to ecliptic coordinates for obliquity eps (rad). */
export function equToEcl(v: Vec3, eps: number): Vec3 {
  return mxv(rotX(eps), v);
}

export function eclToEqu(v: Vec3, eps: number): Vec3 {
  return mxv(rotX(-eps), v);
}
