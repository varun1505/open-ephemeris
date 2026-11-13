//! FK4 (B1950) to FK5 (J2000) for catalogue entries marked '1950'.
//!
//! Steps (Explanatory Supplement to the Astronomical Almanac, 1992, sec. 3.59;
//! Standish 1982): remove the elliptic aberration E-terms, rotate with the
//! FK4-to-FK5 matrix, and carry the position from epoch B1950 to J2000 with
//! the proper motion. The small time-dependent terms of the full 6x6 method
//! are left out; they change positions by well under 0.1".

use crate::math::{add, dot, mxv, scale, sub, unit, Mat3, Vec3, DEG, RAD};

/// E-terms of aberration at B1950, radians.
const E_TERMS: Vec3 = [-1.62557e-6, -0.31919e-6, -0.13843e-6];

/// Position part of the Standish (1982) FK4 to FK5 matrix.
const M: Mat3 = [
    [0.9999256782, -0.0111820611, -0.0048579477],
    [0.0111820610, 0.9999374784, -0.0000271765],
    [0.0048579479, -0.0000272474, 0.9999881997],
];

/// Julian years between B1950.0 and J2000.0.
const B1950_TO_J2000_YEARS: f64 = (2451545.0 - 2433282.42345905) / 365.25;

/// A star in the FK5 system: position in degrees, proper motion in mas/yr.
/// Radial velocity and parallax pass through unchanged.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Fk5 {
    pub ra: f64,
    pub dec: f64,
    pub pmra: f64,
    pub pmdec: f64,
    pub rv: f64,
    pub plx: f64,
}

pub fn fk4_to_fk5(ra: f64, dec: f64, pmra: f64, pmdec: f64, rv: f64, plx: f64) -> Fk5 {
    let a = ra * DEG;
    let d = dec * DEG;
    let (ca, sa, cd, sd) = (a.cos(), a.sin(), d.cos(), d.sin());
    let mut r: Vec3 = [cd * ca, cd * sa, sd];
    // Remove the E-terms.
    r = unit(add(sub(r, E_TERMS), scale(r, dot(r, E_TERMS))));
    // Proper motion as a tangent vector (mas/yr), rotated with the position.
    let e_ra: Vec3 = [-sa, ca, 0.0];
    let e_dec: Vec3 = [-sd * ca, -sd * sa, cd];
    let pmv = add(scale(e_ra, pmra), scale(e_dec, pmdec));
    let r5 = mxv(M, r);
    let pm5 = mxv(M, pmv);
    // Move from epoch B1950 to J2000 along the proper motion.
    let mas_to_rad = DEG / 3.6e6;
    let r_j = unit(add(r5, scale(pm5, mas_to_rad * B1950_TO_J2000_YEARS)));
    let ra5 = r_j[1].atan2(r_j[0]);
    let dec5 = r_j[2].asin();
    let (c2, s2, cd2, sd2) = (ra5.cos(), ra5.sin(), dec5.cos(), dec5.sin());
    let pmra5 = dot(pm5, [-s2, c2, 0.0]);
    let pmdec5 = dot(pm5, [-sd2 * c2, -sd2 * s2, cd2]);
    let mut ra_deg = ra5 * RAD;
    if ra_deg < 0.0 { ra_deg += 360.0; }
    Fk5 { ra: ra_deg, dec: dec5 * RAD, pmra: pmra5, pmdec: pmdec5, rv, plx }
}
