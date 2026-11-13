//! Ayanamsas: the offset between the tropical and a sidereal zodiac.
//!
//! Three kinds:
//! - Precession-based: a fixed value at a reference epoch, carried to any date
//!   by IAU 2006 precession, measured in the ecliptic of the reference epoch.
//! - Star-based: a reference star (or the Galactic Center) is pinned to a
//!   fixed sidereal longitude. Uses the star's apparent position (proper
//!   motion, light deflection, annual aberration) on the mean ecliptic of date.
//! - Galactic-equator based: the node of the galactic equator on the ecliptic
//!   is pinned to a fixed sidereal longitude.
//!
//! Star data: SIMBAD (ICRS, J2000 epoch, proper motion in mas/yr with RA
//! motion already multiplied by cos(dec)).

use crate::apparent::{aberrate, deflect};
use crate::engine::{get_engine, EngineBody};
use crate::error::{Error, Result};
use crate::frames::{mean_obliquity, precession_matrix};
use crate::math::{cross, degnorm, equ_to_ecl, from_polar, mtxv, mxv, sub, to_polar, Vec3, DEG, J2000, RAD};
use crate::state;

const J1900: f64 = 2415020.0;
const B1950: f64 = 2433282.42345905;

#[derive(Debug, Clone, Copy, PartialEq)]
struct Star {
    ra: f64,
    dec: f64,
    pmra: f64,
    pmdec: f64,
}

fn hms(h: f64, m: f64, s: f64) -> f64 {
    (h + m / 60.0 + s / 3600.0) * 15.0
}
fn dms(sign: f64, d: f64, m: f64, s: f64) -> f64 {
    sign * (d + m / 60.0 + s / 3600.0)
}

fn spica() -> Star { Star { ra: hms(13.0, 25.0, 11.57937), dec: dms(-1.0, 11.0, 9.0, 40.7501), pmra: -42.35, pmdec: -30.67 } }
fn revati() -> Star { Star { ra: hms(1.0, 13.0, 43.88735), dec: dms(1.0, 7.0, 34.0, 31.2745), pmra: 145.0, pmdec: -55.69 } }
fn pushya() -> Star { Star { ra: hms(8.0, 44.0, 41.09921), dec: dms(1.0, 18.0, 9.0, 15.5034), pmra: -17.67, pmdec: -229.26 } }
fn mula() -> Star { Star { ra: hms(17.0, 33.0, 36.52012), dec: dms(-1.0, 37.0, 6.0, 13.7648), pmra: -8.53, pmdec: -30.8 } }
fn galcenter() -> Star { Star { ra: hms(17.0, 45.0, 40.03599), dec: dms(-1.0, 29.0, 0.0, 28.1699), pmra: -2.755718425, pmdec: -5.547 } }

/// North galactic pole, ICRS.
const GAL_POLE_RA: f64 = 192.85948;
const GAL_POLE_DEC: f64 = 27.12825;

#[derive(Debug, Clone, Copy, PartialEq)]
enum Def {
    /// aya2000: value at J2000 TT; t0: the epoch whose ecliptic the precession is measured in.
    Prec { t0: f64, aya2000: f64 },
    Star { star: Star, lon: f64 },
    StarRa { star: Star, lon: f64 },
    GalEqu { lon: f64 },
}

fn p(aya2000: f64, t0: f64) -> Def {
    Def::Prec { t0, aya2000 }
}

