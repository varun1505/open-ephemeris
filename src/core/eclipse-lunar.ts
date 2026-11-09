/**
 * Lunar eclipses.
 *
 * The Earth's shadow is a pair of cones (umbra and penumbra) built from the
 * Sun's and the Earth's radii. The atmosphere makes the real shadow larger;
 * sweph's sizes match the geometric cone radii at the Moon's distance scaled
 * by fixed factors, which we measured by probing (umbra x 1.013953,
 * penumbra x 1.007915; compare Danjon's 1/85 enlargement). Magnitudes are
 * measured in km on the plane through the Moon, perpendicular to the axis.
 */

import { DEG, RAD, Vec3, dot, norm, scale, sub } from './math.ts';
import { meanObliquity } from './frames.ts';
import { ttToUt, utToTt } from './time.ts';
import { R_MOON, R_SUN, SUN_TARGET, azAlt, bodies, observerVec } from './eclipse-geom.ts';
import { crossing, minimize, nextZero } from './eclipse-search.ts';
import { apparentAlt, riseSetBetween } from './eclipse-local.ts';
import { pressureAtHeight, refracSimple } from './horizon.ts';
import { lunarSaros } from './eclipse-saros.ts';

const RE = 6378.137;
const K_UMBRA = 1.0139531623;
const K_PENUMBRA = 1.0079151782;

const ECL_TOTAL = 4, ECL_PARTIAL = 16, ECL_PENUMBRAL = 64, ECL_VISIBLE = 128, ECL_MAX_VISIBLE = 256;
const ERR = -1;

export interface EarthShadow {
  /** Distance of the Moon's centre from the shadow axis, km. */
  dk: number;
  /** Umbra and penumbra radii at the Moon, km. */
  U: number; P: number;
  /** Geocentric distance of the Moon from the anti-Sun point, degrees. */
  sep: number;
  M: Vec3;
}

export function earthShadow(tt: number): EarthShadow {
  const { M, T: S } = bodies(tt, SUN_TARGET);
  const ds = norm(S);
  const u = scale(S, -1 / ds);
  const proj = dot(M, u);
  const dk = norm(sub(M, scale(u, proj)));
  const U = K_UMBRA * (RE - proj * (R_SUN - RE) / ds);
  const P = K_PENUMBRA * (RE + proj * (R_SUN + RE) / ds);
  const sep = Math.acos(Math.max(-1, Math.min(1, proj / norm(M)))) * RAD;
  return { dk, U, P, sep, M };
}

export const umbralMag = (s: EarthShadow) => (s.U + R_MOON - s.dk) / (2 * R_MOON);
export const penumbralMag = (s: EarthShadow) => (s.P + R_MOON - s.dk) / (2 * R_MOON);

function typeOf(s: EarthShadow): number {
  const um = umbralMag(s);
  if (um >= 1) return ECL_TOTAL;
  if (um > 0) return ECL_PARTIAL;
  if (penumbralMag(s) > 0) return ECL_PENUMBRAL;
  return 0;
}

/** Ecliptic longitude of the Moon minus that of the anti-Sun, degrees in [-180, 180). */
function oppDiff(tt: number): number {
  const { M, T: S } = bodies(tt, SUN_TARGET);
  const eps = meanObliquity(tt);
  const lon = (v: Vec3) => Math.atan2(v[1] * Math.cos(eps) + v[2] * Math.sin(eps), v[0]);
  const d = (lon(M) - lon(S)) * RAD - 180;
  return ((d + 180) % 360 + 360) % 360 - 180;
}

function nextOpposition(tt: number, dir: number): number {
  return nextZero(oppDiff, tt, dir, 12.19);
}

export interface LunarEclipse {
  type: number;
  ttMax: number;
  /** TT of the contacts, NaN when absent: [P1, U1, U2, U3, U4, P4]. */
  c: number[];
}

