//! Global circumstances of a solar eclipse or a lunar occultation: when and
//! of what type it is anywhere on Earth.

use crate::eclipse_geom::{
    axis_hit, bodies, penumbra_r, shadow, tt_to_ut, umbra_r, Bodies, Shadow, Target, EARTH_A, R_MOON,
};
use crate::eclipse_search::{crossing, geo_sep, minimize};
use crate::math::{cross, dot, norm, scale, Vec3, DEG};
use crate::Result;

/// The SE_ECL_* bits.
pub mod ecl {
    pub const CENTRAL: i32 = 1;
    pub const NONCENTRAL: i32 = 2;
    pub const TOTAL: i32 = 4;
    pub const ANNULAR: i32 = 8;
    pub const PARTIAL: i32 = 16;
    pub const ANNULAR_TOTAL: i32 = 32;
    pub const PENUMBRAL: i32 = 64;
    pub const VISIBLE: i32 = 128;
    pub const MAX_VISIBLE: i32 = 256;
    pub const C1: i32 = 512;
    pub const C2: i32 = 1024;
    pub const C3: i32 = 2048;
    pub const C4: i32 = 4096;
    pub const PENUMBBEG: i32 = 8192;
    pub const PENUMBEND: i32 = 16384;
}

/// Half-angle cosines of the penumbral (`cp`) and umbral (`cu`) cones.
struct ConeCos {
    cp: f64,
    cu: f64,
}

/// Half-angle cosines of the penumbral and umbral cones.
fn cone_cos(sh: &Shadow) -> ConeCos {
    let sp = (sh.r_t + R_MOON) / sh.d;
    let su = (sh.r_t - R_MOON) / sh.d;
    ConeCos { cp: (1.0 - sp * sp).sqrt(), cu: (1.0 - su * su).sqrt() }
}

/// Signed distance of the Earth from the penumbral cone; negative while the penumbra touches it.
pub fn penumbra_gap(tt: f64, tgt: &Target) -> Result<f64> {
    let sh = shadow(tt, tgt)?;
    Ok(sh.rho - penumbra_r(&sh, sh.x) - EARTH_A / cone_cos(&sh).cp)
}

/// Same for the umbral (or antumbral) cone.
pub fn umbra_gap(tt: f64, tgt: &Target) -> Result<f64> {
    let sh = shadow(tt, tgt)?;
    Ok(sh.rho - umbra_r(&sh, sh.x).abs() - EARTH_A / cone_cos(&sh).cu)
}

pub fn center_gap(tt: f64, tgt: &Target) -> Result<f64> {
    Ok(shadow(tt, tgt)?.rho - EARTH_A)
}

/// Signed core size at the central point (positive: umbra / total).
pub fn core_sign(tt: f64, tgt: &Target) -> Result<f64> {
    let sh = shadow(tt, tgt)?;
    let s = match axis_hit(&sh) {
        Some(hit) => hit.s,
        None => sh.x,
    };
    Ok(umbra_r(&sh, s))
}

/// East-west Besselian coordinate of the axis. It is zero when the axis lies
/// in the meridian plane of the target, i.e. at local apparent noon on the
/// central line.
fn bessel_x(tt: f64, tgt: &Target) -> Result<f64> {
    let sh = shadow(tt, tgt)?;
    let k: Vec3 = [0.0, 0.0, 1.0];
    let ex = cross(k, sh.u);
    Ok(dot(sh.p, scale(ex, 1.0 / norm(ex))))
}

#[derive(Debug, Clone, PartialEq)]
pub struct GlobalEclipse {
    /// `type` in the TypeScript code: the SE_ECL_* bits.
    pub kind: i32,
    /// TT of greatest eclipse.
    pub tt_max: f64,
    /// The ten sweph time slots, in UT. Only the first one when `full` is false.
    pub times: Vec<f64>,
}

/// Default `span` of `greatest_eclipse` in the TypeScript code, days.
pub const GREATEST_SPAN: f64 = 0.3;

