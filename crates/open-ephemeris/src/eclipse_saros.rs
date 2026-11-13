//! Saros series and member numbers.
//!
//! Eclipses one saros (223 mean lunations, 6585.32 days) apart belong to the same
//! series. Given the date of a series' first eclipse, member m falls near
//! first + (m - 1) * saros. Like sweph, a date gets the series whose predicted
//! member lies within two days of it, with no check on the series length, and
//! -99999999 otherwise. sweph knows solar series 0-180 and lunar series 1-180.

use crate::eclipse_saros_data::{LUNAR_SAROS_FIRST, LUNAR_SAROS_START, SOLAR_SAROS_FIRST, SOLAR_SAROS_START};
use crate::math::js_round;

pub const NO_SAROS: i32 = -99999999;
const SAROS_DAYS: f64 = 223.0 * 29.530588861;
const WINDOW: f64 = 2.0;

fn lookup(starts: &[f64], first: i32, jd: f64) -> [i32; 2] {
    for (i, &start) in starts.iter().enumerate() {
        let n = js_round((jd - start) / SAROS_DAYS);
        if n < 0.0 { continue; }
        if (jd - (start + n * SAROS_DAYS)).abs() < WINDOW { return [first + i as i32, (n + 1.0) as i32]; }
    }
    [NO_SAROS, NO_SAROS]
}

/// Saros number and member for a solar eclipse at tjd_ut.
pub fn solar_saros(tjd_ut: f64) -> [i32; 2] {
    lookup(&SOLAR_SAROS_START, SOLAR_SAROS_FIRST, tjd_ut)
}

/// Saros number and member for a lunar eclipse at tjd_ut.
pub fn lunar_saros(tjd_ut: f64) -> [i32; 2] {
    lookup(&LUNAR_SAROS_START, LUNAR_SAROS_FIRST, tjd_ut)
}
