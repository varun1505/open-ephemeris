//! Dates, time scales, sidereal time, equation of time.

use crate::calc::{calc_tt, f as F};
use crate::frames::{gast_deg, gmst_deg};
use crate::math::degnorm;
use crate::time as T;
use crate::Result;
use std::f64::consts::PI;

/// A calendar date. `hour` is decimal hours (14.5 = 14:30).
pub type DateObject = T::CalendarDate;
/// A calendar date and time. `second` may have a fraction.
pub type DateObject2 = T::DateTime;

/// Result of `date_conversion`. `flag`: 0 for a valid date, -1 for an invalid one. `data`: Julian day.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DateConversion {
    pub flag: i32,
    pub data: f64,
}

/// Result of `deltat_ex`. `error`: always empty. `data`: Delta T in days.
#[derive(Debug, Clone, PartialEq)]
pub struct DeltatEx {
    pub error: String,
    pub data: f64,
}

/// Result of `utc_to_jd`. `data`: [0] Julian day in TT, [1] Julian day in UT.
#[derive(Debug, Clone, PartialEq)]
pub struct UtcToJd {
    pub flag: i32,
    pub error: String,
    pub data: [f64; 2],
}

/// Result of `time_equ`, `lmt_to_lat` and `lat_to_lmt`.
#[derive(Debug, Clone, PartialEq)]
pub struct TimeResult {
    pub flag: i32,
    pub error: String,
    pub data: f64,
}

/// A number as JavaScript prints it (`String(x)`).
fn js_num(x: f64) -> String {
    if x.is_nan() {
        return "NaN".to_string();
    }
    if x == 0.0 {
        return "0".to_string();
    }
    let sign = if x < 0.0 { "-" } else { "" };
    if x.is_infinite() {
        return format!("{sign}Infinity");
    }
    // Shortest digits that round-trip, and the decimal exponent.
    let e = format!("{:e}", x.abs());
    let (mant, exp) = e.split_once('e').unwrap();
    let digits: String = mant.chars().filter(|c| *c != '.').collect();
    let k = digits.len() as i32;
    let n = exp.parse::<i32>().unwrap() + 1;
    if k <= n && n <= 21 {
        return format!("{sign}{digits}{}", "0".repeat((n - k) as usize));
    }
    if 0 < n && n <= 21 {
        return format!("{sign}{}.{}", &digits[..n as usize], &digits[n as usize..]);
    }
    if -6 < n && n <= 0 {
        return format!("{sign}0.{}{digits}", "0".repeat((-n) as usize));
    }
    let es = if n - 1 < 0 { "-" } else { "+" };
    let ea = (n - 1).abs();
    if k == 1 {
        return format!("{sign}{digits}e{es}{ea}");
    }
    format!("{sign}{}.{}e{es}{ea}", &digits[..1], &digits[1..])
}

/// `x.toFixed(2)` as JavaScript prints it: an exact tie rounds away from zero.
fn to_fixed2(x: f64) -> String {
    if x.is_nan() {
        return "NaN".to_string();
    }
    if x.abs() >= 1e21 {
        return js_num(x);
    }
    let sign = if x < 0.0 { "-" } else { "" };
    let a = x.abs();
    let mut s = format!("{a:.2}");
    // format! rounds an exact tie to even. Ties are x.125 and x.625 (rounded
    // down by format!) and x.375 and x.875 (rounded up already).
    if a * 8.0 == (a * 8.0).floor() {
        let s3 = format!("{a:.3}");
        if s3.ends_with("125") || s3.ends_with("625") {
            // "x.125" becomes "x.13", "x.625" becomes "x.63".
            s = format!("{}3", &s3[..s3.len() - 2]);
        }
    }
    format!("{sign}{s}")
}

/// Julian day number for a calendar date and time.
///
/// The result is in whatever time scale you pass in: UT in gives a UT Julian day.
/// It does not check the date; use `date_conversion` or `utc_to_jd` for that.
///
/// `year`: year. Astronomical numbering: 1 BC is 0, 2 BC is -1.
/// `month`: month, 1-12.
/// `day`: day of the month.
/// `hour`: decimal hours, e.g. 13.75 for 13:45.
/// `gregflag`: `constants::SE_GREG_CAL` (1) for Gregorian, `constants::SE_JUL_CAL` (0) for Julian.
///
/// Returns the Julian day.
pub fn julday(year: f64, month: f64, day: f64, hour: f64, gregflag: i32) -> f64 {
    T::julday(year, month, day, hour, gregflag)
}

