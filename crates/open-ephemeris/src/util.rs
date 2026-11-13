//! Angle arithmetic, centisecond helpers, and coordinate transforms.

use std::f64::consts::PI;

use crate::math as m;

const CS360: i32 = 360 * 360000;
const CS180: i32 = 180 * 360000;

/// Bring an angle into the range [0, 360) degrees.
///
/// `deg`: angle in degrees.
/// Returns the same angle, 0 <= result < 360.
pub fn degnorm(deg: f64) -> f64 { m::degnorm(deg) }

/// Bring an angle into the range [0, 2*pi) radians.
///
/// `rad`: angle in radians.
/// Returns the same angle, 0 <= result < 2*pi.
pub fn radnorm(rad: f64) -> f64 { m::radnorm(rad) }

/// Angle from deg2 forward to deg1, in [0, 360) degrees.
///
/// Returns deg1 - deg2, normalised to [0, 360).
pub fn difdegn(deg1: f64, deg2: f64) -> f64 { m::degnorm(deg1 - deg2) }

/// Signed shortest angle from deg2 to deg1, in [-180, 180) degrees.
///
/// Returns deg1 - deg2, normalised to [-180, 180). Positive when deg1 is ahead.
pub fn difdeg2n(deg1: f64, deg2: f64) -> f64 { m::difdeg2n(deg1, deg2) }

/// Signed shortest angle from rad2 to rad1, in [-pi, pi) radians.
///
/// Returns rad1 - rad2, normalised to [-pi, pi).
pub fn difrad2n(rad1: f64, rad2: f64) -> f64 {
    let mut d = m::radnorm(rad1 - rad2);
    if d >= PI { d -= 2.0 * PI; }
    d
}

/// Midpoint of two longitudes, on the shorter arc.
///
/// Returns the midpoint in degrees, [0, 360). For example, 350 and 10 give 0.
pub fn deg_midp(deg1: f64, deg2: f64) -> f64 {
    m::degnorm(deg2 + m::difdeg2n(deg1, deg2) / 2.0)
}

/// Midpoint of two angles in radians, on the shorter arc.
///
/// Returns the midpoint in radians, [0, 2*pi).
pub fn rad_midp(rad1: f64, rad2: f64) -> f64 {
    m::radnorm(rad2 + difrad2n(rad1, rad2) / 2.0)
}

/// Round to the nearest integer, halves away from zero.
///
/// Returns the rounded integer. 2.5 gives 3, -2.5 gives -3.
pub fn d2l(x: f64) -> i32 {
    (if x >= 0.0 { (x + 0.5).floor() } else { -(0.5 - x).floor() }) as i32
}

/// Bring an angle in centiseconds into [0, 360 degrees).
///
/// `csec`: centiseconds of arc (1 degree = 360000).
/// Returns centiseconds, 0 <= result < 129600000.
pub fn csnorm(csec: i32) -> i32 {
    let mut c = csec % CS360;
    if c < 0 { c += CS360; }
    c
}

/// The same as csnorm, for a value that may not fit in 32 bits.
fn csnorm64(csec: i64) -> i32 {
    let mut c = csec % CS360 as i64;
    if c < 0 { c += CS360 as i64; }
    c as i32
}

/// Angle from csec2 forward to csec1, in centiseconds, [0, 360 degrees).
///
/// Returns csec1 - csec2, normalised to [0, 360 degrees).
pub fn difcsn(csec1: i32, csec2: i32) -> i32 {
    // The difference of two i32 can overflow; JavaScript numbers do not.
    csnorm64(csec1 as i64 - csec2 as i64)
}

/// Signed shortest angle from csec2 to csec1, in centiseconds, [-180, 180 degrees).
///
/// Returns csec1 - csec2, normalised to [-180, 180 degrees).
pub fn difcs2n(csec1: i32, csec2: i32) -> i32 {
    let mut d = csnorm64(csec1 as i64 - csec2 as i64);
    if d >= CS180 { d -= CS360; }
    d
}

/// Round centiseconds to whole arcseconds, never rounding up into the next sign.
///
/// 29°59'59.7" stays 29°59'59", so it does not turn into 0° of the next sign.
/// `csec`: centiseconds of arc (1 degree = 360000).
/// Returns centiseconds, a multiple of 100.
pub fn csroundsec(csec: i32) -> i32 {
    // Math.floor(a / 100) is div_euclid(100). i64 keeps csec + 50 from overflowing.
    let csec = csec as i64;
    let mut t = (csec + 50).div_euclid(100) * 100;
    let sign: i64 = 30 * 360000;
    if t > 0 && t % sign == 0 && csec % sign != 0 { t = csec.div_euclid(100) * 100; }
    t as i32
}

