//! Planetary phenomena: phase angle, phase, elongation, apparent diameter,
//! apparent magnitude and (for the Moon) horizontal parallax.
//!
//! Sources:
//! - Magnitudes of the planets: Mallama & Hilton (2018), "Computing apparent
//!   planetary magnitudes for The Astronomical Almanac", Astronomy and
//!   Computing 25, 10-24.
//! - Moon magnitude: Allen's Astrophysical Quantities, V = 0.23 + 5 log(r d)
//!   + 0.026 a + 4e-9 a^4.
//! - Radii and pole directions: IAU WGCCRE reports (Archinal et al. 2011/2018).

use crate::calc::{body, calc_tt, f};
use crate::math::{clamp, dot, norm, scale, Vec3, C_AUDAY, DEG, J2000, KM_PER_AU, RAD};
use crate::state;
use crate::{ErrorKind, Result};

/// Mean radii in km (IAU), by body number. `None` for a body without one.
pub fn body_radius_km(ipl: i32) -> Option<f64> {
    Some(match ipl {
        0 => 696000.0,
        1 => 1737.5,
        2 => 2439.4,
        3 => 6051.8,
        4 => 3389.5,
        5 => 69911.0,
        6 => 58232.0,
        7 => 25362.0,
        8 => 24622.0,
        9 => 1188.3,
        _ => return None,
    })
}

/// Earth equatorial radius used for the Moon's horizontal parallax, km.
const EARTH_RADIUS_KM: f64 = 6378.1366;

/// Flag bits pheno reports back; everything else is dropped.
const KEEP: i32 =
    f::JPLEPH | f::SWIEPH | f::MOSEPH | f::TRUEPOS | f::J2000 | f::NONUT | f::NOGDEFL | f::NOABERR | f::TOPOCTR;
/// Flag bits pheno passes on to the position computation.
const PASS: i32 = f::TRUEPOS | f::J2000 | f::NONUT | f::NOGDEFL | f::NOABERR | f::TOPOCTR;

pub type PhenoSix = [f64; 6];

#[derive(Debug, Clone, PartialEq)]
pub struct PhenoResult {
    pub flag: i32,
    pub error: String,
    pub data: PhenoSix,
}

fn angle(a: Vec3, b: Vec3) -> f64 {
    let c = dot(a, b) / (norm(a) * norm(b));
    clamp(c, -1.0, 1.0).acos()
}

/// Pheno flag as the Swiss Ephemeris reports it: only a few bits survive.
pub fn pheno_flag(iflag: i32) -> i32 {
    let mut fl = iflag & KEEP;
    // No JPL file is ever loaded, so JPL silently becomes the Swiss Ephemeris.
    if fl & f::JPLEPH != 0 {
        fl = (fl & !f::JPLEPH) | f::SWIEPH;
    }
    fl
}

/// Equatorial J2000 unit vector of a pole given by RA/Dec in degrees.
fn pole_vector(ra: f64, dec: f64) -> Vec3 {
    let a = ra * DEG;
    let d = dec * DEG;
    [d.cos() * a.cos(), d.cos() * a.sin(), d.sin()]
}

/// Latitude (radians, planetocentric) of the point under a direction, for a
/// planet with the given pole. `dir` points from the planet to the observer.
fn sub_latitude(pole: Vec3, dir: Vec3) -> f64 {
    clamp(dot(pole, dir) / norm(dir), -1.0, 1.0).asin()
}

struct Geometry {
    /// Planet minus Earth and planet minus Sun, equatorial J2000, AU.
    g: Vec3,
    h: Vec3,
    tt: f64,
}

/// Mallama & Hilton (2018) planetary magnitudes. a = phase angle, degrees.
fn planet_magnitude(ipl: i32, r: f64, d: f64, a: f64, geo: &Geometry) -> f64 {
    let m = 5.0 * (r * d).log10();
    match ipl {
        body::MERCURY => {
            m - 0.613
                + a * (6.3280e-02
                    + a * (-1.6336e-03 + a * (3.3644e-05 + a * (-3.4265e-07 + a * (1.6893e-09 + a * -3.0334e-12)))))
        }
        body::VENUS => {
            if a < 163.7 {
                return m - 4.384 + a * (-1.044e-03 + a * (3.687e-04 + a * (-2.814e-06 + a * 8.938e-09)));
            }
            m + 236.05828 + a * (-2.81914 + a * 8.39034e-03)
        }
        body::MARS => {
            if a <= 50.0 {
                return m - 1.601 + a * (2.267e-02 + a * -1.302e-04);
            }
            m - 0.367 + a * (-0.02573 + a * 3.445e-04)
        }
        body::JUPITER => {
            if a <= 12.0 {
                return m - 9.395 + a * (-3.7e-04 + a * 6.16e-04);
            }
            let x = a / 180.0;
            m - 9.428 - 2.5 * (1.0 + x * (-1.507 + x * (-0.363 + x * (-0.062 + x * (2.809 + x * -1.876))))).log10()
        }
        body::SATURN => {
            // Globe plus rings. The ring tilt is the mean of the signed sub-Earth
            // and sub-Sun latitudes on the ring plane: when Earth and Sun sit on
            // opposite sides, we see the dark face and the tilt nearly cancels.
            let t = (geo.tt - J2000) / 36525.0;
            let pole = pole_vector(40.589 - 0.036 * t, 83.537 - 0.004 * t);
            let be = sub_latitude(pole, scale(geo.g, -1.0));
            let bs = sub_latitude(pole, scale(geo.h, -1.0));
            let sb = ((be + bs) / 2.0).sin().abs();
            if a <= 6.5 && sb.asin() <= 27.0 * DEG {
                return m - 8.914 - 1.825 * sb + 0.026 * a - 0.378 * sb * (-2.25 * a).exp();
            }
            // Globe only, for geometries outside the ring formula's range.
            m - 8.94 + a * (2.446e-4 + a * (2.672e-4 + a * (-1.505e-6 + a * 4.767e-9)))
        }
        body::URANUS => {
            // Mallama & Hilton scale the brightness with the sub-Earth and sub-Sun
            // latitudes. sweph uses a fixed latitude term of -0.05 mag instead
            // (as if the mean latitude were always ~59.5 degrees); we copy that.
            m - 7.110 - 0.05 + a * (6.587e-3 + a * 1.045e-4)
        }
        body::NEPTUNE => {
            // Neptune brightened between 1980 and 2000; no phase term from Earth.
            let year = 2000.0 + (geo.tt - J2000) / 365.25;
            let mut v0 = -7.0;
            if year < 1980.0 {
                v0 = -6.89;
            } else if year < 2000.0 {
                v0 = -6.89 - 0.0055 * (year - 1980.0);
            }
            m + v0
        }
        body::PLUTO => m - 1.0,
        _ => 0.0,
    }
}