/// Calendar date for a Julian day. The reverse of `julday`.
///
/// `tjd`: Julian day.
/// `gregflag`: `constants::SE_GREG_CAL` (1) for Gregorian, `constants::SE_JUL_CAL` (0) for Julian.
///
/// Returns `{ year, month, day, hour }`, with `hour` in decimal hours.
pub fn revjul(tjd: f64, gregflag: i32) -> DateObject {
    T::revjul(tjd, gregflag)
}

/// Check a calendar date and convert it to a Julian day.
///
/// `year`: year (astronomical numbering).
/// `month`: month, 1-12.
/// `day`: day of the month.
/// `hour`: decimal hours.
/// `calendar`: "g" for Gregorian; anything else means Julian.
///
/// Returns `{ flag, data }`. `flag` is 0 for a valid date, -1 for an invalid one (e.g. 30 February). `data` is the Julian day.
pub fn date_conversion(year: f64, month: f64, day: f64, hour: f64, calendar: &str) -> DateConversion {
    let greg = if calendar == "g" { T::SE_GREG_CAL } else { T::SE_JUL_CAL };
    let jd = T::julday(year, month, day, hour, greg);
    let back = T::revjul(jd, greg);
    let ok = back.year == year && back.month == month && back.day == day;
    DateConversion { flag: if ok { 0 } else { -1 }, data: jd }
}

/// Day of the week for a Julian day: Monday = 0 ... Sunday = 6.
///
/// `jd`: Julian day.
///
/// Returns 0 (Monday) to 6 (Sunday).
pub fn day_of_week(jd: f64) -> i32 {
    T::day_of_week(jd)
}

/// Delta T (TT minus UT) for a UT Julian day, in days.
///
/// Add it to a UT Julian day to get TT. Uses the value from `set_delta_t_userdef` if one is set.
///
/// `tjd`: Julian day in UT.
///
/// Returns Delta T in days. Multiply by 86400 for seconds.
pub fn deltat(tjd: f64) -> f64 {
    T::deltat(tjd)
}

/// Delta T for a UT Julian day, in days. Same as `deltat`.
///
/// `tjd`: Julian day in UT.
/// `_ephe`: ephemeris flag. Ignored: open-ephemeris uses one Delta T model.
///
/// Returns `{ error, data }`. `data` is Delta T in days.
pub fn deltat_ex(tjd: f64, _ephe: i32) -> DeltatEx {
    DeltatEx { error: String::new(), data: T::deltat(tjd) }
}

/// Convert a UTC date and time to Julian days in TT and UT.
///
/// Handles leap seconds. Use this to turn a clock time into input for `calc` (TT) or `calc_ut` (UT).
///
/// `iyear`: year.
/// `imonth`: month, 1-12.
/// `iday`: day of the month.
/// `ihour`: hour, 0-23 (UTC, not local time; see `utc_time_zone`).
/// `imin`: minute, 0-59.
/// `dsec`: seconds, may have a fraction. 60 is allowed only during a leap second.
/// `gregflag`: `constants::SE_GREG_CAL` (1) for Gregorian, `constants::SE_JUL_CAL` (0) for Julian.
///
/// Returns `{ flag, error, data }`. `flag` is 0, or -1 for an invalid date or time (read `error`).
/// `data`: [0] Julian day in TT, [1] Julian day in UT.
pub fn utc_to_jd(iyear: f64, imonth: f64, iday: f64, ihour: f64, imin: f64, dsec: f64, gregflag: i32) -> UtcToJd {
    let check = T::revjul(T::julday(iyear, imonth, iday, 0.0, gregflag), gregflag);
    if check.year != iyear || check.month != imonth || check.day != iday {
        return UtcToJd {
            flag: -1,
            error: format!("invalid date: year = {}, month = {}, day = {}", js_num(iyear), js_num(imonth), js_num(iday)),
            data: [0.0, 0.0],
        };
    }
    if ihour < 0.0 || ihour > 23.0 || imin < 0.0 || imin > 59.0 || dsec < 0.0 || dsec >= 61.0 {
        return UtcToJd {
            flag: -1,
            error: format!("invalid time: {}:{}:{}", js_num(ihour), js_num(imin), to_fixed2(dsec)),
            data: [0.0, 0.0],
        };
    }
    let Some(r) = T::utc_to_jd(iyear, imonth, iday, ihour, imin, dsec, gregflag) else {
        let p = |n: f64| format!("{:0>2}", js_num(n));
        return UtcToJd {
            flag: -1,
            error: format!("invalid time (no leap second!): {}:{}:{:0>5}", p(ihour), p(imin), to_fixed2(dsec)),
            data: [0.0, 0.0],
        };
    };
    UtcToJd { flag: 0, error: String::new(), data: [r.et, r.ut] }
}

