//! Lunar eclipses.
//!
//! The Earth's shadow is a pair of cones (umbra and penumbra) built from the
//! Sun's and the Earth's radii. The atmosphere makes the real shadow larger;
//! sweph's sizes match the geometric cone radii at the Moon's distance scaled
//! by fixed factors, which we measured by probing (umbra x 1.013953,
//! penumbra x 1.007915; compare Danjon's 1/85 enlargement). Magnitudes are
//! measured in km on the plane through the Moon, perpendicular to the axis.

use crate::eclipse_geom::{az_alt, bodies, observer_vec, Bodies, R_MOON, R_SUN, SUN_TARGET};
use crate::eclipse_local::{apparent_alt, rise_set_between};
use crate::eclipse_saros::lunar_saros;
use crate::eclipse_search::{crossing, minimize, next_zero};
use crate::frames::mean_obliquity;
use crate::horizon::{pressure_at_height, refrac_simple};
use crate::math::{clamp, dot, norm, scale, sub, Vec3, RAD};
use crate::time::{tt_to_ut, ut_to_tt};
use crate::Result;

pub use crate::math::DEG;

const RE: f64 = 6378.137;
const K_UMBRA: f64 = 1.0139531623;
const K_PENUMBRA: f64 = 1.0079151782;

const ECL_TOTAL: i32 = 4;
const ECL_PARTIAL: i32 = 16;
const ECL_PENUMBRAL: i32 = 64;
const ECL_VISIBLE: i32 = 128;
const ECL_MAX_VISIBLE: i32 = 256;
const ERR: i32 = -1;

/// `geo[2] ?? 0`: the height, 0 when the list has no third entry.
fn height(geo: &[f64]) -> f64 { geo.get(2).copied().unwrap_or(0.0) }

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EarthShadow {
    /// Distance of the Moon's centre from the shadow axis, km.
    pub dk: f64,
    /// Umbra (`u`) and penumbra (`p`) radii at the Moon, km.
    pub u: f64,
    pub p: f64,
    /// Geocentric distance of the Moon from the anti-Sun point, degrees.
    pub sep: f64,
    pub m: Vec3,
}

pub fn earth_shadow(tt: f64) -> Result<EarthShadow> {
    let Bodies { m, t: s } = bodies(tt, &SUN_TARGET)?;
    let ds = norm(s);
    let u = scale(s, -1.0 / ds);
    let proj = dot(m, u);
    let dk = norm(sub(m, scale(u, proj)));
    let umbra = K_UMBRA * (RE - proj * (R_SUN - RE) / ds);
    let penumbra = K_PENUMBRA * (RE + proj * (R_SUN + RE) / ds);
    let sep = clamp(proj / norm(m), -1.0, 1.0).acos() * RAD;
    Ok(EarthShadow { dk, u: umbra, p: penumbra, sep, m })
}

pub fn umbral_mag(s: &EarthShadow) -> f64 { (s.u + R_MOON - s.dk) / (2.0 * R_MOON) }
pub fn penumbral_mag(s: &EarthShadow) -> f64 { (s.p + R_MOON - s.dk) / (2.0 * R_MOON) }

fn type_of(s: &EarthShadow) -> i32 {
    let um = umbral_mag(s);
    if um >= 1.0 {
        return ECL_TOTAL;
    }
    if um > 0.0 {
        return ECL_PARTIAL;
    }
    if penumbral_mag(s) > 0.0 {
        return ECL_PENUMBRAL;
    }
    0
}

/// Ecliptic longitude of the Moon minus that of the anti-Sun, degrees in [-180, 180).
fn opp_diff(tt: f64) -> Result<f64> {
    let Bodies { m, t: s } = bodies(tt, &SUN_TARGET)?;
    let eps = mean_obliquity(tt);
    let lon = |v: Vec3| (v[1] * eps.cos() + v[2] * eps.sin()).atan2(v[0]);
    let d = (lon(m) - lon(s)) * RAD - 180.0;
    Ok(((d + 180.0) % 360.0 + 360.0) % 360.0 - 180.0)
}