function lunarAt(tOpp: number): LunarEclipse | null {
  // No eclipse is possible this far from the shadow axis (penumbra + Moon is under 1.7 deg).
  if (earthShadow(tOpp).sep > 1.9) return null;
  // sweph's maximum matches the minimum of (distance - umbra radius) for
  // umbral eclipses and (distance - penumbra radius) for penumbral ones.
  const t0 = minimize((t) => earthShadow(t).dk, tOpp - 0.3, tOpp + 0.3, 1e-9);
  const type = typeOf(earthShadow(t0));
  if (!type) return null;
  const ttMax = type === ECL_PENUMBRAL
    ? minimize((t) => { const e = earthShadow(t); return e.dk - e.P; }, t0 - 0.05, t0 + 0.05, 1e-9)
    : minimize((t) => { const e = earthShadow(t); return e.dk - e.U; }, t0 - 0.05, t0 + 0.05, 1e-9);
  const out = (g: (t: number) => number, dir: number) => crossing(g, ttMax, dir, 0.02, 0.4);
  const pen = (t: number) => { const e = earthShadow(t); return e.dk - e.P - R_MOON; };
  const par = (t: number) => { const e = earthShadow(t); return e.dk - e.U - R_MOON; };
  const tot = (t: number) => { const e = earthShadow(t); return e.dk - e.U + R_MOON; };
  const c = [out(pen, -1), NaN, NaN, NaN, NaN, out(pen, 1)];
  if (type !== ECL_PENUMBRAL) { c[1] = out(par, -1); c[4] = out(par, 1); }
  if (type === ECL_TOTAL) { c[2] = out(tot, -1); c[3] = out(tot, 1); }
  return { type, ttMax, c };
}

/** sweph's lunar ifltype filter: centrality bits are ignored, 0 means any. */
function lunarFilter(ifltype: number): { mask: number; error?: string } {
  const f = ifltype & ~3;
  if (f & (8 | 32)) return { mask: 0, error: "annular lunar eclipses don't exist" };
  return { mask: f === 0 ? ECL_TOTAL | ECL_PARTIAL | ECL_PENUMBRAL : f };
}

const MAX_LUNATIONS = 7500;

function nextLunar(startUt: number, backwards: boolean, accept: (e: LunarEclipse) => boolean): LunarEclipse | null {
  const dir = backwards ? -1 : 1;
  let tt = utToTt(startUt) - dir * 2;
  for (let i = 0; i < MAX_LUNATIONS; i++) {
    const to = nextOpposition(tt, dir);
    if (!Number.isFinite(to)) return null;
    tt = to + dir * 0.5;
    const e = lunarAt(to);
    if (!e) continue;
    const tmax = ttToUt(e.ttMax);
    // sweph skips an eclipse whose maximum is within 0.0001 day of the start.
    if ((backwards ? tmax < startUt - 1e-4 : tmax > startUt + 1e-4) && accept(e)) return e;
  }
  return null;
}

const NOT_FOUND = 'open-ephemeris: no eclipse of the requested type exists';
const utOr0 = (t: number) => (Number.isFinite(t) ? ttToUt(t) : 0);

export function lunarSearch(tjd_start: number, ifltype: number, backwards: boolean): { flag: number; error: string; data: number[] } {
  const zero = new Array(8).fill(0);
  const { mask, error } = lunarFilter(ifltype);
  if (error) return { flag: ERR, error, data: zero };
  if (!(mask & (ECL_TOTAL | ECL_PARTIAL | ECL_PENUMBRAL))) return { flag: ERR, error: NOT_FOUND, data: zero };
  const e = nextLunar(tjd_start, backwards, (x) => (x.type & mask) !== 0);
  if (!e) return { flag: ERR, error: NOT_FOUND, data: zero };
  const c = e.c;
  return {
    flag: e.type, error: '',
    data: [ttToUt(e.ttMax), 0, utOr0(c[1]!), utOr0(c[4]!), utOr0(c[2]!), utOr0(c[3]!), utOr0(c[0]!), utOr0(c[5]!)],
  };
}

// --- local ----------------------------------------------------------------------------

/** Topocentric Moon azimuth, true and apparent altitude. */
function moonHorizon(tt: number, g: readonly number[]): [number, number, number] {
  const m = sub(earthShadow(tt).M, observerVec(tt, g));
  const [az, alt] = azAlt(tt, g, m);
  return [az, alt, apparentAlt(alt, g[2] ?? 0)];
}

function attributes(tt: number, g: readonly number[]): { type: number; visible: boolean; data: number[] } {
  const s = earthShadow(tt);
  const type = typeOf(s);
  const [az, alt, app] = moonHorizon(tt, g);
  const um = umbralMag(s), pm = penumbralMag(s);
  const saros = lunarSaros(ttToUt(tt));
  if (!type) return { type, visible: app > 0, data: [0, pm, 0, 0, az, alt, app, 0, 0, ...saros] };
  const u = Math.max(0, um);
  return { type, visible: app > 0, data: [u, pm, 0, 0, az, alt, app, s.sep, u, ...saros] };
}

