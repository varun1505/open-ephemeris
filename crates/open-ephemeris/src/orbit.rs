//! Osculating Keplerian elements from a state vector (the swe_get_orbital_elements
//! family), and the orbit's extreme distances.
//!
//! Planets are heliocentric, the Moon geocentric, the Earth is the Earth-Moon
//! barycentre. Vectors are geometric (no light time) on the ecliptic and
//! equinox of J2000, whatever flags the caller passes. That matches what
//! sweph reports. The method is the standard two-body one from any
//! celestial-mechanics text (e.g. Vallado, "Fundamentals of Astrodynamics").

use std::f64::consts::PI;

use crate::calc::body;
use crate::engine::{get_engine, EngineBody};
use crate::frames::mean_obliquity;
use crate::math::{add, cross, degnorm, dot, equ_to_ecl, norm, scale, sub, Vec3, J2000, KM_PER_AU, RAD};
use crate::{Error, Result};

/// Gaussian gravitational constant, radians per day.
pub const GAUSS_K: f64 = 0.01720209895;
const K2: f64 = GAUSS_K * GAUSS_K;
/// Earth/Moon mass ratio.
pub const EARTH_MOON_RATIO: f64 = 81.30056907419062;
/// GM of Earth + Moon (km^3/s^2) as sweph uses it for the Moon's orbit.
const GM_EM_KM: f64 = 403503.2487767971;

fn mu_em() -> f64 {
    GM_EM_KM * 86400.0 * 86400.0 / KM_PER_AU.powi(3)
}

/// Sun/planet mass ratios. Values match what sweph uses, recovered by probing
/// (they are close to DE431's). sweph uses Mercury's mass for Pluto too; we copy
/// that so the semi-major axes agree.
fn mass_ratio(ipl: i32) -> Option<f64> {
    Some(match ipl {
        2 => 6030155.79,
        3 => 408553.842,
        4 => 3100437.56,
        5 => 1047.348842,
        6 => 3497.904009,
        7 => 22903.0747,
        8 => 19412.3280,
        9 => 6030155.79,
        14 => 328900.56,
        _ => return None,
    })
}

/// Year length sweph uses to express the sidereal period, days (probed).
const SIDEREAL_YEAR_UNIT: f64 = 365.2427273059706;

fn engine_body(ipl: i32) -> Option<EngineBody> {
    Some(match ipl {
        2 => EngineBody::Mercury,
        3 => EngineBody::Venus,
        4 => EngineBody::Mars,
        5 => EngineBody::Jupiter,
        6 => EngineBody::Saturn,
        7 => EngineBody::Uranus,
        8 => EngineBody::Neptune,
        9 => EngineBody::Pluto,
        _ => return None,
    })
}

pub fn orbit_supported(ipl: i32) -> bool {
    ipl == body::MOON || ipl == body::EARTH || engine_body(ipl).is_some()
}

/// A state vector with the gravitational parameter of its orbit.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OrbitState {
    pub r: Vec3,
    pub v: Vec3,
    pub mu: f64,
}

/// Geometric state on the J2000 ecliptic: heliocentric (Moon: geocentric).
///
/// Fails for a body that `orbit_supported` rejects. (The TypeScript code
/// lets the engine throw there.)
pub fn orbit_state(tt: f64, ipl: i32) -> Result<OrbitState> {
    let eng = get_engine();
    let eps = mean_obliquity(J2000);
    let rot = |x: Vec3| equ_to_ecl(x, eps);
    if ipl == body::MOON {
        let m = eng.geocentric_moon(tt);
        return Ok(OrbitState { r: rot(m.pos), v: rot(m.vel), mu: mu_em() });
    }
    let sun = eng.barycentric(EngineBody::Sun, tt);
    let (pos, vel);
    if ipl == body::EARTH {
        let e = eng.barycentric(EngineBody::Earth, tt);
        let m = eng.geocentric_moon(tt);
        let q = 1.0 / (1.0 + EARTH_MOON_RATIO);
        pos = add(e.pos, scale(m.pos, q));
        vel = add(e.vel, scale(m.vel, q));
    } else {
        let Some(b) = engine_body(ipl) else {
            return Err(Error::other("HelioState: Unsupported body \"undefined\""));
        };
        let p = eng.barycentric(b, tt);
        pos = p.pos;
        vel = p.vel;
    }
    // Every body that reaches this line has a mass ratio.
    let ratio = mass_ratio(ipl).unwrap_or(f64::NAN);
    Ok(OrbitState { r: rot(sub(pos, sun.pos)), v: rot(sub(vel, sun.vel)), mu: K2 * (1.0 + 1.0 / ratio) })
}

