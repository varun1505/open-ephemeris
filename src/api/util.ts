/** Angle arithmetic, centisecond helpers, and coordinate transforms. */

import * as M from '../core/math.ts';

const CS360 = 360 * 360000;
const CS180 = 180 * 360000;

/**
 * Bring an angle into the range [0, 360) degrees.
 *
 * @param deg Angle in degrees.
 * @returns The same angle, 0 <= result < 360.
 */
export const degnorm = (deg: number): number => M.degnorm(deg);
/**
 * Bring an angle into the range [0, 2*pi) radians.
 *
 * @param rad Angle in radians.
 * @returns The same angle, 0 <= result < 2*pi.
 */
export const radnorm = (rad: number): number => M.radnorm(rad);

/**
 * Angle from deg2 forward to deg1, in [0, 360) degrees.
 *
 * @param deg1 Angle in degrees.
 * @param deg2 Angle in degrees.
 * @returns deg1 - deg2, normalised to [0, 360).
 */
export const difdegn = (deg1: number, deg2: number): number => M.degnorm(deg1 - deg2);
/**
 * Signed shortest angle from deg2 to deg1, in [-180, 180) degrees.
 *
 * @param deg1 Angle in degrees.
 * @param deg2 Angle in degrees.
 * @returns deg1 - deg2, normalised to [-180, 180). Positive when deg1 is ahead.
 */
export const difdeg2n = (deg1: number, deg2: number): number => M.difdeg2n(deg1, deg2);
/**
 * Signed shortest angle from rad2 to rad1, in [-pi, pi) radians.
 *
 * @param rad1 Angle in radians.
 * @param rad2 Angle in radians.
 * @returns rad1 - rad2, normalised to [-pi, pi).
 */
export function difrad2n(rad1: number, rad2: number): number {
  let d = M.radnorm(rad1 - rad2);
  if (d >= Math.PI) d -= 2 * Math.PI;
  return d;
}

/**
 * Midpoint of two longitudes, on the shorter arc.
 *
 * @param deg1 Longitude in degrees.
 * @param deg2 Longitude in degrees.
 * @returns Midpoint in degrees, [0, 360). For example, 350 and 10 give 0.
 */
export function deg_midp(deg1: number, deg2: number): number {
  return M.degnorm(deg2 + M.difdeg2n(deg1, deg2) / 2);
}
/**
 * Midpoint of two angles in radians, on the shorter arc.
 *
 * @param rad1 Angle in radians.
 * @param rad2 Angle in radians.
 * @returns Midpoint in radians, [0, 2*pi).
 */
export function rad_midp(rad1: number, rad2: number): number {
  return M.radnorm(rad2 + difrad2n(rad1, rad2) / 2);
}

/**
 * Round to the nearest integer, halves away from zero.
 *
 * @param x Any number.
 * @returns The rounded integer. 2.5 gives 3, -2.5 gives -3.
 */
export function d2l(x: number): number {
  return x >= 0 ? Math.floor(x + 0.5) : -Math.floor(0.5 - x);
}

/**
 * Bring an angle in centiseconds into [0, 360 degrees).
 *
 * @param csec Centiseconds of arc (1 degree = 360000).
 * @returns Centiseconds, 0 <= result < 129600000.
 */
export function csnorm(csec: number): number {
  let c = csec % CS360;
  if (c < 0) c += CS360;
  return c;
}
/**
 * Angle from csec2 forward to csec1, in centiseconds, [0, 360 degrees).
 *
 * @param csec1 Centiseconds of arc (1 degree = 360000).
 * @param csec2 Centiseconds of arc (1 degree = 360000).
 * @returns csec1 - csec2, normalised to [0, 360 degrees).
 */
export const difcsn = (csec1: number, csec2: number): number => csnorm(csec1 - csec2);
/**
 * Signed shortest angle from csec2 to csec1, in centiseconds, [-180, 180 degrees).
 *
 * @param csec1 Centiseconds of arc (1 degree = 360000).
 * @param csec2 Centiseconds of arc (1 degree = 360000).
 * @returns csec1 - csec2, normalised to [-180, 180 degrees).
 */
export function difcs2n(csec1: number, csec2: number): number {
  let d = csnorm(csec1 - csec2);
  if (d >= CS180) d -= CS360;
  return d;
}

/**
 * Round centiseconds to whole arcseconds, never rounding up into the next sign.
 *
 * 29°59'59.7" stays 29°59'59", so it does not turn into 0° of the next sign.
 * @param csec Centiseconds of arc (1 degree = 360000).
 * @returns Centiseconds, a multiple of 100.
 */