/// Moon magnitude. Allen's phase law up to a phase angle of about 147 degrees;
/// beyond that the thin crescent fades as (180 - a)^3, which is the law sweph
/// follows (fitted by probing; it joins Allen's curve continuously). The small
/// constant offset (0.00116 mag) was also measured against sweph.
fn moon_magnitude(r: f64, d: f64, a: f64) -> f64 {
    let m = 0.231158 + 5.0 * (r * d).log10();
    if a > 147.1386 {
        return m + 17.0756 - 7.5 * (180.0 - a).log10();
    }
    m + 0.026 * a + 4e-9 * a.powi(4)
}

/// First three numbers of a position.
fn xyz(tt: f64, ipl: i32, flags: i32) -> Result<Vec3> {
    let d = calc_tt(tt, ipl, flags)?.data;
    Ok([d[0], d[1], d[2]])
}

/// swe_pheno on TT.
///
/// A Calc error (unsupported body) or a missing observer place gives a result
/// with `flag` -1 and the message. Any other error is an `Err`.
pub fn pheno_tt(tt: f64, ipl: i32, iflag: i32) -> Result<PhenoResult> {
    let zero: PhenoSix = [0.0; 6];
    if (iflag & f::TOPOCTR) != 0 && state::topo().is_none() {
        return Ok(PhenoResult { flag: -1, error: "geographic position has not been set".to_string(), data: zero });
    }
    match pheno_inner(tt, ipl, iflag) {
        Err(e) if e.kind == ErrorKind::Calc => Ok(PhenoResult { flag: -1, error: e.message, data: zero }),
        r => r,
    }
}

fn pheno_inner(tt: f64, ipl: i32, iflag: i32) -> Result<PhenoResult> {
    let flag = pheno_flag(iflag);
    let ok = |data: PhenoSix| PhenoResult { flag, error: String::new(), data };
    let base = (iflag & PASS) | f::XYZ | f::EQUATORIAL | f::J2000;
    if ipl == body::SUN {
        let d = norm(xyz(tt, body::SUN, base)?);
        let diam = 2.0 * (696000.0 / (d * KM_PER_AU)).asin() * RAD;
        return Ok(ok([0.0, 0.0, 0.0, diam, -26.86 + 5.0 * d.log10(), 0.0]));
    }
    if ipl == body::EARTH {
        return Ok(ok([0.0, 0.0, 0.0, 180.0, 0.0, 0.0]));
    }

    let sun = xyz(tt, body::SUN, base)?;
    let g = xyz(tt, ipl, base)?;
    let elong = angle(g, sun) * RAD;
    // Nodes and apsides have only an elongation.
    if (body::MEAN_NODE..=body::OSCU_APOG).contains(&ipl) {
        return Ok(ok([0.0, 0.0, elong, 0.0, 0.0, 0.0]));
    }

    let d = norm(g);
    // Heliocentric position at the moment the light left the body.
    let lt = if iflag & f::TRUEPOS != 0 { 0.0 } else { d / C_AUDAY };
    let h = xyz(tt - lt, ipl, (base & !f::TOPOCTR) | f::HELCTR)?;
    let r = norm(h);
    let a = angle(scale(g, -1.0), scale(h, -1.0)) * RAD;
    let phase = (1.0 + (a * DEG).cos()) / 2.0;
    let diam = match body_radius_km(ipl) {
        Some(radius) => {
            // Math.min(1, x): a NaN stays a NaN.
            let x = radius / (d * KM_PER_AU);
            2.0 * (if x.is_nan() { x } else { x.min(1.0) }).asin() * RAD
        }
        None => 0.0,
    };

    let mag;
    let mut parallax = 0.0;
    if ipl == body::MOON {
        mag = moon_magnitude(r, d, a);
        if iflag & f::TOPOCTR != 0 {
            // Angle between the geocentric and topocentric directions.
            let gc = xyz(tt, body::MOON, base & !f::TOPOCTR)?;
            parallax = angle(gc, g) * RAD;
        } else {
            let dt = norm(xyz(tt, body::MOON, base | f::TRUEPOS)?);
            parallax = (EARTH_RADIUS_KM / (dt * KM_PER_AU)).asin() * RAD;
        }
    } else {
        mag = planet_magnitude(ipl, r, d, a, &Geometry { g, h, tt });
    }
    Ok(ok([a, phase, elong, diam, mag, parallax]))
}
