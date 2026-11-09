/**
 * Geometry shared by the eclipse and occultation functions.
 *
 * Everything works on apparent geocentric positions in kilometres, in the
 * true equator and equinox of date. The Earth is an ellipsoid. For the shadow
 * geometry we stretch the z axis by a / b so the Earth becomes a sphere of
 * radius a; straight lines stay straight under that stretch, so the shadow
 * axis and its intersection with the Earth are exact.
 *
 * References: Meeus, "Astronomical Algorithms", ch. 54; Explanatory
 * Supplement to the Astronomical Almanac (Besselian elements chapter).
 */

import { calcTT, F } from './calc.ts';
import { gastDeg } from './frames.ts';
import { DEG, KM_PER_AU, RAD, Vec3, add, degnorm, dot, norm, scale, sub } from './math.ts';
import { ttToUt, utToTt } from './time.ts';
import { getEngine } from '../engine/index.ts';

export const R_SUN = 696000;
export const R_MOON = 1738.15;
export const EARTH_A = 6378.137;
export const EARTH_F = 1 / 298.257223563;
const EARTH_E2 = EARTH_F * (2 - EARTH_F);
/** z stretch that turns the Earth ellipsoid into a sphere of radius EARTH_A. */
const Z_STRETCH = 1 / (1 - EARTH_F);

/** Planet radii in km, as used for occultations. */
export const PLANET_RADIUS: Record<number, number> = {
  0: R_SUN, 2: 2439.4, 3: 6051.8, 4: 3389.5, 5: 69911, 6: 58232, 7: 25362, 8: 24622, 9: 1188.3,
};

/** The body being eclipsed or occulted (the Sun for solar eclipses). */
export interface Target {
  ipl: number;
  /** Fixed star name, or null for a planet. */
  star: string | null;
  radius: number;
  /** Direction source for stars: returns an apparent equatorial unit vector at tt. */
  starDir?: (tt: number) => Vec3;
}

export const SUN_TARGET: Target = { ipl: 0, star: null, radius: R_SUN };

/** Fixed stars are put at this distance (km); far enough to be "at infinity". */
const STAR_DIST = 1e15;

const EQ_XYZ = F.SWIEPH | F.EQUATORIAL | F.XYZ;

function geoVec(tt: number, ipl: number): Vec3 {
  const d = calcTT(tt, ipl, EQ_XYZ).data;
  return [d[0] * KM_PER_AU, d[1] * KM_PER_AU, d[2] * KM_PER_AU];
}

/**
 * Positions are evaluated exactly on a grid of NODE_STEP days and
 * interpolated with a cubic through the four nearest nodes. The Moon's
 * geocentric motion is smooth enough that this stays within a metre, and it
 * makes the many evaluations of a search about ten times cheaper.
 */
const NODE_STEP = 1 / 32;
let nodes = new Map<string, Vec3>();
let cacheEngine: unknown = null;

function node(i: number, tgt: Target, which: 'M' | 'T'): Vec3 {
  const key = `${which}${i}|${tgt.ipl}|${tgt.star ?? ''}`;
  let v = nodes.get(key);
  if (!v) {
    const tt = i * NODE_STEP;
    if (which === 'M') v = geoVec(tt, 1);
    else v = tgt.starDir ? scale(tgt.starDir(tt), STAR_DIST) : geoVec(tt, tgt.ipl);
    if (nodes.size > 20000) nodes = new Map();
    nodes.set(key, v);
  }
  return v;
}

function interp(tt: number, tgt: Target, which: 'M' | 'T'): Vec3 {
  const x = tt / NODE_STEP;
  const i = Math.floor(x), u = x - i;
  const p0 = node(i - 1, tgt, which), p1 = node(i, tgt, which), p2 = node(i + 1, tgt, which), p3 = node(i + 2, tgt, which);
  // Lagrange weights for nodes at -1, 0, 1, 2.
  const w0 = -u * (u - 1) * (u - 2) / 6, w1 = (u + 1) * (u - 1) * (u - 2) / 2;
  const w2 = -(u + 1) * u * (u - 2) / 2, w3 = (u + 1) * u * (u - 1) / 6;
  return [0, 1, 2].map((k) => w0 * p0[k]! + w1 * p1[k]! + w2 * p2[k]! + w3 * p3[k]!) as Vec3;
}

/** Apparent geocentric Moon and target vectors (km) at tt. */
export function bodies(tt: number, tgt: Target): { M: Vec3; T: Vec3 } {
  if (cacheEngine !== getEngine()) { nodes = new Map(); cacheEngine = getEngine(); }
  return { M: interp(tt, tgt, 'M'), T: interp(tt, tgt, 'T') };
}

/** Clear cached positions (needed after changing global settings such as Delta T). */
export function clearEclipseCache(): void {
  nodes = new Map();
}

const stretch = (v: Vec3): Vec3 => [v[0], v[1], v[2] * Z_STRETCH];
const unstretch = (v: Vec3): Vec3 => [v[0], v[1], v[2] / Z_STRETCH];

/** Shadow of the Moon cast by the target, in the stretched frame. */
export interface Shadow {
  /** Unit axis direction, from target through Moon towards the Earth. */
  u: Vec3;
  M: Vec3;
  /** Distance from the Moon to the fundamental plane through the Earth's centre. */
  x: number;
  /** Closest point of the axis to the Earth's centre. */
  P: Vec3;
  /** Distance of the axis from the Earth's centre. */
  rho: number;
  /** Distance target to Moon. */
  D: number;
  rT: number;
}

