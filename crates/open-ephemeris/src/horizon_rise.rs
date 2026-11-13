//! swe_rise_trans and swe_rise_trans_true_hor: times of rising, setting and
//! meridian transits.
//!
//! Definitions (they follow sweph, checked by observing its results):
//! - Rise and set: the true topocentric altitude of the body's centre equals
//!   the horizon height minus refraction, minus the semi-diameter for the
//!   upper limb (the default) or plus it for the lower limb. Refraction uses
//!   the extended model at the apparent horizon height. The dip of the
//!   horizon only matters when the horizon height is at or below it.
//! - Twilight (Sun only): the centre at -6, -12 or -18 degrees, geometric.
//! - Transits: the topocentric hour angle is 0 (upper) or 180 (lower).
//! - Events are searched in the 26 hours after the start time. If none is
//!   found, the body is circumpolar (flag -2).
//!
//! The root search samples the altitude every half hour and refines each sign
//! change by bisection with secant steps.

use crate::calc::{calc_tt, f};
use crate::error::ErrorKind;
use crate::frames::{gast_deg, true_obliquity};
use crate::horizon::{equ_to_hor, extended_refraction, horizon_dip, pressure_at_height, refrac_extended, SE_APP_TO_TRUE};
use crate::horizon_azalt::ecl_to_equ_deg;
use crate::math::{degnorm, KM_PER_AU, RAD};
use crate::stars::{active_catalogue, star_calc_tt, StarRecord};
use crate::state::{self, Topo};
use crate::time::ut_to_tt;
use crate::Result;

pub const SE_CALC_RISE: i32 = 1;
pub const SE_CALC_SET: i32 = 2;
pub const SE_CALC_MTRANSIT: i32 = 4;
pub const SE_CALC_ITRANSIT: i32 = 8;
const BIT_GEOCTR_NO_ECL_LAT: i32 = 128;
const BIT_DISC_CENTER: i32 = 256;
const BIT_NO_REFRACTION: i32 = 512;
const BIT_CIVIL_TWILIGHT: i32 = 1024;
const BIT_NAUTIC_TWILIGHT: i32 = 2048;
const BIT_ASTRO_TWILIGHT: i32 = 4096;
const BIT_DISC_BOTTOM: i32 = 8192;
const BIT_FIXED_DISC_SIZE: i32 = 16384;
const BIT_FORCE_SLOW_METHOD: i32 = 32768;

const EPHMASK: i32 = f::JPLEPH | f::SWIEPH | f::MOSEPH;

/// Body radii in km (IAU mean values), by sweph body number. 0 for other bodies.
fn radius_km(ipl: i32) -> f64 {
    match ipl {
        0 => 696000.0,
        1 => 1737.4,
        2 => 2439.7,
        3 => 6051.8,
        4 => 3389.5,
        5 => 69911.0,
        6 => 58232.0,
        7 => 25362.0,
        8 => 24622.0,
        9 => 1188.3,
        _ => 0.0,
    }
}

/// Distances (km) used for SE_BIT_FIXED_DISC_SIZE: 1 AU for the Sun, mean distance for the Moon.
fn fixed_dist_km(ipl: i32) -> Option<f64> {
    match ipl {
        0 => Some(KM_PER_AU),
        1 => Some(384400.0),
        _ => None,
    }
}

/// Search window after the start time, days.
const WINDOW: f64 = 26.0 / 24.0;
const STEP: f64 = 1.0 / 48.0;

#[derive(Debug, Clone, PartialEq)]
pub struct RiseTransResult {
    pub flag: i32,
    pub error: String,
    pub data: f64,
}

struct Place {
    ra: f64,
    dec: f64,
    dist: f64,
}

/// `Math.min(a, b)`: a NaN on either side gives NaN.
fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.min(b) }
}

