/**
 * Reference frames: precession, nutation, obliquity, sidereal time.
 *
 * Precession: the long-term model of Vondrak, Capitaine & Wallace (2011),
 * with ICRS frame bias (valid for +-200,000 years). Nutation: IAU 2000B.
 * Obliquity and sidereal time: IAU 2006 (Capitaine et al. 2003).
 */

import { ARCSEC, DEG, J2000, Mat3, Vec3, degnorm, mxm, mxv, mtxv, rotX, rotZ } from './math.ts';
import { ltpb, nut00b } from './erfa.ts';
import { memo } from './memo.ts';

const cent = (tt: number) => (tt - J2000) / 36525;

/** Mean obliquity of the ecliptic (IAU 2006), radians. */
export function meanObliquity(tt: number): number {
  const t = cent(tt);
  return (84381.406 + t * (-46.836769 + t * (-0.0001831 + t * (0.0020034 + t * (-0.000000576 + t * -0.0000000434))))) * ARCSEC;
}

/** Fukushima-Williams angles (IAU 2006), radians. Kept for reference and tests. */
export function fwAngles(tt: number) {
  const t = cent(tt);
  const gamb = (-0.052928 + t * (10.556378 + t * (0.4932044 + t * (-0.00031238 + t * (-0.000002788 + t * 0.000000026))))) * ARCSEC;
  const phib = (84381.412819 + t * (-46.811016 + t * (0.0511268 + t * (0.00053289 + t * (-0.00000044 + t * -0.0000000176))))) * ARCSEC;
  const psib = (-0.041775 + t * (5038.481484 + t * (1.5584175 + t * (-0.00018522 + t * (-0.000026452 + t * -0.0000000148))))) * ARCSEC;
  return { gamb, phib, psib, epsa: meanObliquity(tt) };
}

/** IAU 2006 bias-precession matrix (Fukushima-Williams). */
export function precessionMatrixP03(tt: number): Mat3 {
  const { gamb, phib, psib, epsa } = fwAngles(tt);
  return mxm(rotX(-epsa), mxm(rotZ(-psib), mxm(rotX(phib), rotZ(gamb))));
}

/**
 * Bias-precession matrix: rotates a vector from the ICRS (J2000 mean equator)
 * to the mean equator and equinox of date.
 */
export const precessionMatrix: (tt: number) => Mat3 = memo(16, ltpb);

const nut = memo(16, (tt: number) => nut00b(tt));

/** Nutation in longitude and obliquity, radians. */
export function nutation(tt: number): { dpsi: number; deps: number } {
  const [dpsi, deps] = nut(tt);
  return { dpsi, deps };
}

export function trueObliquity(tt: number): number {
  return meanObliquity(tt) + nutation(tt).deps;
}

/** Nutation matrix: mean equator of date to true equator of date. */
export const nutationMatrix: (tt: number) => Mat3 = memo(16, nutationMatrixRaw);

function nutationMatrixRaw(tt: number): Mat3 {
  const eps = meanObliquity(tt);
  const { dpsi, deps } = nutation(tt);
  return mxm(rotX(-(eps + deps)), mxm(rotZ(-dpsi), rotX(eps)));
}

export interface FrameOptions {
  /** Skip precession and nutation; stay in the J2000 frame. */
  j2000?: boolean;
  /** Skip nutation; use the mean equator of date. */
  noNutation?: boolean;
  /** With j2000: stay in the ICRS, without the frame bias. */
  icrs?: boolean;
}

/** ICRS vector to equatorial coordinates of the requested frame. */
export function icrsToEquatorOfDate(v: Vec3, tt: number, opt: FrameOptions = {}): Vec3 {
  // J2000 output is the mean J2000 frame: apply only the ICRS frame bias
  // (the precession matrix at J2000 is pure bias), unless ICRS is asked for.
  if (opt.j2000) return opt.icrs ? v : mxv(precessionMatrix(J2000), v);
  let r = mxv(precessionMatrix(tt), v);
  if (!opt.noNutation) r = mxv(nutationMatrix(tt), r);
  return r;
}

export function equatorOfDateToIcrs(v: Vec3, tt: number, opt: FrameOptions = {}): Vec3 {
  if (opt.j2000) return opt.icrs ? v : mtxv(precessionMatrix(J2000), v);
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