pub type Elements17 = [f64; 17];

/// The 17 slots of swe_get_orbital_elements, from a state vector.
pub fn elements_from_state(tt: f64, ipl: i32, r: Vec3, v: Vec3, mu: f64) -> Elements17 {
    let h = cross(r, v);
    let rn = norm(r);
    let a = 1.0 / (2.0 / rn - dot(v, v) / mu);
    let ev = sub(scale(cross(v, h), 1.0 / mu), scale(r, 1.0 / rn));
    let e = norm(ev);
    let hn = norm(h);
    let inc = (h[2] / hn).acos();
    let node = h[0].atan2(-h[1]);
    // Node direction and the in-plane axis 90 degrees ahead of it.
    let nx: Vec3 = [node.cos(), node.sin(), 0.0];
    let ny = cross(scale(h, 1.0 / hn), nx);
    let arg_peri = dot(ev, ny).atan2(dot(ev, nx));
    let u = dot(r, ny).atan2(dot(r, nx));
    let nu = u - arg_peri;
    let ecc_anom = 2.0 * (((1.0 - e) / (1.0 + e)).sqrt() * (nu / 2.0).tan()).atan();
    let m = ecc_anom - e * ecc_anom.sin();

    let node_d = degnorm(node * RAD);
    let peri_d = degnorm(arg_peri * RAD);
    let md = degnorm(m * RAD);
    let lon_peri = degnorm(node_d + peri_d);

    // Daily motion: Gaussian law without the planet's mass (as sweph does).
    // For the Moon sweph scales by a slightly different constant (probed).
    let n = if ipl == body::MOON {
        MOON_N_FACTOR * mu.sqrt() * a.powf(-1.5) * RAD
    } else {
        GAUSS_K * a.powf(-1.5) * RAD
    };
    let sidereal = 360.0 / (n * SIDEREAL_YEAR_UNIT);
    // Tropical period: the sidereal rate plus general precession in longitude.
    // Coefficients fitted to sweph's output (relative error about 4e-6).
    let t = (tt - J2000) / 36525.0;
    let tropical = 360.0 / (365.228017380237 * n + 0.0139681 + 6.1e-6 * t);
    let n_earth = GAUSS_K * RAD;
    // Negative for bodies faster than the Earth (inner planets, the Moon).
    let synodic = if ipl == body::EARTH { 0.0 } else { 360.0 / (n_earth - n) };
    [
        a,
        e,
        inc * RAD,
        node_d,
        peri_d,
        lon_peri,
        md,
        degnorm(nu * RAD),
        degnorm(ecc_anom * RAD),
        degnorm(md + lon_peri),
        sidereal,
        n,
        tropical,
        synodic,
        tt - md / n,
        a * (1.0 - e),
        a * (1.0 + e),
    ]
}

/// Moon daily-motion scale relative to sqrt(GM(E+M)) / a^1.5, probed.
const MOON_N_FACTOR: f64 = 0.994739;

pub fn orbital_elements(tt: f64, ipl: i32) -> Result<Elements17> {
    let s = orbit_state(tt, ipl)?;
    Ok(elements_from_state(tt, ipl, s.r, s.v, s.mu))
}

// --- extreme distances ---------------------------------------------------------

#[derive(Debug, Clone, Copy)]
struct Ellipse {
    p: Vec3,
    q: Vec3,
    a: f64,
    b: f64,
    c: f64,
}

/// Ellipse geometry (focus at the origin) from a state vector.
fn ellipse_of(r: Vec3, v: Vec3, mu: f64) -> Ellipse {
    let h = cross(r, v);
    let rn = norm(r);
    let a = 1.0 / (2.0 / rn - dot(v, v) / mu);
    let ev = sub(scale(cross(v, h), 1.0 / mu), scale(r, 1.0 / rn));
    let e = norm(ev);
    let w = scale(h, 1.0 / norm(h));
    let p = if e > 1e-14 { scale(ev, 1.0 / e) } else { scale(r, 1.0 / rn) };
    Ellipse { p, q: cross(w, p), a, b: a * (1.0 - e * e).sqrt(), c: a * e }
}

