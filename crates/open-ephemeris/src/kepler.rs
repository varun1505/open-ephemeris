//! Two-body motion: state propagation, and elliptic elements to a position.

use std::f64::consts::PI;

use crate::math::{Vec3, DEG};

/// Gaussian gravitational constant squared: GM_sun in AU^3/day^2.
pub const MU_SUN: f64 = 0.01720209895 * 0.01720209895;

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Propagated {
    pub r: Vec3,
    pub v: Vec3,
}

/// Propagate an elliptic state (r0, v0) by dt days under central mass mu
/// (`MU_SUN` for the Sun), with f and g functions; robust for near-circular orbits.
pub fn propagate(r0: Vec3, v0: Vec3, dt: f64, mu: f64) -> Propagated {
    let r0m = dot(r0, r0).sqrt();
    let a = 1.0 / (2.0 / r0m - dot(v0, v0) / mu);
    let n = (mu / (a * a * a)).sqrt();
    let sigma = dot(r0, v0) / (mu * a).sqrt();
    let c0 = 1.0 - r0m / a;
    // Solve n dt = dE - c0 sin dE + sigma (1 - cos dE) for the change in eccentric anomaly.
    let m = n * dt;
    let mut de = m;
    for _ in 0..50 {
        let s = de.sin();
        let c = de.cos();
        let f = de - c0 * s + sigma * (1.0 - c) - m;
        let fp = 1.0 - c0 * c + sigma * s;
        let step = f / fp;
        de -= step;
        if step.abs() < 1e-15 {
            break;
        }
    }
    let s = de.sin();
    let c = de.cos();
    let f = 1.0 - (a / r0m) * (1.0 - c);
    let g = dt - (de - s) / n;
    let r: Vec3 = [f * r0[0] + g * v0[0], f * r0[1] + g * v0[1], f * r0[2] + g * v0[2]];
    let rm = dot(r, r).sqrt();
    let fd = -(mu * a).sqrt() * s / (rm * r0m);
    let gd = 1.0 - (a / rm) * (1.0 - c);
    let v: Vec3 = [fd * r0[0] + gd * v0[0], fd * r0[1] + gd * v0[1], fd * r0[2] + gd * v0[2]];
    Propagated { r, v }
}

/// Solve Kepler's equation E - e sin E = M (radians) for E, 0 <= e < 1.
pub fn solve_kepler(m: f64, e: f64) -> f64 {
    let mut ea = if e < 0.8 { m } else { PI };
    for _ in 0..50 {
        let step = (ea - e * ea.sin() - m) / (1.0 - e * ea.cos());
        ea -= step;
        if step.abs() < 1e-15 {
            break;
        }
    }
    ea
}

/// Heliocentric position (AU) from elliptic elements, in the frame the
/// angles are referred to. Angles in degrees: inclination i, longitude of
/// the ascending node node, argument of perihelion w, mean anomaly m.
pub fn elliptic_position(a: f64, e: f64, i: f64, node: f64, w: f64, m: f64) -> Vec3 {
    let ea = solve_kepler((m % 360.0) * DEG, e);
    // Position in the orbital plane, x towards perihelion.
    let xp = a * (ea.cos() - e);
    let yp = a * (1.0 - e * e).sqrt() * ea.sin();
    let cw = (w * DEG).cos();
    let sw = (w * DEG).sin();
    let cn = (node * DEG).cos();
    let sn = (node * DEG).sin();
    let ci = (i * DEG).cos();
    let si = (i * DEG).sin();
    let x1 = cw * xp - sw * yp;
    let y1 = sw * xp + cw * yp;
    [cn * x1 - sn * ci * y1, sn * x1 + cn * ci * y1, si * y1]
}
