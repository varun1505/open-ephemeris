//! Apparent place corrections: light time, gravitational light deflection by
//! the Sun, and relativistic aberration. Standard formulas from the
//! Explanatory Supplement to the Astronomical Almanac (3rd ed., ch. 7).

use crate::math::{add, dot, norm, scale, sub, unit, Vec3, C_AUDAY};

/// 2 GM_sun / c^2 in AU.
const SUN_SCHWARZSCHILD_AU: f64 = 1.97412574336e-8;

/// Deflect the direction p (observer to body, unit vector) for a body at
/// heliocentric position q, seen by an observer at heliocentric position e.
/// Returns a new unit vector.
pub fn deflect(p: Vec3, q: Vec3, e: Vec3) -> Vec3 {
    let em = norm(e);
    let eu = scale(e, 1.0 / em);
    let qu = unit(q);
    let qe = dot(qu, eu);
    // Rays that pass behind the Sun are not deflected sensibly; skip them.
    if 1.0 + qe < 1e-10 {
        return p;
    }
    let g = SUN_SCHWARZSCHILD_AU / em;
    let pq = dot(p, qu);
    let ep = dot(eu, p);
    let d = add(p, scale(sub(scale(eu, pq), scale(qu, ep)), g / (1.0 + qe)));
    unit(d)
}

/// Relativistic aberration of the unit direction p for an observer moving with
/// barycentric velocity v (AU/day). Returns a unit vector.
pub fn aberrate(p: Vec3, v: Vec3) -> Vec3 {
    let vv = scale(v, 1.0 / C_AUDAY);
    let v2 = dot(vv, vv);
    let binv = (1.0 - v2).sqrt();
    let pv = dot(p, vv);
    let f1 = pv;
    let f2 = 1.0 + f1 / (1.0 + binv);
    let r = scale(add(scale(p, binv), scale(vv, f2)), 1.0 / (1.0 + f1));
    unit(r)
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LightTimeResult {
    /// Body position (barycentric) at the retarded time.
    pub pos: Vec3,
    /// Light time in days.
    pub tau: f64,
}

/// Iterate the light-time equation: find the position of a body at t - tau
/// such that its distance to the observer at t equals c * tau.
pub fn light_time(pos_at: impl Fn(f64) -> Vec3, observer: Vec3, tt: f64) -> LightTimeResult {
    let mut tau = 0.0;
    let mut pos = pos_at(tt);
    for _ in 0..4 {
        let next = norm(sub(pos, observer)) / C_AUDAY;
        // 1e-9 day is 0.1 ms: far below any position effect.
        if (next - tau).abs() < 1e-9 {
            tau = next;
            break;
        }
        tau = next;
        pos = pos_at(tt - tau);
    }
    LightTimeResult { pos, tau }
}