/// `starname`: None or an empty name means the body `ipl`.
/// `geopos` is [longitude, latitude, height].
#[allow(clippy::too_many_arguments)]
pub fn rise_trans(
    ut: f64, ipl: i32, starname: Option<&str>, epheflag: i32, rsmi: i32,
    geopos: [f64; 3], atpress: f64, attemp: f64, horhgt: f64,
) -> Result<RiseTransResult> {
    let [lon, lat, height] = geopos;
    let mut star_rec = None;
    if let Some(name) = starname.filter(|s| !s.is_empty()) {
        let r = active_catalogue().lookup_v1(name);
        if r.rec.is_none() {
            return Ok(RiseTransResult { flag: -1, error: r.error, data: 0.0 });
        }
        star_rec = r.rec;
    }
    let star: Option<&StarRecord> = star_rec.as_deref();
    // sweph leaves the observer set as the topocentric position.
    state::update(|s| s.topo = Some(Topo { lon, lat, alt: height }));

    let geo_no_lat = (rsmi & BIT_GEOCTR_NO_ECL_LAT) != 0;
    let eph = epheflag & EPHMASK;

    let place = |t: f64| -> Result<Place> {
        let tt = ut_to_tt(t);
        if geo_no_lat {
            let x = position(star, ipl, tt, eph)?;
            let [ra, dec] = ecl_to_equ_deg(x[0], 0.0, true_obliquity(tt));
            return Ok(Place { ra, dec, dist: x[2] });
        }
        let x = position(star, ipl, tt, eph | f::EQUATORIAL | f::TOPOCTR)?;
        Ok(Place { ra: x[0], dec: x[1], dist: x[2] })
    };
    let lst = |t: f64| degnorm(gast_deg(t, ut_to_tt(t)) + lon);
    let none = || RiseTransResult { flag: -2, error: format!("rise or set not found for planet {ipl}"), data: 0.0 };
    let found = |t: f64| RiseTransResult { flag: 0, error: String::new(), data: t };

    let search = || -> Result<RiseTransResult> {
        // Rise and set bits take priority over transit bits; ITRANSIT wins over
        // MTRANSIT. No event bit means rise.
        if rsmi & (SE_CALC_RISE | SE_CALC_SET) == 0 && rsmi & (SE_CALC_MTRANSIT | SE_CALC_ITRANSIT) != 0 {
            let target = if rsmi & SE_CALC_ITRANSIT != 0 { 180.0 } else { 0.0 };
            let hour_angle = |x: f64| -> Result<f64> {
                let mut d = degnorm(lst(x) - place(x)?.ra - target);
                if d > 180.0 {
                    d -= 360.0;
                }
                Ok(d)
            };
            // A transit always exists in the window; the None case is a safety net.
            return Ok(match find_crossing(&hour_angle, ut, 1, true)? {
                Some(t) => found(t),
                None => none(),
            });
        }
        let setting = (rsmi & SE_CALC_SET) != 0;

        // Altitude the centre must reach.
        let is_sun = star.is_none() && ipl == 0;
        let mut twilight = 0.0;
        if is_sun {
            if rsmi & BIT_ASTRO_TWILIGHT != 0 {
                twilight = -18.0;
            } else if rsmi & BIT_NAUTIC_TWILIGHT != 0 {
                twilight = -12.0;
            } else if rsmi & BIT_CIVIL_TWILIGHT != 0 {
                twilight = -6.0;
            }
        }
        let base: f64;
        let mut limb = 0.0;
        if twilight != 0.0 {
            base = twilight;
        } else {
            let hh = horhgt;
            if rsmi & BIT_NO_REFRACTION != 0 {
                base = hh;
            } else {
                let press = if atpress == 0.0 { pressure_at_height(height) } else { atpress };
                let lapse = state::lapse_rate();
                let dip = horizon_dip(height, press, attemp, lapse);
                if hh > dip {
                    base = refrac_extended(hh, height, press, attemp, lapse, SE_APP_TO_TRUE).data;
                } else {
                    // Horizon at or below the dip: the visible horizon is the dip line.
                    base = js_min(hh, dip - extended_refraction(dip, press, attemp));
                }
            }
            if rsmi & BIT_DISC_CENTER != 0 {
                limb = 0.0;
            } else if rsmi & BIT_DISC_BOTTOM != 0 {
                limb = 1.0;
            } else {
                limb = -1.0;
            }
        }
        let radius = if star.is_some() { 0.0 } else { radius_km(ipl) };
        let fixed_dist = if rsmi & BIT_FIXED_DISC_SIZE != 0 { fixed_dist_km(ipl) } else { None };
        let semi = |dist_au: f64| -> f64 {
            if radius == 0.0 {
                return 0.0;
            }
            let d = fixed_dist.unwrap_or(dist_au * KM_PER_AU);
            js_min(1.0, radius / d).asin() * RAD
        };
        let height_above = |t: f64| -> Result<f64> {
            let p = place(t)?;
            let alt = equ_to_hor(lst(t), lat, p.ra, p.dec)[1];
            Ok(alt - (base + limb * semi(p.dist)))
        };
        // With both RISE and SET, sweph's fast method (Sun up to 65 degrees of
        // latitude, other bodies up to 60, not for stars) returns the set; its
        // slow method returns whichever comes first.
        let slow = star.is_some()
            || (rsmi & BIT_FORCE_SLOW_METHOD) != 0
            || lat.abs() > (if is_sun { 65.0 } else { 60.0 });
        let both = setting && (rsmi & SE_CALC_RISE) != 0 && slow;
        let dir = if both { 0 } else if setting { -1 } else { 1 };
        Ok(match find_crossing(&height_above, ut, dir, false)? {
            Some(t) => found(t),
            None => none(),
        })
    };

    match search() {
        Err(e) if e.kind == ErrorKind::Calc => Ok(RiseTransResult { flag: -1, error: e.message, data: 0.0 }),
        r => r,
    }
}