export function csroundsec(csec: number): number {
  let t = Math.floor((csec + 50) / 100) * 100;
  const sign = 30 * 360000;
  if (t > 0 && t % sign === 0 && csec % sign !== 0) t = Math.floor(csec / 100) * 100;
  return t;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Format centiseconds as degrees within the sign, e.g. " 4°17'36".
 *
 * The degrees wrap at 30, so the sign is not shown.
 * @param csec Centiseconds of arc (1 degree = 360000).
 * @returns String like " 4°17'36". Seconds are truncated, not rounded.
 */
export function cs2degstr(csec: number): string {
  const totalSec = Math.trunc(csec / 100);
  let s = totalSec;
  const d = Math.trunc(s / 3600) % 30;
  s -= Math.trunc(s / 3600) * 3600;
  const m = Math.trunc(s / 60);
  s -= m * 60;
  return `${String(d).padStart(2, ' ')}°${pad2(m)}'${pad2(s)}`;
}

/**
 * Format centiseconds as a longitude or latitude, e.g. "34N17'37".
 *
 * Rounds to whole seconds and leaves out zero seconds.
 * @param csec Centiseconds of arc (1 degree = 360000).
 * @param pchar Letter for positive values, e.g. "N" or "E".
 * @param mchar Letter for negative values, e.g. "S" or "W".
 * @returns String like "34N17'37" or "8W05".
 */
export function cs2lonlatstr(csec: number, pchar: string, mchar: string): string {
  const ch = csec < 0 ? mchar : pchar;
  let t = Math.floor((Math.abs(csec) + 50) / 100);
  const d = Math.floor(t / 3600);
  t -= d * 3600;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  let out = `${d}${ch.charAt(0)}${pad2(m)}`;
  if (s !== 0) out += `'${pad2(s)}`;
  return out;
}

/**
 * Format centiseconds as a time, e.g. "12:41:19".
 *
 * Here centiseconds count time: 1 hour = 360000.
 * @param csec Time in centiseconds of a second. Wraps at 24 hours.
 * @param sep Separator, e.g. ":".
 * @param suppresszero true to leave out seconds when they are 0.
 * @returns String like "12:41:19" or "12:41".
 */
export function cs2timestr(csec: number, sep: string, suppresszero: boolean): string {
  let t = Math.floor((csec + 50) / 100);
  t = ((t % 86400) + 86400) % 86400;
  const h = Math.floor(t / 3600);
  t -= h * 3600;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  let out = `${pad2(h)}${sep}${pad2(m)}`;
  if (!(suppresszero && s === 0)) out += `${sep}${pad2(s)}`;
  return out;
}

/** Internal: `SE_SPLIT_DEG_*` bit values for `split_deg`. Not exported from the package. */
export const SPLIT = {
  ROUND_SEC: 1, ROUND_MIN: 2, ROUND_DEG: 4, ZODIACAL: 8, KEEP_SIGN: 16, KEEP_DEG: 32, NAKSHATRA: 1024,
} as const;

/**
 * Result of `split_deg`. `sign` is the zodiac sign (0-11) or nakshatra (0-26)
 * when you ask for one, otherwise +1 or -1 for the sign of the input.
 */
export interface SplitDeg { degree: number; minute: number; second: number; fraction: number; sign: number }

/**
 * Split decimal degrees into degrees, minutes, seconds and sign.
 *
 * @param ddeg Angle in decimal degrees.
 * @param roundflag Sum of `SE_SPLIT_DEG_*` flags, or 0:
 *   `ROUND_SEC` / `ROUND_MIN` / `ROUND_DEG` round to that unit;
 *   `ZODIACAL` gives degrees within the sign (0-30) and the sign number;
 *   `NAKSHATRA` gives degrees within the nakshatra and its number;
 *   `KEEP_SIGN` / `KEEP_DEG` stop rounding from moving into the next sign or degree.
 * @returns `{ degree, minute, second, fraction, sign }`. `fraction` is the leftover part of a second (0 when rounding).
 * @example
 * split_deg(123.456, constants.SE_SPLIT_DEG_ZODIACAL | constants.SE_SPLIT_DEG_ROUND_SEC);
 * // { degree: 3, minute: 27, second: 22, fraction: 0, sign: 4 } (3°27'22" Leo)
 */
export function split_deg(ddeg: number, roundflag: number): SplitDeg {
  const zod = (roundflag & SPLIT.ZODIACAL) !== 0;
  // Negative values are not split into nakshatras.
  const nak = !zod && (roundflag & SPLIT.NAKSHATRA) !== 0 && ddeg >= 0;
  const unitDeg = zod ? 30 : nak ? 360 / 27 : 0;
  let sign = ddeg < 0 ? -1 : 1;
  let x = Math.abs(ddeg);
  if (roundflag & SPLIT.ROUND_DEG) x += 0.5;
  else if (roundflag & SPLIT.ROUND_MIN) x += 0.5 / 60;
  else if (roundflag & SPLIT.ROUND_SEC) x += 0.5 / 3600;
  if (roundflag & SPLIT.KEEP_DEG) {
    // Rounding may not change the whole degree.
    if (Math.floor(x) > Math.floor(Math.abs(ddeg))) x = Math.floor(x) - 1e-11;
  } else if ((roundflag & SPLIT.KEEP_SIGN) && unitDeg) {
    if (Math.floor(x / unitDeg) > Math.floor(Math.abs(ddeg) / unitDeg)) x = Math.floor(x / unitDeg) * unitDeg - 1e-11;
  }
  if (unitDeg) {
    sign = Math.floor(x / unitDeg);
    x -= sign * unitDeg;
    if (zod) sign %= 12; else sign %= 27;
  }
  const degree = Math.floor(x);
  let rest = (x - degree) * 60;
  const minute = Math.floor(rest);
  rest = (rest - minute) * 60;
  const second = Math.floor(rest);
  let fraction = rest - second;
  if (roundflag & (SPLIT.ROUND_SEC | SPLIT.ROUND_MIN | SPLIT.ROUND_DEG)) fraction = 0;
  const out: SplitDeg = { degree, minute, second, fraction, sign };
  if (roundflag & SPLIT.ROUND_DEG) { out.minute = 0; out.second = 0; }
  else if (roundflag & SPLIT.ROUND_MIN) out.second = 0;
  return out;
}

/**
 * Convert between ecliptic and equatorial coordinates.
 *
 * @param xpo `[longitude, latitude, distance]`, angles in degrees.
 * @param eps Obliquity in degrees. Pass a negative value to go ecliptic to equatorial,
 *   positive to go equatorial to ecliptic.
 * @returns `[longitude, latitude, distance]` in the other frame. Distance is unchanged.
 */
export function cotrans(xpo: [number, number, number], eps: number): [number, number, number] {
  const v = M.fromPolar(xpo[0] * M.DEG, xpo[1] * M.DEG, xpo[2]);
  const r = M.toPolar(M.mxv(M.rotX(eps * M.DEG), v));
  return [r[0] * M.RAD, r[1] * M.RAD, xpo[2]];
}

/**
 * Convert between ecliptic and equatorial coordinates, with speeds.
 *
 * @param xpo `[lon, lat, distance, lon speed, lat speed, distance speed]`, angles in degrees and degrees/day.
 * @param eps Obliquity in degrees. Negative: ecliptic to equatorial. Positive: equatorial to ecliptic.
 * @returns The same six values in the other frame. Distance and its speed are unchanged.
 */
export function cotrans_sp(
  xpo: [number, number, number, number, number, number], eps: number,
): [number, number, number, number, number, number] {
  const lon = xpo[0] * M.DEG, lat = xpo[1] * M.DEG, r = xpo[2];
  const dl = xpo[3] * M.DEG, db = xpo[4] * M.DEG, dr = xpo[5];
  const cl = Math.cos(lon), sl = Math.sin(lon), cb = Math.cos(lat), sb = Math.sin(lat);
  // Position and velocity of a unit-distance point; distance passes through.
  const p: M.Vec3 = [cb * cl, cb * sl, sb];
  const v: M.Vec3 = [-sb * cl * db - cb * sl * dl, -sb * sl * db + cb * cl * dl, cb * db];
  const rot = M.rotX(eps * M.DEG);
  const p2 = M.mxv(rot, p), v2 = M.mxv(rot, v);
  const [l2, b2] = M.toPolar(p2);
  const cb2 = Math.cos(b2);
  const dl2 = cb2 === 0 ? 0 : (p2[0] * v2[1] - p2[1] * v2[0]) / (p2[0] * p2[0] + p2[1] * p2[1]);
  const db2 = cb2 === 0 ? 0 : v2[2] / cb2;
  return [l2 * M.RAD, b2 * M.RAD, r, dl2 * M.RAD, db2 * M.RAD, dr];
}
