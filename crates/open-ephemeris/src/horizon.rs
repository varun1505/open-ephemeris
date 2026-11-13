//! Horizontal coordinates and atmospheric refraction.
//!
//! Two refraction models, matching the two sweph entry points:
//!
//! - `refrac_simple` (swe_refrac): Saemundsson (Sky & Telescope 1986) for
//!   true to apparent, and Bennett (J. Navigation 1982, with Meeus' small
//!   correction term) for apparent to true. Above 15 degrees true altitude the
//!   true-to-apparent side uses the classic tan z / tan^3 z series (Meeus,
//!   Astronomical Algorithms, ch. 16). Both are scaled by
//!   (P / 1010) * (283 / (273 + T)).
//!
//! - `refrac_extended` (swe_refrac_extended): the low-altitude rational formula
//!   of the Explanatory Supplement (Bennett's fit), 0.97' cot h higher up,
//!   with the pressure factor (P - 80) / 930 and the temperature term
//!   1 + 8e-5 (R + 39)(T - 10). It also handles observers above sea level:
//!   the dip of the horizon uses the terrestrial refraction coefficient
//!   k ~ P / T^2 (0.0342 + lapse rate).
//!
//! The exact break points, cut-offs and the quirks listed below were found by
//! observing sweph's outputs, so results agree to rounding error.

use crate::math::{degnorm, DEG, RAD};

pub const SE_TRUE_TO_APP: i32 = 0;
pub const SE_APP_TO_TRUE: i32 = 1;

/// Earth equatorial radius in metres, used for the horizon dip.
const EARTH_RADIUS_M: f64 = 6378136.6;

// --- swe_refrac ----------------------------------------------------------------

/// Pressure and temperature scale of the simple model.
fn simple_scale(press: f64, temp: f64) -> f64 { (press / 1010.0) * (283.0 / (273.0 + temp)) }

/// True to apparent refraction in arcminutes for true altitude h (degrees), at 1010 mbar and 10 C.
fn simple_true_to_app(h: f64) -> f64 {
    if h > 15.0 {
        let tz = ((90.0 - h) * DEG).tan();
        return (58.276 * tz - 0.0824 * tz * tz * tz) / 60.0;
    }
    1.02 / ((h + 10.3 / (h + 5.11)) * DEG).tan()
}

/// Apparent to true refraction in arcminutes for apparent altitude h.
/// Bennett's formula plus Meeus' correction -0.06' sin(14.7 R + 13). sweph
/// evaluates that sine with the argument in radians rather than degrees; we
/// do the same so results agree.
fn simple_app_to_true(h: f64) -> f64 {
    let arg = h + 7.31 / (h + 4.4);
    // Near the zenith the argument passes 90 degrees; sweph then applies none.
    if arg >= 90.0 { return 0.0; }
    let r = 1.0 / (arg * DEG).tan();
    r - 0.06 * (14.7 * r + 13.0).sin()
}

/// swe_refrac. Returns the converted altitude in degrees.
pub fn refrac_simple(inalt: f64, press: f64, temp: f64, flag: i32) -> f64 {
    let f = simple_scale(press, temp);
    if flag == SE_TRUE_TO_APP {
        let app = inalt + simple_true_to_app(inalt) * f / 60.0;
        // A body whose apparent altitude would stay below 0 is left unrefracted.
        return if app >= 0.0 { app } else { inalt };
    }
    let tru = inalt - simple_app_to_true(inalt) * f / 60.0;
    if tru >= 0.0 { tru } else { inalt }
}

// --- swe_refrac_extended -------------------------------------------------------

/// Refraction in degrees for apparent altitude h, extended model.
pub fn extended_refraction(h: f64, press: f64, temp: f64) -> f64 {
    let mut r = if h > 17.904104732887 {
        0.97 / (h * DEG).tan()
    } else {
        (34.46 + 4.23 * h + 0.004 * h * h) / (1.0 + 0.505 * h + 0.0845 * h * h)
    };
    r = ((press - 80.0) / 930.0) * r / (1.0 + 8e-5 * (r + 39.0) * (temp - 10.0));
    r / 60.0
}