fn next_opposition(tt: f64, dir: f64) -> Result<f64> {
    next_zero(&opp_diff, tt, dir, 12.19)
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LunarEclipse {
    /// `type` in the TypeScript code.
    pub kind: i32,
    pub tt_max: f64,
    /// TT of the contacts, NaN when absent: [P1, U1, U2, U3, U4, P4].
    pub c: [f64; 6],
}

fn lunar_at(t_opp: f64) -> Result<Option<LunarEclipse>> {
    // No eclipse is possible this far from the shadow axis (penumbra + Moon is under 1.7 deg).
    if earth_shadow(t_opp)?.sep > 1.9 {
        return Ok(None);
    }
    // sweph's maximum matches the minimum of (distance - umbra radius) for
    // umbral eclipses and (distance - penumbra radius) for penumbral ones.
    let t0 = minimize(&|t| Ok(earth_shadow(t)?.dk), t_opp - 0.3, t_opp + 0.3, 1e-9)?;
    let kind = type_of(&earth_shadow(t0)?);
    if kind == 0 {
        return Ok(None);
    }
    let tt_max = if kind == ECL_PENUMBRAL {
        minimize(&|t| { let e = earth_shadow(t)?; Ok(e.dk - e.p) }, t0 - 0.05, t0 + 0.05, 1e-9)?
    } else {
        minimize(&|t| { let e = earth_shadow(t)?; Ok(e.dk - e.u) }, t0 - 0.05, t0 + 0.05, 1e-9)?
    };
    let out = |g: &dyn Fn(f64) -> Result<f64>, dir: f64| crossing(g, tt_max, dir, 0.02, 0.4);
    let pen = |t: f64| -> Result<f64> { let e = earth_shadow(t)?; Ok(e.dk - e.p - R_MOON) };
    let par = |t: f64| -> Result<f64> { let e = earth_shadow(t)?; Ok(e.dk - e.u - R_MOON) };
    let tot = |t: f64| -> Result<f64> { let e = earth_shadow(t)?; Ok(e.dk - e.u + R_MOON) };
    let mut c = [out(&pen, -1.0)?, f64::NAN, f64::NAN, f64::NAN, f64::NAN, out(&pen, 1.0)?];
    if kind != ECL_PENUMBRAL {
        c[1] = out(&par, -1.0)?;
        c[4] = out(&par, 1.0)?;
    }
    if kind == ECL_TOTAL {
        c[2] = out(&tot, -1.0)?;
        c[3] = out(&tot, 1.0)?;
    }
    Ok(Some(LunarEclipse { kind, tt_max, c }))
}

/// sweph's lunar ifltype filter: centrality bits are ignored, 0 means any.
/// Gives the mask, or the error message.
fn lunar_filter(ifltype: i32) -> std::result::Result<i32, &'static str> {
    let f = ifltype & !3;
    if f & (8 | 32) != 0 {
        return Err("annular lunar eclipses don't exist");
    }
    Ok(if f == 0 { ECL_TOTAL | ECL_PARTIAL | ECL_PENUMBRAL } else { f })
}

const MAX_LUNATIONS: i32 = 7500;

fn next_lunar(start_ut: f64, backwards: bool, accept: &dyn Fn(&LunarEclipse) -> bool) -> Result<Option<LunarEclipse>> {
    let dir = if backwards { -1.0 } else { 1.0 };
    let mut tt = ut_to_tt(start_ut) - dir * 2.0;
    for _ in 0..MAX_LUNATIONS {
        let to = next_opposition(tt, dir)?;
        if !to.is_finite() {
            return Ok(None);
        }
        tt = to + dir * 0.5;
        let Some(e) = lunar_at(to)? else { continue };
        let tmax = tt_to_ut(e.tt_max);
        // sweph skips an eclipse whose maximum is within 0.0001 day of the start.
        if (if backwards { tmax < start_ut - 1e-4 } else { tmax > start_ut + 1e-4 }) && accept(&e) {
            return Ok(Some(e));
        }
    }
    Ok(None)
}

const NOT_FOUND: &str = "open-ephemeris: no eclipse of the requested type exists";
fn ut_or_0(t: f64) -> f64 { if t.is_finite() { tt_to_ut(t) } else { 0.0 } }

