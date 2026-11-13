//! Local circumstances of a solar eclipse or an occultation: what an observer
//! at one place sees.

use crate::api_horizon::rise_trans;
use crate::eclipse_geom::{
    axis_hit, az_alt, core_shadow, covered_fraction, local_view, shadow, umbra_r, Target, SUN_TARGET,
};
use crate::eclipse_global::{ecl, penumbra_gap, umbra_gap};
use crate::eclipse_search::{crossing, minimize, root};
use crate::horizon::{pressure_at_height, refrac_extended, refrac_simple};
use crate::time::ut_to_tt;
use crate::Result;

pub use crate::eclipse_geom::{tt_to_ut, R_MOON};
pub use crate::math::norm;

/// `geo[2] ?? 0`: the height, 0 when the list has no third entry.
fn height(geo: &[f64]) -> f64 { geo.get(2).copied().unwrap_or(0.0) }

/// Apparent altitude the way sweph's eclipse functions refract: 10 C, pressure from height.
pub fn apparent_alt(true_alt: f64, h: f64) -> f64 {
    refrac_extended(true_alt, h, pressure_at_height(h), 10.0, 0.0065, 0).data
}

/// Instantaneous global type at tt: central bit plus total/annular/partial.
pub fn instant_type(tt: f64, tgt: &Target) -> Result<i32> {
    if penumbra_gap(tt, tgt)? >= 0.0 {
        return Ok(0);
    }
    let sh = shadow(tt, tgt)?;
    if let Some(hit) = axis_hit(&sh) {
        return Ok((if umbra_r(&sh, hit.s) > 0.0 { ecl::TOTAL } else { ecl::ANNULAR }) | ecl::CENTRAL);
    }
    if umbra_gap(tt, tgt)? < 0.0 {
        return Ok((if umbra_r(&sh, sh.x) > 0.0 { ecl::TOTAL } else { ecl::ANNULAR }) | ecl::NONCENTRAL);
    }
    Ok(ecl::PARTIAL | ecl::NONCENTRAL)
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LocalAttr {
    /// `type` in the TypeScript code. Local type: TOTAL, ANNULAR, PARTIAL or 0.
    pub kind: i32,
    pub visible: bool,
    /// The 8 basic sweph attributes plus the NASA magnitude.
    pub attr: [f64; 9],
}

/// sweph's EclipseAttributes at one instant for one observer.
pub fn local_attributes(tt: f64, geo: &[f64], tgt: &Target) -> Result<LocalAttr> {
    let v = local_view(tt, geo, tgt)?;
    let [az, alt] = az_alt(tt, geo, v.t);
    let app = apparent_alt(alt, height(geo));
    let mut attr = [0.0, 0.0, 0.0, 0.0, az, alt, app, v.sep, 0.0];
    let visible = app > 0.0;
    if v.sep >= v.rm + v.rt {
        return Ok(LocalAttr { kind: 0, visible, attr });
    }
    let kind = if v.sep <= (v.rm - v.rt).abs() {
        if v.rm > v.rt { ecl::TOTAL } else { ecl::ANNULAR }
    } else {
        ecl::PARTIAL
    };
    let ratio = if v.rt > 0.0 { v.rm / v.rt } else { 0.0 };
    attr[0] = if v.rt > 0.0 { (v.rt + v.rm - v.sep) / (2.0 * v.rt) } else { 1.0 };
    attr[1] = ratio;
    // When the Moon covers the whole disc sweph reports the area ratio, not 1.
    if v.rt == 0.0 {
        attr[2] = 1.0;
    } else {
        attr[2] = if kind == ecl::TOTAL { ratio * ratio } else { covered_fraction(v.rt, v.rm, v.sep) };
    }
    attr[3] = core_shadow(&shadow(tt, tgt)?);
    attr[8] = if kind == ecl::PARTIAL { attr[0] } else { ratio };
    Ok(LocalAttr { kind, visible, attr })
}

// --- contacts --------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LocalEclipse {
    /// `type` in the TypeScript code.
    pub kind: i32,
    /// TT of local maximum and contacts 1..4 (NaN when absent).
    pub t_max: f64,
    pub c1: f64,
    pub c2: f64,
    pub c3: f64,
    pub c4: f64,
}

fn sep_minus_radii(tt: f64, geo: &[f64], tgt: &Target) -> Result<f64> {
    let v = local_view(tt, geo, tgt)?;
    Ok(v.sep - v.rm - v.rt)
}