/// Format centiseconds as degrees within the sign, e.g. " 4°17'36".
///
/// The degrees wrap at 30, so the sign is not shown.
/// `csec`: centiseconds of arc (1 degree = 360000).
/// Returns a string like " 4°17'36". Seconds are truncated, not rounded.
pub fn cs2degstr(csec: i32) -> String {
    // Integer division truncates, as Math.trunc does.
    let total_sec = csec / 100;
    let mut s = total_sec;
    let d = (s / 3600) % 30;
    s -= (s / 3600) * 3600;
    let m = s / 60;
    s -= m * 60;
    format!("{d:>2}°{m:02}'{s:02}")
}

/// Format centiseconds as a longitude or latitude, e.g. "34N17'37".
///
/// Rounds to whole seconds and leaves out zero seconds.
/// `csec`: centiseconds of arc (1 degree = 360000).
/// `pchar`: letter for positive values, e.g. 'N' or 'E'.
/// `mchar`: letter for negative values, e.g. 'S' or 'W'.
/// Returns a string like "34N17'37" or "8W05".
pub fn cs2lonlatstr(csec: i32, pchar: char, mchar: char) -> String {
    let ch = if csec < 0 { mchar } else { pchar };
    let mut t = ((csec as i64).abs() + 50) / 100;
    let d = t / 3600;
    t -= d * 3600;
    let m = t / 60;
    let s = t - m * 60;
    let mut out = format!("{d}{ch}{m:02}");
    if s != 0 { out += &format!("'{s:02}"); }
    out
}

/// Format centiseconds as a time, e.g. "12:41:19".
///
/// Here centiseconds count time: 1 hour = 360000.
/// `csec`: time in centiseconds of a second. Wraps at 24 hours.
/// `sep`: separator, e.g. ':'.
/// `suppresszero`: true to leave out seconds when they are 0.
/// Returns a string like "12:41:19" or "12:41".
pub fn cs2timestr(csec: i32, sep: char, suppresszero: bool) -> String {
    let mut t = (csec as i64 + 50).div_euclid(100);
    t = t.rem_euclid(86400);
    let h = t / 3600;
    t -= h * 3600;
    let m = t / 60;
    let s = t - m * 60;
    let mut out = format!("{h:02}{sep}{m:02}");
    if !(suppresszero && s == 0) { out += &format!("{sep}{s:02}"); }
    out
}

/// Internal: `SE_SPLIT_DEG_*` bit values for `split_deg`.
pub mod split {
    pub const ROUND_SEC: i32 = 1;
    pub const ROUND_MIN: i32 = 2;
    pub const ROUND_DEG: i32 = 4;
    pub const ZODIACAL: i32 = 8;
    pub const KEEP_SIGN: i32 = 16;
    pub const KEEP_DEG: i32 = 32;
    pub const NAKSHATRA: i32 = 1024;
}

/// Result of `split_deg`. `sign` is the zodiac sign (0-11) or nakshatra (0-26)
/// when you ask for one, otherwise +1 or -1 for the sign of the input.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SplitDeg {
    pub degree: i32,
    pub minute: i32,
    pub second: i32,
    pub fraction: f64,
    pub sign: i32,
}

