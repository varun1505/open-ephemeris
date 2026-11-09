/**
 * FK4 (B1950) to FK5 (J2000) for catalogue entries marked '1950'.
 *
 * Steps (Explanatory Supplement to the Astronomical Almanac, 1992, sec. 3.59;
 * Standish 1982): remove the elliptic aberration E-terms, rotate with the
 * FK4-to-FK5 matrix, and carry the position from epoch B1950 to J2000 with
 * the proper motion. The small time-dependent terms of the full 6x6 method
 * are left out; they change positions by well under 0.1".
 */

import { DEG, RAD, Vec3, dot, mxv, type Mat3, add, scale, sub, unit } from './math.ts';

/** E-terms of aberration at B1950, radians. */
const E_TERMS: Vec3 = [-1.62557e-6, -0.31919e-6, -0.13843e-6];

/** Position part of the Standish (1982) FK4 to FK5 matrix. */
const M: Mat3 = [
  [0.9999256782, -0.0111820611, -0.0048579477],
  [0.0111820610, 0.9999374784, -0.0000271765],
  [0.0048579479, -0.0000272474, 0.9999881997],
];

/** Julian years between B1950.0 and J2000.0. */
const B1950_TO_J2000_YEARS = (2451545.0 - 2433282.42345905) / 365.25;

export function fk4ToFk5(ra: number, dec: number, pmra: number, pmdec: number, rv: number, plx: number) {
  const a = ra * DEG, d = dec * DEG;
  const ca = Math.cos(a), sa = Math.sin(a), cd = Math.cos(d), sd = Math.sin(d);
  let r: Vec3 = [cd * ca, cd * sa, sd];
  // Remove the E-terms.
  r = unit(add(sub(r, E_TERMS), scale(r, dot(r, E_TERMS))));
  // Proper motion as a tangent vector (mas/yr), rotated with the position.
  const eRa: Vec3 = [-sa, ca, 0], eDec: Vec3 = [-sd * ca, -sd * sa, cd];
  const pmv = add(scale(eRa, pmra), scale(eDec, pmdec));
  const r5 = mxv(M, r), pm5 = mxv(M, pmv);
  // Move from epoch B1950 to J2000 along the proper motion.
  const masToRad = DEG / 3.6e6;
  const rJ = unit(add(r5, scale(pm5, masToRad * B1950_TO_J2000_YEARS)));
  const ra5 = Math.atan2(rJ[1], rJ[0]), dec5 = Math.asin(rJ[2]);
  const c2 = Math.cos(ra5), s2 = Math.sin(ra5), cd2 = Math.cos(dec5), sd2 = Math.sin(dec5);
  const pmra5 = dot(pm5, [-s2, c2, 0]);
  const pmdec5 = dot(pm5, [-sd2 * c2, -sd2 * s2, cd2]);
  let raDeg = ra5 * RAD;
  if (raDeg < 0) raDeg += 360;
  return { ra: raDeg, dec: dec5 * RAD, pmra: pmra5, pmdec: pmdec5, rv, plx };
}