/// Local eclipse around the global maximum tt_global, or `None` if none here.
pub fn local_eclipse(tt_global: f64, geo: &[f64], tgt: &Target) -> Result<Option<LocalEclipse>> {
    let f = |t: f64| -> Result<f64> {
        let v = local_view(t, geo, tgt)?;
        Ok(v.sep - v.rm)
    };
    let t_max = minimize(&f, tt_global - 0.25, tt_global + 0.25, 1e-9)?;
    let v = local_view(t_max, geo, tgt)?;
    if v.sep >= v.rm + v.rt {
        return Ok(None);
    }
    let outer = |t: f64| sep_minus_radii(t, geo, tgt);
    let c1 = crossing(&outer, t_max, -1.0, 0.01, 0.3)?;
    let c4 = crossing(&outer, t_max, 1.0, 0.01, 0.3)?;
    let (mut c2, mut c3) = (f64::NAN, f64::NAN);
    let mut kind = ecl::PARTIAL;
    if v.sep < (v.rm - v.rt).abs() {
        kind = if v.rm > v.rt { ecl::TOTAL } else { ecl::ANNULAR };
        let inner = |t: f64| -> Result<f64> {
            let w = local_view(t, geo, tgt)?;
            Ok(w.sep - (w.rm - w.rt).abs())
        };
        c2 = crossing(&inner, t_max, -1.0, 0.002, 0.3)?;
        c3 = crossing(&inner, t_max, 1.0, 0.002, 0.3)?;
    }
    Ok(Some(LocalEclipse { kind, t_max, c1, c2, c3, c4 }))
}

// --- rising and setting --------------------------------------------------------

/// Apparent altitude of the lower limb of the target: our own stand-in for
/// sweph's rise_trans with SE_BIT_DISC_BOTTOM, atpress 0, attemp 0.
fn lower_limb_alt(tt: f64, geo: &[f64], tgt: &Target) -> Result<f64> {
    let v = local_view(tt, geo, tgt)?;
    let [_, alt] = az_alt(tt, geo, v.t);
    Ok(refrac_simple(alt - v.rt, pressure_at_height(height(geo)), 0.0, 0))
}

const SE_CALC_RISE: i32 = 1;
const SE_CALC_SET: i32 = 2;
const SE_BIT_DISC_BOTTOM: i32 = 8192;

/// `Math.min(a, b)`: NaN if either is NaN.
fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.min(b) }
}

/// Rising or setting (TT) of a body between t0 and t1 (TT), or NaN. sweph uses
/// rise_trans with SE_BIT_DISC_BOTTOM and atpress = attemp = 0; we call the
/// horizon module's rise_trans when it is available and otherwise solve for
/// the lower-limb altitude ourselves (`limb_alt`).
///
/// `geo` needs its three entries here: a missing height is passed to
/// rise_trans as 0.
pub fn rise_set_between(
    t0: f64, t1: f64, geo: &[f64], ipl: i32, star: Option<&str>,
    rising: bool, limb_alt: &dyn Fn(f64) -> Result<f64>,
) -> Result<f64> {
    if !(t1 > t0) {
        return Ok(f64::NAN);
    }
    let flag = (if rising { SE_CALC_RISE } else { SE_CALC_SET }) | SE_BIT_DISC_BOTTOM;
    // Any error from rise_trans is dropped, as the TypeScript `catch` does:
    // fall through to our own solver.
    if let Ok(r) = rise_trans(tt_to_ut(t0), ipl, star, 2, flag, [geo[0], geo[1], height(geo)], 0.0, 0.0) {
        if r.flag >= 0 {
            let t = ut_to_tt(r.data);
            return Ok(if t > t0 && t < t1 { t } else { f64::NAN });
        }
    }
    let step = 0.01;
    let mut a = t0;
    let mut ga = limb_alt(a)?;
    let mut b = js_min(t0 + step, t1);
    loop {
        let gb = limb_alt(b)?;
        if if rising { ga < 0.0 && gb >= 0.0 } else { ga >= 0.0 && gb < 0.0 } {
            return root(limb_alt, a, b, 1e-9);
        }
        if b >= t1 {
            break;
        }
        a = b;
        ga = gb;
        b = js_min(b + step, t1);
    }
    Ok(f64::NAN)
}

/// Sunrise or sunset between t0 and t1 (TT), or NaN.
pub fn sun_rise_set_between(t0: f64, t1: f64, geo: &[f64], rising: bool) -> Result<f64> {
    rise_set_between(t0, t1, geo, 0, None, rising, &|t| lower_limb_alt(t, geo, &SUN_TARGET))
}

/// Rising or setting of an occulted planet or star between t0 and t1 (TT), or NaN.
pub fn target_rise_set_between(t0: f64, t1: f64, geo: &[f64], tgt: &Target, rising: bool) -> Result<f64> {
    // An empty star name counts as no star, as in JavaScript (`tgt.star ? 0 : tgt.ipl`).
    let has_star = tgt.star.as_deref().is_some_and(|s| !s.is_empty());
    let ipl = if has_star { 0 } else { tgt.ipl };
    rise_set_between(t0, t1, geo, ipl, tgt.star.as_deref(), rising, &|t| lower_limb_alt(t, geo, tgt))
}

/// Whether the Sun's centre is above the horizon (apparent altitude > 0) at tt.
pub fn sun_up(tt: f64, geo: &[f64]) -> Result<bool> {
    if !tt.is_finite() {
        return Ok(false);
    }
    Ok(local_attributes(tt, geo, &SUN_TARGET)?.visible)
}
