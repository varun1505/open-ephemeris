//! Calendar and time scales: Julian day numbers, Delta T, UTC with leap seconds.

use crate::deltat_data::{
    OBSERVED_1955, OBSERVED_1955_START, SMH2016, USNO_MONTHLY, USNO_START_MONTH, USNO_START_YEAR as USNO_FIRST_YEAR,
};
use crate::state;

pub const SE_JUL_CAL: i32 = 0;
pub const SE_GREG_CAL: i32 = 1;

// Shifting by whole 400-year (Gregorian) or 4-year (Julian) cycles keeps the
// classic algorithms in their valid range for any year.
const GREG_CYCLE_YEARS: f64 = 4000.0;
const GREG_CYCLE_DAYS: f64 = 1460970.0;
const JUL_CYCLE_YEARS: f64 = 4000.0;
const JUL_CYCLE_DAYS: f64 = 1461000.0;

/// Julian day number for a calendar date. `hour` is decimal hours.
pub fn julday(year: f64, month: f64, day: f64, hour: f64, gregflag: i32) -> f64 {
    let greg = gregflag == SE_GREG_CAL;
    let mut shift = 0.0;
    let mut y = year;
    while y < -4000.0 {
        y += if greg { GREG_CYCLE_YEARS } else { JUL_CYCLE_YEARS };
        shift += 1.0;
    }
    let mut m = month;
    if m <= 2.0 {
        y -= 1.0;
        m += 12.0;
    }
    let mut b = 0.0;
    if greg {
        let a = (y / 100.0).floor();
        b = 2.0 - a + (a / 4.0).floor();
    }
    let jd = (365.25 * (y + 4716.0)).floor() + (30.6001 * (m + 1.0)).floor() + day + b - 1524.5 + hour / 24.0;
    jd - shift * if greg { GREG_CYCLE_DAYS } else { JUL_CYCLE_DAYS }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CalendarDate {
    pub year: f64,
    pub month: f64,
    pub day: f64,
    pub hour: f64,
}

/// Calendar date for a Julian day number.
pub fn revjul(jd: f64, gregflag: i32) -> CalendarDate {
    let greg = gregflag == SE_GREG_CAL;
    let mut shift = 0.0;
    let mut j = jd;
    while j < 0.0 {
        j += if greg { GREG_CYCLE_DAYS } else { JUL_CYCLE_DAYS };
        shift += 1.0;
    }
    let jp = j + 0.5;
    let z = jp.floor();
    let f = jp - z;
    let mut a = z;
    if greg {
        let alpha = ((z - 1867216.25) / 36524.25).floor();
        a = z + 1.0 + alpha - (alpha / 4.0).floor();
    }
    let b = a + 1524.0;
    let c = ((b - 122.1) / 365.25).floor();
    let d = (365.25 * c).floor();
    let e = ((b - d) / 30.6001).floor();
    let dayf = b - d - (30.6001 * e).floor() + f;
    let day = dayf.floor();
    let month = if e < 14.0 { e - 1.0 } else { e - 13.0 };
    let mut year = if month > 2.0 { c - 4716.0 } else { c - 4715.0 };
    year -= shift * if greg { GREG_CYCLE_YEARS } else { JUL_CYCLE_YEARS };
    CalendarDate { year, month, day, hour: (dayf - day) * 24.0 }
}

/// Decimal year for a Julian day, in the Gregorian sense used by Delta T tables.
fn decimal_year(jd: f64) -> f64 {
    2000.0 + (jd - 2451544.5) / 365.2425
}

/// Long-term parabola of SMH2016.
fn smh_parabola(y: f64) -> f64 {
    let u = (y - 1825.0) / 100.0;
    -320.0 + 32.5 * u * u
}

fn smh_spline(y: f64) -> f64 {
    for &[k0, k1, a0, a1, a2, a3] in SMH2016.iter() {
        if y >= k0 && y < k1 {
            let t = (y - k0) / (k1 - k0);
            return a0 + t * (a1 + t * (a2 + t * a3));
        }
    }
    let last = SMH2016[SMH2016.len() - 1];
    last[2] + last[3] + last[4] + last[5]
}

const BLEND_START: f64 = 1952.4;

fn spline_start() -> f64 { SMH2016[0][0] }
fn usno_start_year() -> f64 { USNO_FIRST_YEAR + (USNO_START_MONTH - 1.0) / 12.0 }
fn usno_end_year() -> f64 { usno_start_year() + (USNO_MONTHLY.len() - 1) as f64 / 12.0 }
fn usno_last() -> f64 { USNO_MONTHLY[USNO_MONTHLY.len() - 1] }
/// Seconds per year.
fn usno_slope() -> f64 { usno_last() - USNO_MONTHLY[USNO_MONTHLY.len() - 13] }

/// Before the spline: the long-term parabola, shifted to join the spline.
fn past_offset() -> f64 { smh_spline(spline_start()) - smh_parabola(spline_start()) }

/// Tidal correction before 1955. Historical Delta T depends on the Moon's
/// tidal acceleration (ndot) assumed by the lunar ephemeris. The standard
/// adjustment (Explanatory Supplement, 3rd ed., sec. 3.6; Morrison & Stephenson
/// 2004) is -0.91072 * (ndot - ndot0) * ((y - 1955) / 100)^2 seconds, where
/// ndot0 = -25.85 is the value the Stephenson-Morrison-Hohenkerk 2016 model
/// assumes. The default ndot is -25.936, the value of the DE431-based files
/// sweph uses; set_tid_acc changes it.
pub const TIDAL_DEFAULT: f64 = -25.936;
const SMH_NDOT: f64 = -25.85;
const SE_TIDAL_AUTOMATIC: f64 = 999999.0;

fn tidal(y: f64) -> f64 {
    if y >= 1955.0 { return 0.0; }
    let acc = state::tid_acc();
    let ndot = if acc == SE_TIDAL_AUTOMATIC { TIDAL_DEFAULT } else { acc };
    let t = (y - 1955.0) / 100.0;
    -0.91072 * (ndot - SMH_NDOT) * t * t
}

// After the observations: blend from the last observed value into the parabola
// with a linear correction. Any future Delta T is a prediction.
const FAR_START: f64 = 2500.0;
const FAR_SLOPE: f64 = -1.1381;
const FAR_AT_5000: f64 = -3150.71;
fn far(y: f64) -> f64 { smh_parabola(y) + FAR_AT_5000 + FAR_SLOPE * (y - 5000.0) }
fn far_slope(y: f64) -> f64 { 2.0 * 32.5 * (y - 1825.0) / 10000.0 + FAR_SLOPE }

fn hermite(y: f64, y0: f64, v0: f64, s0: f64, y1: f64, v1: f64, s1: f64) -> f64 {
    let h = y1 - y0;
    let t = (y - y0) / h;
    let t2 = t * t;
    let t3 = t2 * t;
    (2.0 * t3 - 3.0 * t2 + 1.0) * v0 + (t3 - 2.0 * t2 + t) * h * s0 + (-2.0 * t3 + 3.0 * t2) * v1 + (t3 - t2) * h * s1
}

/// Delta T = TT - UT in seconds for a decimal year.
pub fn delta_t_seconds_for_year(y: f64) -> f64 {
    if y < spline_start() { return smh_parabola(y) + past_offset() + tidal(y); }
    if y < BLEND_START { return smh_spline(y) + tidal(y); }
    if y < OBSERVED_1955_START {
        // Join the spline to the observed series without a jump.
        let s0 = (smh_spline(BLEND_START + 0.01) + tidal(BLEND_START + 0.01) - smh_spline(BLEND_START) - tidal(BLEND_START)) / 0.01;
        let s1 = OBSERVED_1955[1] - OBSERVED_1955[0];
        return hermite(y, BLEND_START, smh_spline(BLEND_START) + tidal(BLEND_START), s0, OBSERVED_1955_START, OBSERVED_1955[0], s1);
    }
    if y < usno_start_year() {
        let x = y - OBSERVED_1955_START;
        let i = (x.floor() as usize).min(OBSERVED_1955.len() - 2);
        let f = x - i as f64;
        return OBSERVED_1955[i] * (1.0 - f) + OBSERVED_1955[i + 1] * f;
    }
    if y <= usno_end_year() {
        let x = (y - usno_start_year()) * 12.0;
        let i = (x.floor() as usize).min(USNO_MONTHLY.len() - 2);
        let f = x - i as f64;
        return USNO_MONTHLY[i] * (1.0 - f) + USNO_MONTHLY[i + 1] * f;
    }
    if y < FAR_START {
        return hermite(y, usno_end_year(), usno_last(), usno_slope(), FAR_START, far(FAR_START), far_slope(FAR_START));
    }
    far(y)
}

/// Delta T in days for a Julian day in UT, honouring a user-defined value.
pub fn deltat(jd_ut: f64) -> f64 {
    if let Some(d) = state::delta_t_user_def() { return d; }
    delta_t_seconds_for_year(decimal_year(jd_ut)) / 86400.0
}

pub fn ut_to_tt(jd_ut: f64) -> f64 { jd_ut + deltat(jd_ut) }

/// Inverse of ut_to_tt by fixed-point iteration.
pub fn tt_to_ut(jd_tt: f64) -> f64 {
    let mut ut = jd_tt - deltat(jd_tt);
    for _ in 0..3 { ut = jd_tt - deltat(ut); }
    ut
}

/// Monday = 0 ... Sunday = 6.
pub fn day_of_week(jd: f64) -> i32 {
    ((((jd - 2433282.0 - 1.5).floor() % 7.0) + 7.0) % 7.0) as i32
}

/// Leap seconds: dates (as YYYYMMDD) at which TAI - UTC increased by one second.
/// Before 1972 UTC is treated as UT1.
const LEAP_DATES: [f64; 27] = [
    19720701.0, 19730101.0, 19740101.0, 19750101.0, 19760101.0, 19770101.0, 19780101.0, 19790101.0,
    19800101.0, 19810701.0, 19820701.0, 19830701.0, 19850701.0, 19880101.0, 19900101.0, 19910101.0,
    19920701.0, 19930701.0, 19940701.0, 19960101.0, 19970701.0, 19990101.0, 20060101.0, 20090101.0,
    20120701.0, 20150701.0, 20170101.0,
];
/// TAI - UTC on 1972-01-01.
const TAI_UTC_1972: f64 = 10.0;
const TT_TAI: f64 = 32.184;
const JD_1972: f64 = 2441317.5;

fn tai_minus_utc(ymd: f64) -> f64 {
    let mut n = TAI_UTC_1972;
    for &d in LEAP_DATES.iter() {
        if ymd >= d { n += 1.0; }
    }
    n
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct JdPair {
    pub et: f64,
    pub ut: f64,
}

/// UTC calendar date to [TT, UT1] Julian days. Returns None when the seconds
/// value is invalid for that date.
pub fn utc_to_jd(y: f64, m: f64, d: f64, h: f64, min: f64, sec: f64, gregflag: i32) -> Option<JdPair> {
    let jd0 = julday(y, m, d, 0.0, gregflag);
    let ymd = y * 10000.0 + m * 100.0 + d;
    if jd0 < JD_1972 || gregflag != SE_GREG_CAL {
        let ut = jd0 + (h + min / 60.0 + sec / 3600.0) / 24.0;
        return Some(JdPair { ut, et: ut + deltat(ut) });
    }
    if sec >= 60.0 {
        // A 60th second is only valid on the last minute of a leap-second day.
        let next = revjul(jd0 + 1.0, gregflag);
        let next_ymd = next.year * 10000.0 + next.month * 100.0 + next.day;
        if !(h == 23.0 && min == 59.0 && tai_minus_utc(next_ymd) > tai_minus_utc(ymd) && sec < 61.0) {
            return None;
        }
    }
    let dat = tai_minus_utc(ymd);
    let et = jd0 + (h * 3600.0 + min * 60.0 + sec + dat + TT_TAI) / 86400.0;
    Some(JdPair { et, ut: tt_to_ut(et) })
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DateTime {
    pub year: f64,
    pub month: f64,
    pub day: f64,
    pub hour: f64,
    pub minute: f64,
    pub second: f64,
}

fn split_day(jd: f64, gregflag: i32, extra_second: f64) -> DateTime {
    let r = revjul(jd, gregflag);
    let mut secs = r.hour * 3600.0 + extra_second;
    let hour = (secs / 3600.0).floor();
    secs -= hour * 3600.0;
    let minute = (secs / 60.0).floor();
    DateTime { year: r.year, month: r.month, day: r.day, hour, minute, second: secs - minute * 60.0 }
}

/// TT Julian day to a UTC calendar date.
pub fn jdet_to_utc(et: f64, gregflag: i32) -> DateTime {
    let ut = tt_to_ut(et);
    if ut < JD_1972 || gregflag != SE_GREG_CAL { return split_day(ut, gregflag, 0.0); }
    // A UTC day D starts at TAI = D + (TAI-UTC on D). Find the day that contains
    // this instant, then count seconds from its start. On a day that ends with a
    // leap second the count runs to 86401, and the last second reads 23:59:60.
    let tai = et - TT_TAI / 86400.0;
    let dat_of = |day_start: f64| {
        let r = revjul(day_start, gregflag);
        tai_minus_utc(r.year * 10000.0 + r.month * 100.0 + r.day)
    };
    let mut day = (tai - 0.5).floor() + 0.5;
    if tai < day + dat_of(day) / 86400.0 { day -= 1.0; }
    let secs = (tai - day) * 86400.0 - dat_of(day);
    // 1e-4 s absorbs the rounding of a Julian day stored as a double.
    let leap_day = dat_of(day + 1.0) > dat_of(day);
    if leap_day && secs >= 86400.0 - 1e-4 {
        let r = revjul(day, gregflag);
        return DateTime { year: r.year, month: r.month, day: r.day, hour: 23.0, minute: 59.0, second: 60.0 + (secs - 86400.0).max(0.0) };
    }
    split_day(day + secs / 86400.0, gregflag, 0.0)
}

pub fn jdut1_to_utc(ut: f64, gregflag: i32) -> DateTime {
    jdet_to_utc(ut + deltat(ut), gregflag)
}

/// Shift a local date-time by a time zone (hours east of UTC) to get UTC.
pub fn utc_time_zone(y: f64, m: f64, d: f64, h: f64, min: f64, sec: f64, tz: f64) -> DateTime {
    let whole = sec.floor();
    let frac = sec - whole;
    let jd = julday(y, m, d, 0.0, SE_GREG_CAL) + (h * 3600.0 + min * 60.0 + whole - tz * 3600.0) / 86400.0;
    let r = split_day(jd + 1e-9, SE_GREG_CAL, 0.0);
    DateTime { second: (r.second + 1e-6).floor() + frac, ..r }
}