/// Convert a TT Julian day to a UTC date and time.
///
/// `tjd_et`: Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
/// `gregflag`: `constants::SE_GREG_CAL` (1) for Gregorian, `constants::SE_JUL_CAL` (0) for Julian.
///
/// Returns `{ year, month, day, hour, minute, second }` in UTC.
pub fn jdet_to_utc(tjd_et: f64, gregflag: i32) -> DateObject2 {
    T::jdet_to_utc(tjd_et, gregflag)
}

/// Convert a UT Julian day to a UTC date and time.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
/// `gregflag`: `constants::SE_GREG_CAL` (1) for Gregorian, `constants::SE_JUL_CAL` (0) for Julian.
///
/// Returns `{ year, month, day, hour, minute, second }` in UTC.
pub fn jdut1_to_utc(tjd_ut: f64, gregflag: i32) -> DateObject2 {
    T::jdut1_to_utc(tjd_ut, gregflag)
}

/// Shift a date and time by a time zone offset: local time to UTC.
///
/// Always uses the Gregorian calendar. To go from UTC to local time, pass the offset with the opposite sign.
///
/// `iyear`: year.
/// `imonth`: month, 1-12.
/// `iday`: day of the month.
/// `ihour`: hour, 0-23.
/// `imin`: minute, 0-59.
/// `dsec`: seconds, may have a fraction.
/// `d_timezone`: time zone offset in hours, east of Greenwich positive (India is 5.5).
///
/// Returns `{ year, month, day, hour, minute, second }` with the offset removed.
pub fn utc_time_zone(iyear: f64, imonth: f64, iday: f64, ihour: f64, imin: f64, dsec: f64, d_timezone: f64) -> DateObject2 {
    T::utc_time_zone(iyear, imonth, iday, ihour, imin, dsec, d_timezone)
}

/// Greenwich apparent sidereal time, in hours.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// Returns sidereal time in hours, 0-24. Add east longitude / 15 for local sidereal time.
pub fn sidtime(tjd_ut: f64) -> f64 {
    gast_deg(tjd_ut, T::ut_to_tt(tjd_ut)) / 15.0
}

/// Greenwich sidereal time in hours, with your own obliquity and nutation.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
/// `eps`: obliquity of the ecliptic in degrees.
/// `nut`: nutation in longitude in degrees.
///
/// Returns sidereal time in hours, 0-24.
pub fn sidtime0(tjd_ut: f64, eps: f64, nut: f64) -> f64 {
    let gmst = gmst_deg(tjd_ut, T::ut_to_tt(tjd_ut));
    degnorm(gmst + nut * (eps * PI / 180.0).cos()) / 15.0
}

/// Equation of time E = LAT - LMT, in days.
fn equation_of_time(ut: f64) -> Result<f64> {
    let tt = T::ut_to_tt(ut);
    let ra = calc_tt(tt, 0, F::EQUATORIAL)?.data[0];
    let ha = degnorm(gast_deg(ut, tt) - ra);
    let lat = ha / 15.0 + 12.0;
    let lmt = ((ut + 0.5) % 1.0) * 24.0;
    let mut e = lat - lmt;
    while e > 12.0 {
        e -= 24.0;
    }
    while e < -12.0 {
        e += 24.0;
    }
    Ok(e / 24.0)
}

/// Equation of time: local apparent time minus local mean time.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// Returns `{ flag, error, data }`. `data` is the difference in days (multiply by 1440 for minutes).
pub fn time_equ(tjd_ut: f64) -> Result<TimeResult> {
    Ok(TimeResult { flag: 0, error: String::new(), data: equation_of_time(tjd_ut)? })
}

/// Convert local mean time to local apparent (sundial) time.
///
/// `tjd_lmt`: local mean time as a Julian day.
/// `geolon`: longitude in degrees, east positive.
///
/// Returns `{ flag, error, data }`. `data` is local apparent time as a Julian day.
pub fn lmt_to_lat(tjd_lmt: f64, geolon: f64) -> Result<TimeResult> {
    let ut = tjd_lmt - geolon / 360.0;
    Ok(TimeResult { flag: 0, error: String::new(), data: tjd_lmt + equation_of_time(ut)? })
}

/// Convert local apparent (sundial) time to local mean time.
///
/// `tjd_lat`: local apparent time as a Julian day.
/// `geolon`: longitude in degrees, east positive.
///
/// Returns `{ flag, error, data }`. `data` is local mean time as a Julian day.
pub fn lat_to_lmt(tjd_lat: f64, geolon: f64) -> Result<TimeResult> {
    let mut lmt = tjd_lat;
    for _ in 0..3 {
        lmt = tjd_lat - equation_of_time(lmt - geolon / 360.0)?;
    }
    Ok(TimeResult { flag: 0, error: String::new(), data: lmt })
}