/// Name and definition of a predefined mode. Precession-based modes give the
/// ayanamsa at J2000 TT and the defining epoch of each system (e.g. 1956 for
/// Lahiri, 499 for the Suryasiddhanta, 100 BC for the Babylonian systems).
fn mode_entry(mode: i32) -> Option<(&'static str, Def)> {
    Some(match mode {
        0 => ("Fagan/Bradley", p(24.740299966181, 2433282.5)),
        1 => ("Lahiri", p(23.857092325455, 2435534.5)),
        2 => ("De Luce", p(27.815752807481, 1721047.5)),
        3 => ("Raman", p(22.410791012073, 2415020.5)),
        4 => ("Usha/Shashi", p(20.057540999554, 2415020.5)),
        5 => ("Krishnamurti", p(23.760240012073, 2415020.5)),
        6 => ("Djwhal Khul", p(28.359678599555, 2415020.5)),
        7 => ("Yukteshwar", p(22.478802999554, 2415020.5)),
        8 => ("J.N. Bhasin", p(22.762136999555, 2415020.5)),
        9 => ("Babylonian/Kugler 1", p(23.53363990047, 1684532.5)),
        10 => ("Babylonian/Kugler 2", p(24.93363990047, 1684532.5)),
        11 => ("Babylonian/Kugler 3", p(25.78363990047, 1684532.5)),
        12 => ("Babylonian/Huber", p(24.73363990047, 1684532.5)),
        13 => ("Babylonian/Eta Piscium", p(24.522527972896, 1673935.5)),
        14 => ("Babylonian/Aldebaran = 15 Tau", p(24.75892392047, 1684532.5)),
        15 => ("Hipparchos", p(20.247788131861, 1674485.5)),
        16 => ("Sassanian", p(19.992959400184, 1927127.5)),
        17 => ("Galact. Center = 0 Sag", Def::Star { star: galcenter(), lon: 240.0 }),
        18 => ("J2000", p(0.0, J2000)),
        19 => ("J1900", p(1.396580999554, J1900)),
        20 => ("B1950", p(0.698370129142, B1950)),
        21 => ("Suryasiddhanta", p(20.895058854555, 1903342.5)),
        22 => ("Suryasiddhanta, mean Sun", p(20.680424904555, 1903342.5)),
        23 => ("Aryabhata", p(20.895059741112, 1903342.5)),
        24 => ("Aryabhata, mean Sun", p(20.657427361112, 1903342.5)),
        25 => ("SS Revati", p(20.103388394555, 1903342.5)),
        26 => ("SS Citra", p(23.005763294555, 1903342.5)),
        27 => ("True Citra", Def::Star { star: spica(), lon: 180.0 }),
        28 => ("True Revati", Def::Star { star: revati(), lon: 359.0 + 50.0 / 60.0 }),
        29 => ("True Pushya (PVRN Rao)", Def::Star { star: pushya(), lon: 106.0 }),
        30 => ("Galactic Center (Gil Brand)", Def::Star { star: galcenter(), lon: 244.376947 }),
        31 => ("Galactic Equator (IAU1958)", Def::GalEqu { lon: 240.000052 }),
        32 => ("Galactic Equator", Def::GalEqu { lon: 239.947132 }),
        33 => ("Galactic Equator mid-Mula", Def::GalEqu { lon: 246.613799 }),
        34 => ("Skydram (Mardyks)", p(30.017793876738, 2451074.5)),
        35 => ("True Mula (Chandra Hari)", Def::Star { star: mula(), lon: 240.0 }),
        36 => ("Dhruva/Gal.Center/Mula (Wilhelm)", Def::StarRa { star: galcenter(), lon: 246.0 + 40.0 / 60.0 }),
        37 => ("Aryabhata 522", p(20.575846984989, 1911767.5)),
        38 => ("Babylonian/Britton", p(24.615752807481, 1721047.5)),
        39 => ("\"Vedic\"/Sheoran", Def::Star { star: pushya(), lon: 103.492639 }),
        40 => ("Cochrane (Gal.Center = 0 Cap)", Def::Star { star: galcenter(), lon: 270.0 }),
        41 => ("Galactic Equator (Fiorenza)", p(25.000019094099, 2451544.5)),
        42 => ("Vettius Valens", p(22.79560932751, 1775815.5)),
        43 => ("Lahiri 1940", p(23.842323232073, 2415020.5)),
        44 => ("Lahiri VP285", p(23.86348120239, 1825150.5)),
        45 => ("Krishnamurti-Senthilathiban", p(23.780364956663, 1827430.5)),
        46 => ("Lahiri ICRC", p(23.856788988032, 2435534.5)),
        _ => return None,
    })
}

pub const SE_SIDM_USER: i32 = 255;
pub const SE_NSIDM_PREDEF: i32 = 47;

pub fn is_valid_mode(mode: i32) -> bool {
    mode_entry(mode).is_some() || mode == SE_SIDM_USER
}

/// Name of a predefined mode; None for anything else (sweph throws then).
pub fn ayanamsa_name(mode: i32) -> Option<&'static str> {
    mode_entry(mode).map(|(name, _)| name)
}