/// Dip of the horizon in degrees (negative) for an observer at geoalt metres.
pub fn horizon_dip(geoalt: f64, press: f64, temp: f64, lapse: f64) -> f64 {
    let tk = temp + 273.15;
    let k = (60000.0 / 119.0) * press * (0.0342 + lapse) / (tk * tk);
    let geo = (EARTH_RADIUS_M / (EARTH_RADIUS_M + geoalt)).acos() * RAD;
    -geo * (1.0 - k).sqrt()
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RefracExtendedResult {
    pub data: f64,
    pub extended: [f64; 4],
}

/// swe_refrac_extended.
pub fn refrac_extended(
    inalt: f64, geoalt: f64, press: f64, temp: f64, lapse: f64, flag: i32,
) -> RefracExtendedResult {
    let mut inalt = inalt;
    let dip = horizon_dip(geoalt, press, temp, lapse);
    // Altitudes past the zenith are folded back, as sweph does.
    if inalt > 90.0 { inalt = 180.0 - inalt; }
    if flag == SE_TRUE_TO_APP {
        // Solve app - R(app) = true by fixed-point iteration.
        let mut app = inalt;
        for _ in 0..100 {
            let next = inalt + extended_refraction(app, press, temp);
            if (next - app).abs() < 1e-14 { app = next; break; }
            app = next;
        }
        let r = app - inalt;
        if app >= dip { return RefracExtendedResult { data: app, extended: [inalt, app, r, dip] }; }
        return RefracExtendedResult { data: inalt, extended: [inalt, inalt, 0.0, dip] };
    }
    if inalt <= dip { return RefracExtendedResult { data: inalt, extended: [inalt, inalt, 0.0, dip] }; }
    let r = extended_refraction(inalt, press, temp);
    let tru = inalt - r;
    RefracExtendedResult { data: tru, extended: [tru, inalt, r, dip] }
}

/// Standard-atmosphere pressure (mbar) at a height in metres.
pub fn pressure_at_height(h: f64) -> f64 {
    1013.25 * (1.0 - 0.0065 * h / 288.0).powf(5.255)
}

// --- coordinate rotations ---------------------------------------------------------

/// Equatorial (RA, dec, degrees) to horizontal [azimuth, altitude], with the
/// azimuth measured from the south through west, as in sweph.
pub fn equ_to_hor(lst_deg: f64, lat: f64, ra: f64, dec: f64) -> [f64; 2] {
    let h = (lst_deg - ra) * DEG;
    let ph = lat * DEG;
    let de = dec * DEG;
    let (sh, ch) = (h.sin(), h.cos());
    let (sd, cd, sp, cp) = (de.sin(), de.cos(), ph.sin(), ph.cos());
    // Vector in a frame with x to the south, y to the west, z to the zenith.
    let x = ch * cd * sp - sd * cp;
    let y = sh * cd;
    let z = ch * cd * cp + sd * sp;
    let az = degnorm(y.atan2(x) * RAD);
    // f64::clamp keeps a NaN, as Math.max(-1, Math.min(1, z)) does.
    let alt = z.clamp(-1.0, 1.0).asin() * RAD;
    [az, alt]
}

/// Inverse of equ_to_hor: returns [ra, dec].
pub fn hor_to_equ(lst_deg: f64, lat: f64, az: f64, alt: f64) -> [f64; 2] {
    let a = az * DEG;
    let h = alt * DEG;
    let ph = lat * DEG;
    let (x, y, z) = (a.cos() * h.cos(), a.sin() * h.cos(), h.sin());
    let (sp, cp) = (ph.sin(), ph.cos());
    // Rotate back: x' (meridian, towards the equator) and z' (north pole).
    let xe = x * sp + z * cp;
    let ze = -x * cp + z * sp;
    let hh = y.atan2(xe) * RAD;
    let dec = ze.clamp(-1.0, 1.0).asin() * RAD;
    [degnorm(lst_deg - hh), dec]
}