/// Split decimal degrees into degrees, minutes, seconds and sign.
///
/// `ddeg`: angle in decimal degrees.
/// `roundflag`: sum of `SE_SPLIT_DEG_*` flags, or 0:
///   `ROUND_SEC` / `ROUND_MIN` / `ROUND_DEG` round to that unit;
///   `ZODIACAL` gives degrees within the sign (0-30) and the sign number;
///   `NAKSHATRA` gives degrees within the nakshatra and its number;
///   `KEEP_SIGN` / `KEEP_DEG` stop rounding from moving into the next sign or degree.
/// Returns `SplitDeg { degree, minute, second, fraction, sign }`. `fraction` is
/// the leftover part of a second (0 when rounding).
///
/// Example: `split_deg(123.456, split::ZODIACAL | split::ROUND_SEC)` gives
/// `{ degree: 3, minute: 27, second: 22, fraction: 0, sign: 4 }` (3°27'22" Leo).
pub fn split_deg(ddeg: f64, roundflag: i32) -> SplitDeg {
    let zod = (roundflag & split::ZODIACAL) != 0;
    // Negative values are not split into nakshatras.
    let nak = !zod && (roundflag & split::NAKSHATRA) != 0 && ddeg >= 0.0;
    let unit_deg = if zod { 30.0 } else if nak { 360.0 / 27.0 } else { 0.0 };
    let mut sign: f64 = if ddeg < 0.0 { -1.0 } else { 1.0 };
    let mut x = ddeg.abs();
    if roundflag & split::ROUND_DEG != 0 { x += 0.5; }
    else if roundflag & split::ROUND_MIN != 0 { x += 0.5 / 60.0; }
    else if roundflag & split::ROUND_SEC != 0 { x += 0.5 / 3600.0; }
    if roundflag & split::KEEP_DEG != 0 {
        // Rounding may not change the whole degree.
        if x.floor() > ddeg.abs().floor() { x = x.floor() - 1e-11; }
    } else if (roundflag & split::KEEP_SIGN) != 0 && unit_deg != 0.0 {
        if (x / unit_deg).floor() > (ddeg.abs() / unit_deg).floor() { x = (x / unit_deg).floor() * unit_deg - 1e-11; }
    }
    if unit_deg != 0.0 {
        sign = (x / unit_deg).floor();
        x -= sign * unit_deg;
        if zod { sign %= 12.0; } else { sign %= 27.0; }
    }
    let degree = x.floor();
    let mut rest = (x - degree) * 60.0;
    let minute = rest.floor();
    rest = (rest - minute) * 60.0;
    let second = rest.floor();
    let mut fraction = rest - second;
    if roundflag & (split::ROUND_SEC | split::ROUND_MIN | split::ROUND_DEG) != 0 { fraction = 0.0; }
    let mut out = SplitDeg {
        degree: degree as i32, minute: minute as i32, second: second as i32, fraction, sign: sign as i32,
    };
    if roundflag & split::ROUND_DEG != 0 { out.minute = 0; out.second = 0; }
    else if roundflag & split::ROUND_MIN != 0 { out.second = 0; }
    out
}

/// Convert between ecliptic and equatorial coordinates.
///
/// `xpo`: `[longitude, latitude, distance]`, angles in degrees.
/// `eps`: obliquity in degrees. Pass a negative value to go ecliptic to equatorial,
///   positive to go equatorial to ecliptic.
/// Returns `[longitude, latitude, distance]` in the other frame. Distance is unchanged.
pub fn cotrans(xpo: [f64; 3], eps: f64) -> [f64; 3] {
    let v = m::from_polar(xpo[0] * m::DEG, xpo[1] * m::DEG, xpo[2]);
    let r = m::to_polar(m::mxv(m::rot_x(eps * m::DEG), v));
    [r[0] * m::RAD, r[1] * m::RAD, xpo[2]]
}

/// Convert between ecliptic and equatorial coordinates, with speeds.
///
/// `xpo`: `[lon, lat, distance, lon speed, lat speed, distance speed]`, angles in degrees and degrees/day.
/// `eps`: obliquity in degrees. Negative: ecliptic to equatorial. Positive: equatorial to ecliptic.
/// Returns the same six values in the other frame. Distance and its speed are unchanged.
pub fn cotrans_sp(xpo: [f64; 6], eps: f64) -> [f64; 6] {
    let (lon, lat, r) = (xpo[0] * m::DEG, xpo[1] * m::DEG, xpo[2]);
    let (dl, db, dr) = (xpo[3] * m::DEG, xpo[4] * m::DEG, xpo[5]);
    let (cl, sl, cb, sb) = (lon.cos(), lon.sin(), lat.cos(), lat.sin());
    // Position and velocity of a unit-distance point; distance passes through.
    let p: m::Vec3 = [cb * cl, cb * sl, sb];
    let v: m::Vec3 = [-sb * cl * db - cb * sl * dl, -sb * sl * db + cb * cl * dl, cb * db];
    let rot = m::rot_x(eps * m::DEG);
    let p2 = m::mxv(rot, p);
    let v2 = m::mxv(rot, v);
    let [l2, b2, _] = m::to_polar(p2);
    let cb2 = b2.cos();
    let dl2 = if cb2 == 0.0 { 0.0 } else { (p2[0] * v2[1] - p2[1] * v2[0]) / (p2[0] * p2[0] + p2[1] * p2[1]) };
    let db2 = if cb2 == 0.0 { 0.0 } else { v2[2] / cb2 };
    [l2 * m::RAD, b2 * m::RAD, r, dl2 * m::RAD, db2 * m::RAD, dr]
}