/// Time (TT) of greatest eclipse near tt. sweph's times match the minimum of
/// the geocentric separation less both angular radii (to about a second),
/// not the closest approach of the shadow axis.
/// The TypeScript default for `span` is `GREATEST_SPAN`.
pub fn greatest_eclipse(tt: f64, tgt: &Target, span: f64) -> Result<f64> {
    let f = |t: f64| -> Result<f64> {
        let Bodies { m, t: tv } = bodies(t, tgt)?;
        let rm = (R_MOON / norm(m)).asin();
        let rt = if tgt.radius > 0.0 {
            // Math.min(1, x): a NaN stays a NaN.
            let x = tgt.radius / norm(tv);
            (if x > 1.0 { 1.0 } else { x }).asin()
        } else {
            0.0
        };
        Ok(geo_sep(t, tgt)? * DEG - rm - rt)
    };
    minimize(&f, tt - span, tt + span, 1e-9)
}

/// JavaScript truthiness of a number: not 0 and not NaN.
fn truthy(x: f64) -> bool { x != 0.0 && !x.is_nan() }

/// Global eclipse/occultation around the conjunction at tc (TT), or `None` if none.
/// The TypeScript default for `full` is true.
pub fn global_eclipse(tc: f64, tgt: &Target, full: bool) -> Result<Option<GlobalEclipse>> {
    // Quick rejection: penumbra plus Earth never reach this far (about 1.6 deg).
    if geo_sep(tc, tgt)? > 1.9 {
        return Ok(None);
    }
    let tt_max = greatest_eclipse(tc, tgt, GREATEST_SPAN)?;
    if penumbra_gap(tt_max, tgt)? >= 0.0 {
        return Ok(None);
    }
    if !full {
        return Ok(Some(GlobalEclipse { kind: 0, tt_max, times: vec![tt_to_ut(tt_max)] }));
    }
    let sh = shadow(tt_max, tgt)?;
    let central = sh.rho < EARTH_A;
    let ut = |t: f64| if t.is_finite() { tt_to_ut(t) } else { 0.0 };
    let out = |f: &dyn Fn(f64) -> Result<f64>, dir: f64| crossing(f, tt_max, dir, 0.02, 0.6);

    let mut times = vec![0.0; 10];
    times[0] = tt_to_ut(tt_max);
    times[2] = ut(out(&|t| penumbra_gap(t, tgt), -1.0)?);
    times[3] = ut(out(&|t| penumbra_gap(t, tgt), 1.0)?);

    let mut kind: i32;
    let sgn = core_sign(tt_max, tgt)?;
    if central {
        let c0 = out(&|t| center_gap(t, tgt), -1.0)?;
        let c1 = out(&|t| center_gap(t, tgt), 1.0)?;
        times[6] = ut(c0);
        times[7] = ut(c1);
        let s0 = core_sign(c0, tgt)?;
        let s1 = core_sign(c1, tgt)?;
        if (s0 > 0.0) != (sgn > 0.0) || (s1 > 0.0) != (sgn > 0.0) {
            kind = ecl::ANNULAR_TOTAL;
        } else {
            kind = if sgn > 0.0 { ecl::TOTAL } else { ecl::ANNULAR };
        }
        kind |= ecl::CENTRAL;
    } else if umbra_gap(tt_max, tgt)? < 0.0 {
        kind = (if sgn > 0.0 { ecl::TOTAL } else { ecl::ANNULAR }) | ecl::NONCENTRAL;
    } else {
        kind = ecl::PARTIAL | ecl::NONCENTRAL;
    }
    if kind & ecl::PARTIAL == 0 {
        times[4] = ut(out(&|t| umbra_gap(t, tgt), -1.0)?);
        times[5] = ut(out(&|t| umbra_gap(t, tgt), 1.0)?);
    }
    // Local apparent noon on the central line (or nearest limb point).
    let b0 = bessel_x(tt_max, tgt)?;
    let h = |t: f64| -> Result<f64> { if b0 < 0.0 { bessel_x(t, tgt) } else { Ok(-bessel_x(t, tgt)?) } };
    let mut tn = crossing(&h, tt_max, 1.0, 0.02, 0.6)?;
    if !tn.is_finite() {
        tn = crossing(&h, tt_max, -1.0, 0.02, 0.6)?;
    }
    // sweph leaves local noon at 0 when it falls outside the eclipse.
    times[1] = if truthy(times[2]) && truthy(times[3]) && ut(tn) >= times[2] && ut(tn) <= times[3] { ut(tn) } else { 0.0 };
    Ok(Some(GlobalEclipse { kind, tt_max, times }))
}