/// Point of an ellipse at eccentric anomaly E.
fn ellipse_point(o: &Ellipse, ecc_anom: f64) -> Vec3 {
    add(scale(o.p, o.a * ecc_anom.cos() - o.c), scale(o.q, o.b * ecc_anom.sin()))
}

/// Smallest (sign = 1) or largest (sign = -1) distance between points of two
/// ellipses: a coarse grid over both eccentric anomalies, then a shrinking
/// pattern search around the best cell.
fn extreme_distance(o1: &Ellipse, o2: &Ellipse, sign: f64) -> f64 {
    let f = |x: f64, y: f64| sign * norm(sub(ellipse_point(o1, x), ellipse_point(o2, y)));
    const N: i32 = 180;
    let nf = N as f64;
    let mut starts: Vec<[f64; 3]> = Vec::with_capacity((N * N) as usize);
    for i in 0..N {
        for j in 0..N {
            let x = 2.0 * PI * i as f64 / nf;
            let y = 2.0 * PI * j as f64 / nf;
            starts.push([f(x, y), x, y]);
        }
    }
    starts.sort_by(|p, q| p[0].partial_cmp(&q[0]).unwrap_or(std::cmp::Ordering::Equal));
    let mut best = f64::INFINITY;
    const MOVES: [[f64; 2]; 8] =
        [[1.0, 0.0], [-1.0, 0.0], [0.0, 1.0], [0.0, -1.0], [1.0, 1.0], [-1.0, -1.0], [1.0, -1.0], [-1.0, 1.0]];
    // Refine a few of the best cells; distinct local extremes can be close.
    for s in starts.iter().take(6) {
        let (mut x, mut y) = (s[1], s[2]);
        let mut v = f(x, y);
        let mut step = 2.0 * PI / nf;
        while step > 1e-11 {
            let mut moved = false;
            for [dx, dy] in MOVES {
                let w = f(x + dx * step, y + dy * step);
                if w < v {
                    v = w;
                    x += dx * step;
                    y += dy * step;
                    moved = true;
                    break;
                }
            }
            if !moved {
                step /= 2.0;
            }
        }
        // Math.min: a NaN wins.
        best = if v.is_nan() || best.is_nan() { f64::NAN } else { best.min(v) };
    }
    sign * best
}

/// The TypeScript field `true` is `true_dist` here: `true` is a Rust keyword.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MaxMinTrue {
    pub max: f64,
    pub min: f64,
    pub true_dist: f64,
}

/// swe_orbit_max_min_true_distance on TT, heliocentric when `helio`.
pub fn orbit_max_min_true(tt: f64, ipl: i32, helio: bool) -> Result<MaxMinTrue> {
    if ipl == body::MOON {
        let s = orbit_state(tt, ipl)?;
        let el = elements_from_state(tt, ipl, s.r, s.v, s.mu);
        return Ok(MaxMinTrue { max: el[16], min: el[15], true_dist: norm(s.r) });
    }
    let is_sun = ipl == body::SUN;
    let b = if is_sun { body::EARTH } else { ipl };
    let s = orbit_state(tt, b)?;
    let el = elements_from_state(tt, b, s.r, s.v, s.mu);
    if helio && !is_sun {
        return Ok(MaxMinTrue { max: el[16], min: el[15], true_dist: norm(s.r) });
    }
    if is_sun {
        return Ok(MaxMinTrue { max: el[16], min: el[15], true_dist: norm(s.r) });
    }
    let e = orbit_state(tt, body::EARTH)?;
    if ipl == body::EARTH {
        return Ok(MaxMinTrue { max: el[15] + el[16], min: 0.0, true_dist: 0.0 });
    }
    let o1 = ellipse_of(s.r, s.v, s.mu);
    let o2 = ellipse_of(e.r, e.v, e.mu);
    Ok(MaxMinTrue {
        max: extreme_distance(&o1, &o2, -1.0),
        min: extreme_distance(&o1, &o2, 1.0),
        true_dist: norm(sub(s.r, e.r)),
    })
}
