/**
 * Horizontal coordinates and atmospheric refraction.
 *
 * Two refraction models, matching the two sweph entry points:
 *
 * - `refracSimple` (swe_refrac): Saemundsson (Sky & Telescope 1986) for
 *   true to apparent, and Bennett (J. Navigation 1982, with Meeus' small
 *   correction term) for apparent to true. Above 15 degrees true altitude the
 *   true-to-apparent side uses the classic tan z / tan^3 z series (Meeus,
 *   Astronomical Algorithms, ch. 16). Both are scaled by
 *   (P / 1010) * (283 / (273 + T)).
 *
 * - `refracExtended` (swe_refrac_extended): the low-altitude rational formula
 *   of the Explanatory Supplement (Bennett's fit), 0.97' cot h higher up,
 *   with the pressure factor (P - 80) / 930 and the temperature term
 *   1 + 8e-5 (R + 39)(T - 10). It also handles observers above sea level:
 *   the dip of the horizon uses the terrestrial refraction coefficient
 *   k ~ P / T^2 (0.0342 + lapse rate).
 *
 * The exact break points, cut-offs and the quirks listed below were found by
 * observing sweph's outputs, so results agree to rounding error.
 */

import { DEG, RAD, degnorm } from './math.ts';

export const SE_TRUE_TO_APP = 0;
export const SE_APP_TO_TRUE = 1;

/** Earth equatorial radius in metres, used for the horizon dip. */
const EARTH_RADIUS_M = 6378136.6;

// --- swe_refrac ----------------------------------------------------------------

/** Pressure and temperature scale of the simple model. */
const simpleScale = (press: number, temp: number) => (press / 1010) * (283 / (273 + temp));

/** True to apparent refraction in arcminutes for true altitude h (degrees), at 1010 mbar and 10 C. */
function simpleTrueToApp(h: number): number {
  if (h > 15) {
    const tz = Math.tan((90 - h) * DEG);
    return (58.276 * tz - 0.0824 * tz * tz * tz) / 60;
  }
  return 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * DEG);
}

/**
 * Apparent to true refraction in arcminutes for apparent altitude h.
 * Bennett's formula plus Meeus' correction -0.06' sin(14.7 R + 13). sweph
 * evaluates that sine with the argument in radians rather than degrees; we
 * do the same so results agree.
 */
function simpleAppToTrue(h: number): number {
  const arg = h + 7.31 / (h + 4.4);
  // Near the zenith the argument passes 90 degrees; sweph then applies none.
  if (arg >= 90) return 0;
  const r = 1 / Math.tan(arg * DEG);
  return r - 0.06 * Math.sin(14.7 * r + 13);
}

/** swe_refrac. Returns the converted altitude in degrees. */
export function refracSimple(inalt: number, press: number, temp: number, flag: number): number {
  const f = simpleScale(press, temp);
  if (flag === SE_TRUE_TO_APP) {
    const app = inalt + simpleTrueToApp(inalt) * f / 60;
    // A body whose apparent altitude would stay below 0 is left unrefracted.
    return app >= 0 ? app : inalt;
  }
  const tru = inalt - simpleAppToTrue(inalt) * f / 60;
  return tru >= 0 ? tru : inalt;
}

// --- swe_refrac_extended -------------------------------------------------------

/** Refraction in degrees for apparent altitude h, extended model. */
export function extendedRefraction(h: number, press: number, temp: number): number {
  let r: number;
  if (h > 17.904104732887) r = 0.97 / Math.tan(h * DEG);
  else r = (34.46 + 4.23 * h + 0.004 * h * h) / (1 + 0.505 * h + 0.0845 * h * h);
  r = ((press - 80) / 930) * r / (1 + 8e-5 * (r + 39) * (temp - 10));
  return r / 60;
}

/** Dip of the horizon in degrees (negative) for an observer at geoalt metres. */
export function horizonDip(geoalt: number, press: number, temp: number, lapse: number): number {
  const tk = temp + 273.15;
  const k = (60000 / 119) * press * (0.0342 + lapse) / (tk * tk);
  const geo = Math.acos(EARTH_RADIUS_M / (EARTH_RADIUS_M + geoalt)) * RAD;
  return -geo * Math.sqrt(1 - k);
}

export interface RefracExtendedResult {
  data: number;
  extended: [number, number, number, number];
}

/** swe_refrac_extended. */
export function refracExtended(
  inalt: number, geoalt: number, press: number, temp: number, lapse: number, flag: number,
): RefracExtendedResult {
  const dip = horizonDip(geoalt, press, temp, lapse);
  // Altitudes past the zenith are folded back, as sweph does.
  if (inalt > 90) inalt = 180 - inalt;
  if (flag === SE_TRUE_TO_APP) {
    // Solve app - R(app) = true by fixed-point iteration.
    let app = inalt;
    for (let i = 0; i < 100; i++) {
      const next = inalt + extendedRefraction(app, press, temp);
      if (Math.abs(next - app) < 1e-14) { app = next; break; }
      app = next;
    }
    const r = app - inalt;
    if (app >= dip) return { data: app, extended: [inalt, app, r, dip] };
    return { data: inalt, extended: [inalt, inalt, 0, dip] };
  }
  if (inalt <= dip) return { data: inalt, extended: [inalt, inalt, 0, dip] };
  const r = extendedRefraction(inalt, press, temp);
  const tru = inalt - r;
  return { data: tru, extended: [tru, inalt, r, dip] };
}

/** Standard-atmosphere pressure (mbar) at a height in metres. */
export function pressureAtHeight(h: number): number {
  return 1013.25 * Math.pow(1 - 0.0065 * h / 288, 5.255);
}

// --- coordinate rotations ---------------------------------------------------------

/**
 * Equatorial (RA, dec, degrees) to horizontal [azimuth, altitude], with the
 * azimuth measured from the south through west, as in sweph.
 */
export function equToHor(lstDeg: number, lat: number, ra: number, dec: number): [number, number] {
  const H = (lstDeg - ra) * DEG, ph = lat * DEG, de = dec * DEG;
  const sh = Math.sin(H), ch = Math.cos(H);
  const sd = Math.sin(de), cd = Math.cos(de), sp = Math.sin(ph), cp = Math.cos(ph);
  // Vector in a frame with x to the south, y to the west, z to the zenith.
  const x = ch * cd * sp - sd * cp;
  const y = sh * cd;
  const z = ch * cd * cp + sd * sp;
  const az = degnorm(Math.atan2(y, x) * RAD);
  const alt = Math.asin(Math.max(-1, Math.min(1, z))) * RAD;
  return [az, alt];
}

/** Inverse of equToHor: returns [ra, dec]. */
export function horToEqu(lstDeg: number, lat: number, az: number, alt: number): [number, number] {
  const A = az * DEG, h = alt * DEG, ph = lat * DEG;
  const x = Math.cos(A) * Math.cos(h), y = Math.sin(A) * Math.cos(h), z = Math.sin(h);
  const sp = Math.sin(ph), cp = Math.cos(ph);
  // Rotate back: x' (meridian, towards the equator) and z' (north pole).
  const xe = x * sp + z * cp;
  const ze = -x * cp + z * sp;
  const H = Math.atan2(y, xe) * RAD;
  const dec = Math.asin(Math.max(-1, Math.min(1, ze))) * RAD;
  return [degnorm(lstDeg - H), dec];
}