/// Apparent position [lon/ra, lat/dec, dist, speeds] of a planet or star at TT.
fn position(star: Option<&StarRecord>, ipl: i32, tt: f64, flags: i32) -> Result<[f64; 6]> {
    if let Some(s) = star {
        return Ok(star_calc_tt(s, tt, flags)?.data);
    }
    let r = calc_tt(tt, ipl, flags)?;
    Ok(r.data)
}

/// First time in (t0, t0 + WINDOW] where f crosses zero in the given
/// direction (+1 rising through zero, -1 falling, 0 either). For wrapped angles,
/// `wrapped` skips the jump at +-180.
fn find_crossing(f: &dyn Fn(f64) -> Result<f64>, t0: f64, dir: i32, wrapped: bool) -> Result<Option<f64>> {
    let n = (WINDOW / STEP).ceil();
    let step = WINDOW / n;
    let mut ta = t0;
    let mut fa = f(ta)?;
    for i in 1..=(n as i32) {
        let tb = t0 + i as f64 * step;
        let fb = f(tb)?;
        let up = fa < 0.0 && fb >= 0.0;
        let down = fa > 0.0 && fb <= 0.0;
        let crosses = if dir > 0 { up } else if dir < 0 { down } else { up || down };
        if crosses && !(wrapped && (fb - fa).abs() > 90.0) {
            let t = refine(f, ta, fa, tb, fb)?;
            if t > t0 && t <= t0 + WINDOW {
                return Ok(Some(t));
            }
        }
        ta = tb;
        fa = fb;
    }
    Ok(None)
}

/// Root of f between a and b (signs differ), Illinois false-position method.
fn refine(f: &dyn Fn(f64) -> Result<f64>, a: f64, fa: f64, b: f64, fb: f64) -> Result<f64> {
    let (mut a, mut fa, mut b, mut fb) = (a, fa, b, fb);
    let mut side = 0;
    let mut m = a;
    for _ in 0..50 {
        let prev = m;
        m = (a * fb - b * fa) / (fb - fa);
        if !(m >= a && m <= b) {
            m = (a + b) / 2.0;
        }
        let fm = f(m)?;
        if fm == 0.0 || (m - prev).abs() < 1e-9 {
            return Ok(m);
        }
        if (fm < 0.0) == (fb < 0.0) {
            b = m;
            fb = fm;
            if side == -1 {
                fa /= 2.0;
            }
            side = -1;
        } else {
            a = m;
            fa = fm;
            if side == 1 {
                fb /= 2.0;
            }
            side = 1;
        }
    }
    Ok(m)
}
