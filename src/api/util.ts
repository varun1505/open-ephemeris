/** Angle arithmetic, centisecond helpers, and coordinate transforms. */

import * as M from '../core/math.ts';

const CS360 = 360 * 360000;
const CS180 = 180 * 360000;

export const degnorm = (deg: number): number => M.degnorm(deg);
export const radnorm = (rad: number): number => M.radnorm(rad);

/** Distance from deg2 to deg1, normalised to [0, 360). */
export const difdegn = (deg1: number, deg2: number): number => M.degnorm(deg1 - deg2);
/** Distance from deg2 to deg1, normalised to [-180, 180). */
export const difdeg2n = (deg1: number, deg2: number): number => M.difdeg2n(deg1, deg2);
export function difrad2n(rad1: number, rad2: number): number {
  let d = M.radnorm(rad1 - rad2);
  if (d >= Math.PI) d -= 2 * Math.PI;
  return d;
}

/** Midpoint on the shorter arc between two longitudes. */
export function deg_midp(deg1: number, deg2: number): number {
  return M.degnorm(deg2 + M.difdeg2n(deg1, deg2) / 2);
}
export function rad_midp(rad1: number, rad2: number): number {
  return M.radnorm(rad2 + difrad2n(rad1, rad2) / 2);
}

/** Round half away from zero to an integer. */
export function d2l(x: number): number {
  return x >= 0 ? Math.floor(x + 0.5) : -Math.floor(0.5 - x);
}

export function csnorm(csec: number): number {
  let c = csec % CS360;
  if (c < 0) c += CS360;
  return c;
}
export const difcsn = (csec1: number, csec2: number): number => csnorm(csec1 - csec2);
export function difcs2n(csec1: number, csec2: number): number {
  let d = csnorm(csec1 - csec2);
  if (d >= CS180) d -= CS360;
  return d;
}

/** Round centiseconds to whole seconds, never rounding up into the next sign. */
export function csroundsec(csec: number): number {
  let t = Math.floor((csec + 50) / 100) * 100;
  const sign = 30 * 360000;
  if (t > 0 && t % sign === 0 && csec % sign !== 0) t = Math.floor(csec / 100) * 100;
  return t;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Degrees within the sign: " 4°17'36"" style. */
export function cs2degstr(csec: number): string {
  const totalSec = Math.trunc(csec / 100);
  let s = totalSec;
  const d = Math.trunc(s / 3600) % 30;
  s -= Math.trunc(s / 3600) * 3600;
  const m = Math.trunc(s / 60);
  s -= m * 60;
  return `${String(d).padStart(2, ' ')}°${pad2(m)}'${pad2(s)}`;
}

/** Longitude or latitude as "34N17'37", rounding to whole seconds. */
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

/** Time as "12:41:19"; with suppresszero, drops ":00" seconds. */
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

export const SPLIT = {
  ROUND_SEC: 1, ROUND_MIN: 2, ROUND_DEG: 4, ZODIACAL: 8, KEEP_SIGN: 16, KEEP_DEG: 32, NAKSHATRA: 1024,
} as const;

export interface SplitDeg { degree: number; minute: number; second: number; fraction: number; sign: number }

/** Split decimal degrees into degrees, minutes, seconds and sign. */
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

/** Rotate polar coordinates about the x axis by eps degrees (ecliptic/equatorial). */
export function cotrans(xpo: [number, number, number], eps: number): [number, number, number] {
  const v = M.fromPolar(xpo[0] * M.DEG, xpo[1] * M.DEG, xpo[2]);
  const r = M.toPolar(M.mxv(M.rotX(eps * M.DEG), v));
  return [r[0] * M.RAD, r[1] * M.RAD, xpo[2]];
}

/** As cotrans, also transforming the speed components. */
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