/// Result of `lunar_search`: `{ flag, error, data }` with the 8 time slots of `lun_eclipse_when`.
#[derive(Debug, Clone, PartialEq)]
pub struct LunarSearch {
    pub flag: i32,
    pub error: String,
    pub data: [f64; 8],
}

pub fn lunar_search(tjd_start: f64, ifltype: i32, backwards: bool) -> Result<LunarSearch> {
    let fail = |error: &str| LunarSearch { flag: ERR, error: error.to_string(), data: [0.0; 8] };
    let mask = match lunar_filter(ifltype) {
        Ok(mask) => mask,
        Err(error) => return Ok(fail(error)),
    };
    if mask & (ECL_TOTAL | ECL_PARTIAL | ECL_PENUMBRAL) == 0 {
        return Ok(fail(NOT_FOUND));
    }
    let Some(e) = next_lunar(tjd_start, backwards, &|x| (x.kind & mask) != 0)? else {
        return Ok(fail(NOT_FOUND));
    };
    let c = e.c;
    Ok(LunarSearch {
        flag: e.kind,
        error: String::new(),
        data: [tt_to_ut(e.tt_max), 0.0, ut_or_0(c[1]), ut_or_0(c[4]), ut_or_0(c[2]), ut_or_0(c[3]), ut_or_0(c[0]), ut_or_0(c[5])],
    })
}

// --- local ----------------------------------------------------------------------------

/// Topocentric Moon azimuth, true and apparent altitude.
fn moon_horizon(tt: f64, g: &[f64]) -> Result<[f64; 3]> {
    let m = sub(earth_shadow(tt)?.m, observer_vec(tt, g));
    let [az, alt] = az_alt(tt, g, m);
    Ok([az, alt, apparent_alt(alt, height(g))])
}

struct Attributes {
    kind: i32,
    visible: bool,
    data: [f64; 11],
}

fn attributes(tt: f64, g: &[f64]) -> Result<Attributes> {
    let s = earth_shadow(tt)?;
    let kind = type_of(&s);
    let [az, alt, app] = moon_horizon(tt, g)?;
    let (um, pm) = (umbral_mag(&s), penumbral_mag(&s));
    let saros = lunar_saros(tt_to_ut(tt));
    let (s0, s1) = (saros[0] as f64, saros[1] as f64);
    if kind == 0 {
        return Ok(Attributes { kind, visible: app > 0.0, data: [0.0, pm, 0.0, 0.0, az, alt, app, 0.0, 0.0, s0, s1] });
    }
    // Math.max(0, um): a NaN stays a NaN.
    let u = if um < 0.0 { 0.0 } else { um };
    Ok(Attributes { kind, visible: app > 0.0, data: [u, pm, 0.0, 0.0, az, alt, app, s.sep, u, s0, s1] })
}

/// Result of `lunar_how`: `{ flag, error, data }` with the 11 slots of `lun_eclipse_how`.
#[derive(Debug, Clone, PartialEq)]
pub struct LunarHow {
    pub flag: i32,
    pub error: String,
    pub data: [f64; 11],
}

pub fn lunar_how(tjd_ut: f64, g: &[f64]) -> Result<LunarHow> {
    let a = attributes(ut_to_tt(tjd_ut), g)?;
    Ok(LunarHow { flag: if a.visible { a.kind } else { 0 }, error: String::new(), data: a.data })
}

/// Lower-limb apparent altitude of the Moon, as rise_trans with SE_BIT_DISC_BOTTOM.
fn moon_lower_limb(tt: f64, g: &[f64]) -> Result<f64> {
    let m = sub(earth_shadow(tt)?.m, observer_vec(tt, g));
    let [_, alt] = az_alt(tt, g, m);
    let r = (R_MOON / norm(m)).asin() * RAD;
    Ok(refrac_simple(alt - r, pressure_at_height(height(g)), 0.0, 0))
}

fn rise_set(t0: f64, t1: f64, g: &[f64], rising: bool) -> Result<f64> {
    rise_set_between(t0, t1, g, 1, None, rising, &|t| moon_lower_limb(t, g))
}