export function shadow(tt: number, tgt: Target): Shadow {
  const b = bodies(tt, tgt);
  const M = stretch(b.M), T = stretch(b.T);
  const mt = sub(M, T);
  const D = norm(mt);
  const u = scale(mt, 1 / D);
  const x = -dot(M, u);
  const P = add(M, scale(u, x));
  return { u, M, x, P, rho: norm(P), D, rT: tgt.radius };
}

/** Umbra radius at distance s behind the Moon. Positive: umbra; negative: antumbra. */
export const umbraR = (sh: Shadow, s: number) => R_MOON - s * (sh.rT - R_MOON) / sh.D;
export const penumbraR = (sh: Shadow, s: number) => R_MOON + s * (sh.rT + R_MOON) / sh.D;

/** Where the axis meets the Earth (near side), or null if it misses. */
export function axisHit(sh: Shadow): { Q: Vec3; s: number } | null {
  if (sh.rho >= EARTH_A) return null;
  const z = Math.sqrt(EARTH_A * EARTH_A - sh.rho * sh.rho);
  return { Q: sub(sh.P, scale(sh.u, z)), s: sh.x - z };
}

/**
 * Core shadow diameter in km as sweph reports it: negative for an umbra
 * (total), positive for an antumbra (annular). Measured where the axis meets
 * the Earth, or on the fundamental plane when it misses.
 */
export function coreShadow(sh: Shadow): number {
  const hit = axisHit(sh);
  const s = hit ? hit.s : sh.x;
  return -2 * umbraR(sh, s);
}

// --- Earth surface ---------------------------------------------------------------

/** Greenwich apparent sidereal time in degrees for a TT instant. */
export function gastTT(tt: number): number {
  return gastDeg(ttToUt(tt), tt);
}

/** Geocentric observer vector (km, true equator of date) for geodetic [lon, lat, h(m)]. */
export function observerVec(tt: number, geo: readonly number[]): Vec3 {
  const lat = geo[1]! * DEG, h = (geo[2] ?? 0) / 1000;
  const sl = Math.sin(lat), cl = Math.cos(lat);
  const N = EARTH_A / Math.sqrt(1 - EARTH_E2 * sl * sl);
  const th = (gastTT(tt) + geo[0]!) * DEG;
  const rc = (N + h) * cl;
  return [rc * Math.cos(th), rc * Math.sin(th), (N * (1 - EARTH_E2) + h) * sl];
}

/** Geodetic [lon, lat] (degrees) of a point on the surface given in the stretched frame. */
export function surfaceLonLat(tt: number, Qs: Vec3): [number, number] {
  const Q = unstretch(Qs);
  const p = Math.hypot(Q[0], Q[1]);
  const lat = Math.atan2(Q[2], p * (1 - EARTH_E2)) * RAD;
  let lon = degnorm(Math.atan2(Q[1], Q[0]) * RAD - gastTT(tt));
  if (lon > 180) lon -= 360;
  return [lon, lat];
}

// --- topocentric view ----------------------------------------------------------------

export interface LocalView {
  /** Topocentric vectors. */
  m: Vec3; t: Vec3;
  /** Angular radii and separation, degrees. */
  rm: number; rt: number; sep: number;
}

export function localView(tt: number, geo: readonly number[], tgt: Target): LocalView {
  const b = bodies(tt, tgt);
  const O = observerVec(tt, geo);
  const m = sub(b.M, O), t = sub(b.T, O);
  const dm = norm(m), dt = norm(t);
  const rm = Math.asin(R_MOON / dm) * RAD;
  const rt = tgt.radius > 0 ? Math.asin(Math.min(1, tgt.radius / dt)) * RAD : 0;
  const c = dot(m, t) / (dm * dt);
  const sep = Math.acos(Math.max(-1, Math.min(1, c))) * RAD;
  return { m, t, rm, rt, sep };
}

/** Fraction of the target disc (radius r1) covered by a disc of radius r2 at distance d. */
export function coveredFraction(r1: number, r2: number, d: number): number {
  if (r1 <= 0) return d < r2 ? 1 : 0;
  if (d >= r1 + r2) return 0;
  if (d <= Math.abs(r1 - r2)) return r2 >= r1 ? 1 : (r2 * r2) / (r1 * r1);
  const a1 = Math.acos((d * d + r1 * r1 - r2 * r2) / (2 * d * r1));
  const a2 = Math.acos((d * d + r2 * r2 - r1 * r1) / (2 * d * r2));
  const area = r1 * r1 * (a1 - Math.sin(2 * a1) / 2) + r2 * r2 * (a2 - Math.sin(2 * a2) / 2);
  return area / (Math.PI * r1 * r1);
}

// --- horizon -------------------------------------------------------------------------

/**
 * Azimuth (from south, westward, as sweph) and true altitude of a topocentric
 * true-equator-of-date vector, both degrees.
 */
export function azAlt(tt: number, geo: readonly number[], v: Vec3): [number, number] {
  const ra = Math.atan2(v[1], v[0]);
  const dec = Math.asin(v[2] / norm(v));
  const lat = geo[1]! * DEG;
  const ha = (gastTT(tt) + geo[0]!) * DEG - ra;
  // Horizon frame: x to south, y to west, z to zenith.
  const x = Math.cos(ha) * Math.cos(dec) * Math.sin(lat) - Math.sin(dec) * Math.cos(lat);
  const y = Math.sin(ha) * Math.cos(dec);
  const z = Math.cos(ha) * Math.cos(dec) * Math.cos(lat) + Math.sin(dec) * Math.sin(lat);
  return [degnorm(Math.atan2(y, x) * RAD), Math.asin(Math.max(-1, Math.min(1, z))) * RAD];
}

export { utToTt, ttToUt };
