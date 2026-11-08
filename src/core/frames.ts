/**
 * Reference frames: precession, nutation, obliquity, sidereal time.
 *
 * Precession uses the IAU 2006 (P03) Fukushima-Williams angles, which include
 * the ICRS frame bias. Nutation uses the IAU 2000B series as truncated by
 * Astronomy Engine. Formulas come from the IERS Conventions 2010 and
 * Capitaine et al. (2003).
 */

import * as AE from 'astronomy-engine';
import { ARCSEC, DEG, J2000, Mat3, Vec3, degnorm, mxm, mxv, mtxv, rotX, rotZ } from './math.ts';

const cent = (tt: number) => (tt - J2000) / 36525;

/** Mean obliquity of the ecliptic (IAU 2006), radians. */
export function meanObliquity(tt: number): number {
  const t = cent(tt);
  return (84381.406 + t * (-46.836769 + t * (-0.0001831 + t * (0.0020034 + t * (-0.000000576 + t * -0.0000000434))))) * ARCSEC;
}

/** Fukushima-Williams angles, radians. */
function fwAngles(tt: number) {
  const t = cent(tt);
  const gamb = (-0.052928 + t * (10.556378 + t * (0.4932044 + t * (-0.00031238 + t * (-0.000002788 + t * 0.000000026))))) * ARCSEC;
  const phib = (84381.412819 + t * (-46.811016 + t * (0.0511268 + t * (0.00053289 + t * (-0.00000044 + t * -0.0000000176))))) * ARCSEC;
  const psib = (-0.041775 + t * (5038.481484 + t * (1.5584175 + t * (-0.00018522 + t * (-0.000026452 + t * -0.0000000148))))) * ARCSEC;
  return { gamb, phib, psib, epsa: meanObliquity(tt) };
}

/**
 * Bias-precession matrix: rotates a vector from the ICRS (J2000 mean equator)
 * to the mean equator and equinox of date.
 */
export function precessionMatrix(tt: number): Mat3 {
  const { gamb, phib, psib, epsa } = fwAngles(tt);
  return mxm(rotX(-epsa), mxm(rotZ(-psib), mxm(rotX(phib), rotZ(gamb))));
}

const nutCache = { tt: NaN, dpsi: 0, deps: 0 };

/** Nutation in longitude and obliquity, radians. */
export function nutation(tt: number): { dpsi: number; deps: number } {
  if (nutCache.tt !== tt) {
    const time = AE.AstroTime.FromTerrestrialTime(tt - J2000);
    const tilt = AE.e_tilt(time);
    nutCache.tt = tt;
    nutCache.dpsi = tilt.dpsi * ARCSEC;
    nutCache.deps = tilt.deps * ARCSEC;
  }
  return { dpsi: nutCache.dpsi, deps: nutCache.deps };
}

export function trueObliquity(tt: number): number {
  return meanObliquity(tt) + nutation(tt).deps;
}

/** Nutation matrix: mean equator of date to true equator of date. */
export function nutationMatrix(tt: number): Mat3 {
  const eps = meanObliquity(tt);
  const { dpsi, deps } = nutation(tt);
  return mxm(rotX(-(eps + deps)), mxm(rotZ(-dpsi), rotX(eps)));
}

export interface FrameOptions {
  /** Skip precession and nutation; stay in the J2000 frame. */
  j2000?: boolean;
  /** Skip nutation; use the mean equator of date. */
  noNutation?: boolean;
}

/** ICRS vector to equatorial coordinates of the requested frame. */
export function icrsToEquatorOfDate(v: Vec3, tt: number, opt: FrameOptions = {}): Vec3 {
  if (opt.j2000) return v;
  let r = mxv(precessionMatrix(tt), v);
  if (!opt.noNutation) r = mxv(nutationMatrix(tt), r);
  return r;
}

export function equatorOfDateToIcrs(v: Vec3, tt: number, opt: FrameOptions = {}): Vec3 {
  if (opt.j2000) return v;
  let r = v;
  if (!opt.noNutation) r = mtxv(nutationMatrix(tt), r);
  return mtxv(precessionMatrix(tt), r);
}

/** Obliquity matching the frame (J2000 mean, mean of date, or true of date). */
export function frameObliquity(tt: number, opt: FrameOptions = {}): number {
  if (opt.j2000) return meanObliquity(J2000);
  return opt.noNutation ? meanObliquity(tt) : trueObliquity(tt);
}

/**
 * Greenwich mean sidereal time in degrees, IAU 2006 (ERA based).
 * Takes UT1 for the Earth rotation angle and TT for the precession part.
 */
export function gmstDeg(ut: number, tt: number): number {
  const du = ut - J2000;
  const era = 360 * (0.7790572732640 + 0.00273781191135448 * du + (du % 1));
  const t = cent(tt);
  const poly = (0.014506 + t * (4612.156534 + t * (1.3915817 + t * (-0.00000044 + t * (-0.000029956 + t * -0.0000000368))))) / 3600;
  return degnorm(era + poly);
}

/** Greenwich apparent sidereal time in degrees. */
export function gastDeg(ut: number, tt: number): number {
  const { dpsi } = nutation(tt);
  const ee = dpsi * Math.cos(meanObliquity(tt)) / DEG;
  return degnorm(gmstDeg(ut, tt) + ee);
}
