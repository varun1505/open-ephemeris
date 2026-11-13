//! Numeric helpers for eclipse searches: minima, roots, conjunctions.
//!
//! The functions searched over can fail (an unsupported body, a star that
//! cannot be computed), so they return `Result` and the first error ends the search.

use crate::eclipse_geom::{bodies, Bodies, Target};
use crate::frames::mean_obliquity;
use crate::math::{clamp, dot, norm, Vec3, RAD};
use crate::Result;

pub use crate::math::DEG;

/// (sqrt(5) - 1) / 2, as `(Math.sqrt(5) - 1) / 2` gives it.
const PHI: f64 = 0.6180339887498949;

/// Default tolerance of `minimize` in the TypeScript code.
pub const MINIMIZE_TOL: f64 = 1e-8;
/// Default tolerance of `root` in the TypeScript code.
pub const ROOT_TOL: f64 = 1e-9;

/// `Math.min(a, b)`: NaN if either is NaN.
fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.min(b) }
}

/// `Math.max(a, b)`: NaN if either is NaN.
fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.max(b) }
}

/// Golden-section minimum of f on [a, b]. The TypeScript default for `tol` is `MINIMIZE_TOL`.
pub fn minimize(f: &dyn Fn(f64) -> Result<f64>, a: f64, b: f64, tol: f64) -> Result<f64> {
    let (mut a, mut b) = (a, b);
    let mut c = b - PHI * (b - a);
    let mut d = a + PHI * (b - a);
    let mut fc = f(c)?;
    let mut fd = f(d)?;
    while b - a > tol {
        if fc < fd {
            b = d;
            d = c;
            fd = fc;
            c = b - PHI * (b - a);
            fc = f(c)?;
        } else {
            a = c;
            c = d;
            fc = fd;
            d = a + PHI * (b - a);
            fd = f(d)?;
        }
    }
    Ok((a + b) / 2.0)
}

/// Root of f between a and b, where f(a) and f(b) differ in sign. Bisection plus secant.
/// The TypeScript default for `tol` is `ROOT_TOL`.
pub fn root(f: &dyn Fn(f64) -> Result<f64>, a: f64, b: f64, tol: f64) -> Result<f64> {
    let (mut a, mut b) = (a, b);
    let mut fa = f(a)?;
    let mut fb = f(b)?;
    if fa == 0.0 {
        return Ok(a);
    }
    if fb == 0.0 {
        return Ok(b);
    }
    let mut i = 0;
    while i < 200 && (b - a).abs() > tol {
        // Secant guess, kept inside the bracket; fall back to the midpoint.
        let mut m = b - fb * (b - a) / (fb - fa);
        let lo = js_min(a, b);
        let hi = js_max(a, b);
        if !(m > lo + 0.05 * (hi - lo) && m < hi - 0.05 * (hi - lo)) {
            m = (a + b) / 2.0;
        }
        let fm = f(m)?;
        if fm == 0.0 {
            return Ok(m);
        }
        if (fm < 0.0) == (fa < 0.0) {
            a = m;
            fa = fm;
        } else {
            b = m;
            fb = fm;
        }
        i += 1;
    }
    Ok((a + b) / 2.0)
}

/// Find where f crosses zero going outward from t0 (where f < 0), in direction
/// dir (+1 later, -1 earlier), stepping by `step` days up to `max_span`.
/// Returns NaN when no crossing is found.
pub fn crossing(f: &dyn Fn(f64) -> Result<f64>, t0: f64, dir: f64, step: f64, max_span: f64) -> Result<f64> {
    let mut a = t0;
    let fa = f(a)?;
    if fa >= 0.0 {
        return Ok(f64::NAN);
    }
    let mut s = step;
    while s <= max_span + 1e-12 {
        let b = t0 + dir * s;
        let fb = f(b)?;
        if fb >= 0.0 {
            return root(f, a, b, ROOT_TOL);
        }
        a = b;
        s += step;
    }
    Ok(f64::NAN)
}

/// `((x + 180) % 360 + 360) % 360 - 180`: an angle in degrees brought into [-180, 180).
fn wrap(x: f64) -> f64 {
    ((x + 180.0) % 360.0 + 360.0) % 360.0 - 180.0
}

/// Ecliptic longitude difference Moon minus target, degrees in [-180, 180).
pub fn lon_diff(tt: f64, tgt: &Target) -> Result<f64> {
    let Bodies { m, t } = bodies(tt, tgt)?;
    let eps = mean_obliquity(tt);
    let lon = |v: Vec3| (v[1] * eps.cos() + v[2] * eps.sin()).atan2(v[0]);
    let d = (lon(m) - lon(t)) * RAD;
    Ok(wrap(d))
}

/// Geocentric angular separation Moon to target, degrees.
pub fn geo_sep(tt: f64, tgt: &Target) -> Result<f64> {
    let Bodies { m, t } = bodies(tt, tgt)?;
    Ok(clamp(dot(m, t) / (norm(m) * norm(t)), -1.0, 1.0).acos() * RAD)
}

/// Next (dir = 1) or previous (dir = -1) zero of a longitude difference f
/// (degrees, in [-180, 180), increasing with time at roughly `rate` deg/day),
/// strictly after/before tt. Secant steps from a linear first guess.
pub fn next_zero(f: &dyn Fn(f64) -> Result<f64>, tt: f64, dir: f64, rate: f64) -> Result<f64> {
    let d0 = f(tt)?;
    // Degrees still to go until f next reaches zero in the search direction.
    let mut togo = if dir > 0.0 { -d0 } else { d0 };
    if togo <= 1e-9 {
        togo += 360.0;
    }
    let mut a = tt;
    let mut fa = d0;
    let mut b = tt + dir * togo / rate;
    for _ in 0..30 {
        let fb = f(b)?;
        if fb.abs() < 1e-8 {
            return Ok(b);
        }
        let mut slope = wrap(fb - fa) / (b - a);
        if !(slope > rate / 3.0 && slope < rate * 3.0) {
            slope = rate;
        }
        a = b;
        fa = fb;
        b -= fb / slope;
    }
    Ok(b)
}

/// Next or previous conjunction in ecliptic longitude of the Moon with the target.
pub fn next_conjunction(tt: f64, tgt: &Target, dir: f64) -> Result<f64> {
    let has_star = tgt.star.as_deref().is_some_and(|s| !s.is_empty());
    let rate = if tgt.ipl == 0 && !has_star { 12.19 } else { 13.18 };
    next_zero(&|t| lon_diff(t, tgt), tt, dir, rate)
}
