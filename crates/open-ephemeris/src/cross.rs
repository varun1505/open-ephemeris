//! Crossings: when does the Sun, the Moon or a planet (heliocentric) reach a
//! given longitude, and when does the Moon cross the ecliptic?
//!
//! All searches use the body's own longitude from calc_tt (so every flag, the
//! sidereal zodiac and the equatorial frame work as in swe_calc), a first
//! guess from the mean motion, then Newton steps on the true speed.

use crate::calc::{body, calc_tt, f, Six};
use crate::math::degnorm;
use crate::state;
use crate::{Error, ErrorKind, Result};

/// Precision of the result, degrees.
const EPS: f64 = 1e-10;
const MAX_ITER: i32 = 60;

/// Signed difference a - b folded into [-180, 180).
fn diff(a: f64, b: f64) -> f64 {
    let mut d = (a - b) % 360.0;
    if d >= 180.0 {
        d -= 360.0;
    }
    if d < -180.0 {
        d += 360.0;
    }
    d
}

/// A position with speed, or a Cross error in place of a Calc error.
fn calc_speed(tt: f64, ipl: i32, flags: i32) -> Result<Six> {
    match calc_tt(tt, ipl, flags | f::SPEED) {
        Ok(r) => Ok(r.data),
        Err(e) if e.kind == ErrorKind::Calc => Err(Error::cross(e.message)),
        Err(e) => Err(e),
    }
}

/// Longitude and speed of a body, or a Cross error.
fn lon_speed(tt: f64, ipl: i32, flags: i32) -> Result<(f64, f64)> {
    let data = calc_speed(tt, ipl, flags)?;
    let (lon, spd) = (data[0], data[3]);
    if !lon.is_finite() || !spd.is_finite() {
        return Err(Error::cross("open-ephemeris: date outside the ephemeris range"));
    }
    Ok((lon, spd))
}

/// Checks shared by every crossing search.
fn check_inputs(x: f64, tt: f64, flags: i32) -> Result<()> {
    if !x.is_finite() || !tt.is_finite() {
        return Err(Error::cross("open-ephemeris: invalid crossing input"));
    }
    if (flags & f::TOPOCTR) != 0 && state::topo().is_none() {
        return Err(Error::cross("geographic position has not been set"));
    }
    if flags & (f::XYZ | f::RADIANS) != 0 {
        return Err(Error::cross("open-ephemeris: XYZ and RADIANS flags are not supported for crossings"));
    }
    Ok(())
}

/// Newton search for lon(t) = x, starting at t0.
fn newton(ipl: i32, x: f64, t0: f64, flags: i32) -> Result<f64> {
    let mut t = t0;
    for _ in 0..MAX_ITER {
        let (lon, spd) = lon_speed(t, ipl, flags)?;
        let d = diff(lon, x);
        if d.abs() < EPS {
            return Ok(t);
        }
        t -= d / spd;
    }
    Ok(t)
}

/// Next time (TT) the Sun reaches longitude x after tt.
pub fn solcross_tt(x: f64, tt: f64, flags: i32) -> Result<f64> {
    check_inputs(x, tt, flags)?;
    let target = degnorm(x);
    let (lon, _) = lon_speed(tt, body::SUN, flags)?;
    let t0 = tt + degnorm(target - lon) / 0.9856473;
    newton(body::SUN, target, t0, flags)
}

/// Next time (TT) the Moon reaches longitude x after tt.
pub fn mooncross_tt(x: f64, tt: f64, flags: i32) -> Result<f64> {
    check_inputs(x, tt, flags)?;
    let target = degnorm(x);
    let (lon, _) = lon_speed(tt, body::MOON, flags)?;
    let t0 = tt + degnorm(target - lon) / 13.17639646;
    newton(body::MOON, target, t0, flags)
}

/// Moon latitude at tt.
fn moon_lat(tt: f64, flags: i32) -> Result<Six> {
    calc_speed(tt, body::MOON, flags)
}

/// A node crossing of the Moon: the time and the Moon's longitude and latitude then.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MoonNodeCrossing {
    pub tt: f64,
    pub lon: f64,
    pub lat: f64,
}