/// Result of `lunar_local`: `{ flag, error, data, attributes }` as `lun_eclipse_when_loc` returns them.
#[derive(Debug, Clone, PartialEq)]
pub struct LunarLocal {
    pub flag: i32,
    pub error: String,
    pub data: [f64; 10],
    pub attributes: [f64; 11],
}

pub fn lunar_local(tjd_start: f64, g: &[f64], backwards: bool) -> Result<LunarLocal> {
    let dir = if backwards { -1.0 } else { 1.0 };
    let mut start = tjd_start;
    for _ in 0..MAX_LUNATIONS {
        let Some(e) = next_lunar(start, backwards, &|_| true)? else { break };
        start = tt_to_ut(e.tt_max) + dir * 1e-3;
        if let Some(r) = local_result(&e, g)? {
            return Ok(r);
        }
    }
    Ok(LunarLocal { flag: ERR, error: NOT_FOUND.to_string(), data: [0.0; 10], attributes: [0.0; 11] })
}

const VIS_BITS: [i32; 6] = [8192, 512, 1024, 2048, 4096, 16384];

fn local_result(e: &LunarEclipse, g: &[f64]) -> Result<Option<LunarLocal>> {
    let vis = |t: f64| -> Result<bool> { Ok(t.is_finite() && moon_horizon(t, g)?[2] > 0.0) };
    let (t0, t1) = (e.c[0], e.c[5]);
    let rise = rise_set(t0, t1, g, true)?;
    let set = rise_set(t0, t1, g, false)?;
    // Contact bits use the Moon's centre above the horizon; the times
    // themselves are kept only between moonrise and moonset (lower limb), as
    // sweph does. The two rules disagree for a minute or so around the horizon.
    let (has_rise, has_set) = (rise.is_finite(), set.is_finite());
    let in_window = |c: f64| -> Result<bool> {
        if !c.is_finite() {
            return Ok(false);
        }
        if !has_rise && !has_set {
            return vis(c);
        }
        if has_rise && has_set && set < rise {
            return Ok(c <= set || c >= rise);
        }
        Ok((!has_rise || c >= rise) && (!has_set || c <= set))
    };
    let mut flag = 0;
    for (i, &c) in e.c.iter().enumerate() {
        if vis(c)? {
            flag |= VIS_BITS[i];
        }
    }
    let mut shown = [f64::NAN; 6];
    for (i, &c) in e.c.iter().enumerate() {
        if in_window(c)? {
            shown[i] = c;
        }
    }
    let max_vis = vis(e.tt_max)?;
    if max_vis {
        flag |= ECL_MAX_VISIBLE;
    }
    if flag == 0 && !rise.is_finite() && !set.is_finite() {
        return Ok(None);
    }
    flag |= ECL_VISIBLE;
    let mut t_max = e.tt_max;
    if !max_vis {
        if rise.is_finite() && rise > t_max {
            t_max = rise;
        } else if set.is_finite() && set < t_max {
            t_max = set;
        }
    }
    // The reported type is that of the part of the eclipse above the horizon.
    let visible = |a: f64, b: f64| -> Result<bool> {
        for t in [a, b, (a + b) / 2.0] {
            if in_window(t)? {
                return Ok(true);
            }
        }
        Ok((has_rise && rise > a && rise < b) || (has_set && set > a && set < b))
    };
    let mut kind = ECL_PENUMBRAL;
    if e.kind == ECL_TOTAL && visible(e.c[2], e.c[3])? {
        kind = ECL_TOTAL;
    } else if e.kind != ECL_PENUMBRAL && visible(e.c[1], e.c[4])? {
        kind = ECL_PARTIAL;
    }
    flag |= kind;
    let data = [
        tt_to_ut(t_max), 0.0, ut_or_0(shown[1]), ut_or_0(shown[4]), ut_or_0(shown[2]), ut_or_0(shown[3]),
        ut_or_0(shown[0]), ut_or_0(shown[5]), ut_or_0(rise), ut_or_0(set),
    ];
    Ok(Some(LunarLocal { flag, error: String::new(), data, attributes: attributes(t_max, g)?.data }))
}
