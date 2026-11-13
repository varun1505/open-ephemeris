//! swe_azalt and swe_azalt_rev: equatorial or ecliptic coordinates to and from the horizon.

use crate::frames::{gast_deg, true_obliquity};
use crate::horizon::{equ_to_hor, hor_to_equ, pressure_at_height, refrac_extended, SE_TRUE_TO_APP};
use crate::math::{degnorm, ecl_to_equ, equ_to_ecl, from_polar, to_polar, DEG, RAD};
use crate::state;
use crate::time::ut_to_tt;

pub const SE_ECL2HOR: i32 = 0;
pub const SE_EQU2HOR: i32 = 1;
pub const SE_HOR2ECL: i32 = 0;
pub const SE_HOR2EQU: i32 = 1;

/// Ecliptic of date (true obliquity) to equatorial [ra, dec], degrees.
pub fn ecl_to_equ_deg(lon: f64, lat: f64, eps: f64) -> [f64; 2] {
    let v = to_polar(ecl_to_equ(from_polar(lon * DEG, lat * DEG, 1.0), eps));
    [v[0] * RAD, v[1] * RAD]
}

pub fn equ_to_ecl_deg(ra: f64, dec: f64, eps: f64) -> [f64; 2] {
    let v = to_polar(equ_to_ecl(from_polar(ra * DEG, dec * DEG, 1.0), eps));
    [v[0] * RAD, v[1] * RAD]
}

/// Local apparent sidereal time in degrees.
pub fn local_sidereal_deg(ut: f64, tt: f64, lon: f64) -> f64 {
    degnorm(gast_deg(ut, tt) + lon)
}

/// `geopos` is [longitude, latitude, height]; `xin` is [lon or RA, lat or dec].
/// Returns [azimuth, true altitude, apparent altitude].
pub fn azalt_core(ut: f64, flag: i32, geopos: [f64; 3], atpress: f64, attemp: f64, xin: [f64; 2]) -> [f64; 3] {
    let tt = ut_to_tt(ut);
    let [mut ra, mut dec] = xin;
    if flag == SE_ECL2HOR {
        [ra, dec] = ecl_to_equ_deg(ra, dec, true_obliquity(tt));
    }
    let [lon, lat, height] = geopos;
    let [az, alt] = equ_to_hor(local_sidereal_deg(ut, tt, lon), lat, ra, dec);
    // A pressure of zero means: estimate it from the observer's height.
    let press = if atpress == 0.0 { pressure_at_height(height) } else { atpress };
    let app = refrac_extended(alt, height, press, attemp, state::lapse_rate(), SE_TRUE_TO_APP).data;
    [az, alt, app]
}

/// `xin` is [azimuth, true altitude]. Returns [lon or RA, lat or dec].
pub fn azalt_rev_core(ut: f64, flag: i32, geopos: [f64; 3], xin: [f64; 2]) -> [f64; 2] {
    let tt = ut_to_tt(ut);
    let [ra, dec] = hor_to_equ(local_sidereal_deg(ut, tt, geopos[0]), geopos[1], xin[0], xin[1]);
    if flag == SE_HOR2EQU {
        return [ra, dec];
    }
    equ_to_ecl_deg(ra, dec, true_obliquity(tt))
}