/// Next time (TT) the Moon crosses the ecliptic (either node) after tt.
/// Returns the time and the Moon's longitude and latitude then.
pub fn mooncross_node_tt(tt: f64, flags: i32) -> Result<MoonNodeCrossing> {
    check_inputs(0.0, tt, flags)?;
    let step = 1.0;
    let mut t = tt;
    let mut a = moon_lat(t, flags)?[1];
    if !a.is_finite() {
        return Err(Error::cross("open-ephemeris: date outside the ephemeris range"));
    }
    // Step forward until the latitude changes sign; nodes are ~13.6 days apart.
    for _ in 0..40 {
        let b = moon_lat(t + step, flags)?[1];
        if (a <= 0.0) != (b <= 0.0) {
            break;
        }
        a = b;
        t += step;
    }
    // Newton on latitude inside the bracket [t, t + step].
    let mut x = t + step / 2.0;
    for _ in 0..MAX_ITER {
        let d = moon_lat(x, flags)?;
        let (lat, spd) = (d[1], d[4]);
        if lat.abs() < EPS {
            break;
        }
        x -= lat / spd;
    }
    let d = moon_lat(x, flags)?;
    Ok(MoonNodeCrossing { tt: x, lon: d[0], lat: d[1] })
}

/// Mean heliocentric daily motion, degrees per day, by body number.
fn helio_motion(ipl: i32) -> Option<f64> {
    Some(match ipl {
        2 => 4.0923,
        3 => 1.6021,
        4 => 0.5240,
        5 => 0.0831,
        6 => 0.0335,
        7 => 0.0117,
        8 => 0.0060,
        9 => 0.0040,
        14 => 0.9856,
        _ => return None,
    })
}

/// Bodies helio_cross refuses, by body number.
pub fn helio_cross_refused(ipl: i32) -> bool {
    ipl == body::SUN
        || ipl == body::MOON
        || (body::MEAN_NODE..=body::OSCU_APOG).contains(&ipl)
        || ipl == body::INTP_APOG
        || ipl == body::INTP_PERG
        || ipl == body::ECL_NUT
}

/// Next (dir >= 0) or previous (dir < 0) time (TT) a planet reaches
/// heliocentric longitude x. BARYCTR in the flags switches to barycentric.
pub fn helio_cross_tt(ipl: i32, x: f64, tt: f64, flags: i32, dir: i32) -> Result<f64> {
    check_inputs(x, tt, flags)?;
    let fl = if flags & f::BARYCTR != 0 { flags } else { flags | f::HELCTR };
    let target = degnorm(x);
    let (lon, spd) = lon_speed(tt, ipl, fl)?;
    let n = helio_motion(ipl).unwrap_or_else(|| spd.abs().max(1e-4));
    let ahead = degnorm(target - lon);
    let t0 = if dir < 0 { tt - (360.0 - ahead) / n } else { tt + ahead / n };
    // Barycentric motion of the Sun-bound planets can wobble; refine with
    // Newton and fall back to bisection if Newton jumps out of the window.
    let t = newton(ipl, target, t0, fl)?;
    if diff(lon_speed(t, ipl, fl)?.0, target).abs() < 1e-6 && (if dir < 0 { t <= tt } else { t >= tt }) {
        return Ok(t);
    }
    bisect(ipl, target, tt, dir, n, fl)
}

/// Robust fallback: scan in steps, then bisect the bracket.
fn bisect(ipl: i32, x: f64, tt: f64, dir: i32, n: f64, fl: i32) -> Result<f64> {
    let sgn = if dir < 0 { -1.0 } else { 1.0 };
    let step = sgn * (10.0 / n).min(30.0);
    let mut t = tt;
    let mut a = diff(lon_speed(t, ipl, fl)?.0, x);
    for _ in 0..100000 {
        let t2 = t + step;
        let b = diff(lon_speed(t2, ipl, fl)?.0, x);
        // A real crossing (not the 180-degree wrap) changes sign with small values.
        if (a <= 0.0) != (b <= 0.0) && (a - b).abs() < 180.0 {
            let (mut lo, mut hi, mut fa) = (t, t2, a);
            for _ in 0..100 {
                let m = (lo + hi) / 2.0;
                let fm = diff(lon_speed(m, ipl, fl)?.0, x);
                if (fm <= 0.0) == (fa <= 0.0) {
                    lo = m;
                    fa = fm;
                } else {
                    hi = m;
                }
                if (hi - lo).abs() < 1e-9 {
                    break;
                }
            }
            return Ok((lo + hi) / 2.0);
        }
        t = t2;
        a = b;
    }
    Err(Error::cross("open-ephemeris: crossing not found"))
}