/// Longitude, on the mean ecliptic of t0, of the mean equinox of date tt.
/// Negative for tt after t0: the equinox moves backwards along the ecliptic.
pub fn equinox_longitude_in_ecliptic_of(tt: f64, t0: f64) -> f64 {
    let icrs = mtxv(precession_matrix(tt), [1.0, 0.0, 0.0]);
    let v = equ_to_ecl(mxv(precession_matrix(t0), icrs), mean_obliquity(t0));
    let mut l = v[1].atan2(v[0]) * RAD;
    if l > 180.0 {
        l -= 360.0;
    }
    l
}

/// Apparent direction of a star, mean equator of date (no nutation).
fn star_equator_of_date(star: Star, tt: f64) -> Vec3 {
    let years = (tt - J2000) / 365.25;
    let dec = star.dec + (star.pmdec / 3.6e6) * years;
    let ra = star.ra + (star.pmra / 3.6e6) * years / (star.dec * DEG).cos();
    let mut p = from_polar(ra * DEG, dec * DEG, 1.0);
    let engine = get_engine();
    let earth = engine.barycentric(EngineBody::Earth, tt);
    let sun = engine.barycentric(EngineBody::Sun, tt);
    p = deflect(p, p, sub(earth.pos, sun.pos));
    p = aberrate(p, earth.vel);
    mxv(precession_matrix(tt), p)
}

fn compute_def(def: Def, tt: f64) -> f64 {
    match def {
        Def::Prec { t0, aya2000 } => {
            let aya_t0 = aya2000 + equinox_longitude_in_ecliptic_of(J2000, t0);
            aya_t0 - equinox_longitude_in_ecliptic_of(tt, t0)
        }
        Def::Star { star, lon } => {
            let e = equ_to_ecl(star_equator_of_date(star, tt), mean_obliquity(tt));
            to_polar(e)[0] * RAD - lon
        }
        Def::StarRa { star, lon } => {
            // The ecliptic point on the star's meridian (same right ascension).
            let q = star_equator_of_date(star, tt);
            let ra = q[1].atan2(q[0]);
            let l = ra.sin().atan2(ra.cos() * mean_obliquity(tt).cos()) * RAD;
            l - lon
        }
        Def::GalEqu { lon } => {
            let pole = equ_to_ecl(
                mxv(precession_matrix(tt), from_polar(GAL_POLE_RA * DEG, GAL_POLE_DEC * DEG, 1.0)),
                mean_obliquity(tt),
            );
            let node = cross([0.0, 0.0, 1.0], pole);
            to_polar(node)[0] * RAD - lon
        }
    }
}

/// Mean ayanamsa (no nutation) in degrees for the current sidereal mode, at a
/// TT Julian day.
pub fn ayanamsa_mean(tt: f64) -> Result<f64> {
    let sid = state::sid();
    if sid.mode == SE_SIDM_USER {
        return Ok(degnorm(sid.ayan_t0 - equinox_longitude_in_ecliptic_of(tt, sid.t0)));
    }
    match mode_entry(sid.mode) {
        Some((_, def)) => Ok(degnorm(compute_def(def, tt))),
        None => Err(Error::type_error("Invalid ayanamsa")),
    }
}

/// Reference epoch and the ayanamsa at that epoch.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SiderealEpoch {
    pub t0: f64,
    pub aya_t0: f64,
}

/// Reference epoch and ayanamsa at that epoch, for SE_SIDBIT_ECL_T0. Star and
/// galactic modes have no fixed epoch; they use the date itself.
pub fn sidereal_epoch(tt: f64) -> Result<Option<SiderealEpoch>> {
    let sid = state::sid();
    if sid.mode == SE_SIDM_USER {
        return Ok(Some(SiderealEpoch { t0: sid.t0, aya_t0: sid.ayan_t0 }));
    }
    match mode_entry(sid.mode) {
        None => Ok(None),
        Some((_, Def::Prec { t0, aya2000 })) => {
            Ok(Some(SiderealEpoch { t0, aya_t0: aya2000 + equinox_longitude_in_ecliptic_of(J2000, t0) }))
        }
        Some(_) => Ok(Some(SiderealEpoch { t0: tt, aya_t0: ayanamsa_mean(tt)? })),
    }
}