export function lunarHow(tjd_ut: number, g: readonly number[]): { flag: number; error: string; data: number[] } {
  const a = attributes(utToTt(tjd_ut), g);
  return { flag: a.visible ? a.type : 0, error: '', data: a.data };
}

/** Lower-limb apparent altitude of the Moon, as rise_trans with SE_BIT_DISC_BOTTOM. */
function moonLowerLimb(tt: number, g: readonly number[]): number {
  const m = sub(earthShadow(tt).M, observerVec(tt, g));
  const [, alt] = azAlt(tt, g, m);
  const r = Math.asin(R_MOON / norm(m)) * RAD;
  return refracSimple(alt - r, pressureAtHeight(g[2] ?? 0), 0, 0);
}

function riseSet(t0: number, t1: number, g: readonly number[], rising: boolean): number {
  return riseSetBetween(t0, t1, g, 1, null, rising, (t) => moonLowerLimb(t, g));
}

export function lunarLocal(tjd_start: number, g: readonly number[], backwards: boolean): {
  flag: number; error: string; data: number[]; attributes: number[];
} {
  const dir = backwards ? -1 : 1;
  let start = tjd_start;
  for (let i = 0; i < MAX_LUNATIONS; i++) {
    const e = nextLunar(start, backwards, () => true);
    if (!e) break;
    start = ttToUt(e.ttMax) + dir * 1e-3;
    const r = localResult(e, g);
    if (r) return r;
  }
  return { flag: ERR, error: NOT_FOUND, data: new Array(10).fill(0), attributes: new Array(11).fill(0) };
}

const VIS_BITS = [8192, 512, 1024, 2048, 4096, 16384];

function localResult(e: LunarEclipse, g: readonly number[]) {
  const vis = (t: number) => Number.isFinite(t) && moonHorizon(t, g)[2] > 0;
  const t0 = e.c[0]!, t1 = e.c[5]!;
  const rise = riseSet(t0, t1, g, true), set = riseSet(t0, t1, g, false);
  // Contact bits use the Moon's centre above the horizon; the times
  // themselves are kept only between moonrise and moonset (lower limb), as
  // sweph does. The two rules disagree for a minute or so around the horizon.
  const hasRise = Number.isFinite(rise), hasSet = Number.isFinite(set);
  const inWindow = (c: number) => {
    if (!Number.isFinite(c)) return false;
    if (!hasRise && !hasSet) return vis(c);
    if (hasRise && hasSet && set < rise) return c <= set || c >= rise;
    return (!hasRise || c >= rise) && (!hasSet || c <= set);
  };
  let flag = 0;
  e.c.forEach((c, i) => { if (vis(c)) flag |= VIS_BITS[i]!; });
  const shown = e.c.map((c) => (inWindow(c) ? c : NaN));
  const maxVis = vis(e.ttMax);
  if (maxVis) flag |= ECL_MAX_VISIBLE;
  if (!flag && !Number.isFinite(rise) && !Number.isFinite(set)) return null;
  flag |= ECL_VISIBLE;
  let tMax = e.ttMax;
  if (!maxVis) {
    if (Number.isFinite(rise) && rise > tMax) tMax = rise;
    else if (Number.isFinite(set) && set < tMax) tMax = set;
  }
  // The reported type is that of the part of the eclipse above the horizon.
  const visible = (a: number, b: number) => [a, b, (a + b) / 2].some((t) => inWindow(t))
    || (hasRise && rise > a && rise < b) || (hasSet && set > a && set < b);
  let type = ECL_PENUMBRAL;
  if (e.type === ECL_TOTAL && visible(e.c[2]!, e.c[3]!)) type = ECL_TOTAL;
  else if (e.type !== ECL_PENUMBRAL && visible(e.c[1]!, e.c[4]!)) type = ECL_PARTIAL;
  flag |= type;
  const data = [
    ttToUt(tMax), 0, utOr0(shown[1]!), utOr0(shown[4]!), utOr0(shown[2]!), utOr0(shown[3]!),
    utOr0(shown[0]!), utOr0(shown[5]!), utOr0(rise), utOr0(set),
  ];
  return { flag, error: '', data, attributes: attributes(tMax, g).data };
}

export { DEG };
