//! Solar and lunar eclipses, and occultations by the Moon (the swe_sol_eclipse_*,
//! swe_lun_eclipse_* and swe_lun_occult_* family).
//!
//! The geometry follows Meeus ("Astronomical Algorithms", ch. 54-55) and the
//! Besselian-element method of the Explanatory Supplement. Return shapes and
//! flag values follow sweph.

use crate::api_horizon::Geopos;
use crate::calc::{calc_safe, f};
use crate::eclipse_geom::{axis_hit, planet_radius, shadow, surface_lon_lat, Target, EARTH_A, SUN_TARGET};
use crate::eclipse_global::{ecl, global_eclipse, GlobalEclipse};
use crate::eclipse_local::{
    instant_type, local_attributes, local_eclipse, sun_rise_set_between, sun_up, target_rise_set_between, LocalEclipse,
};
use crate::eclipse_lunar::{lunar_how, lunar_local, lunar_search};
use crate::eclipse_saros::solar_saros;
use crate::eclipse_search::next_conjunction;
use crate::eclipse_star::star_target;
use crate::math::scale;
use crate::time::{tt_to_ut, ut_to_tt};
use crate::Result;

// ---- result types (same names and array lengths as sweph's declarations) ----

/// Lunar eclipse times, UT Julian days (0 if the phase does not occur): [0] maximum, [1] unused,
/// [2]/[3] partial start/end, [4]/[5] totality start/end, [6]/[7] penumbral start/end.
pub type EclipseTimes = [f64; 8];
/// Lunar eclipse times from one place: the 8 `EclipseTimes` slots, then [8] moonrise, [9] moonset.
pub type EclipseTimes2 = [f64; 10];
/// Global solar eclipse or occultation times, UT Julian days (0 if not applicable).
/// [0] maximum, [1] local noon, [2]/[3] start/end, [4]/[5] totality start/end,
/// [6]/[7] central line start/end, [8] annular becomes total, [9] total becomes annular.
pub type EclipseTimes3 = [f64; 10];
/// Local solar eclipse or occultation times, UT Julian days (0 if none).
/// [0] maximum, [1]-[4] contacts 1-4, [5] rise and [6] set of the Sun (or occulted object) during the event.
pub type EclipseTimes4 = [f64; 7];
/// Eclipse position on Earth in degrees: [0] longitude, [1] latitude of the central line.
/// Slots 2-9 (umbra and penumbra limits) are always 0.
pub type EclipseCoords = [f64; 10];
/// Local circumstances of an occultation: [0] fraction of the diameter covered, [1] Moon/object
/// diameter ratio, [2] fraction of the disc covered, [3] umbra diameter (km), [4] azimuth, [5] true altitude,
/// [6] apparent altitude, [7] separation from the Moon (degrees).
pub type EclipseAttributes = [f64; 8];
/// Local circumstances of a solar eclipse: the 8 `EclipseAttributes` slots, then
/// [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
pub type EclipseAttributes2 = [f64; 11];
/// Lunar eclipse circumstances: [0] umbral magnitude, [1] penumbral magnitude, [2]-[3] unused,
/// [4] Moon azimuth, [5] true altitude, [6] apparent altitude, [7] distance from opposition (degrees),
/// [8] umbral magnitude, [9] saros series, [10] member number.
pub type LunEclipseAttributes = [f64; 11];
/// Occultation circumstances at the central line: [0] object diameter covered, [1] Moon/object
/// diameter ratio, [2] fraction of disc covered, [3] umbra diameter (km), [4] object azimuth,
/// [5] true altitude, [6] apparent altitude, [7] angular distance (degrees).
pub type LunEclipseAttributes2 = [f64; 8];

/// Result of `sol_eclipse_when_glob` and `lun_occult_when_glob`. Times in `data` are UT Julian days.
#[derive(Debug, Clone, PartialEq)]
pub struct EclipseWhenGlob {
    pub flag: i32,
    pub error: String,
    pub data: EclipseTimes3,
}
/// Result of `sol_eclipse_how`. `data` holds the local circumstances (magnitude, obscuration, saros).
#[derive(Debug, Clone, PartialEq)]
pub struct SolEclipseHow {
    pub flag: i32,
    pub error: String,
    pub data: EclipseAttributes2,
}
/// Result of `sol_eclipse_when_loc`. `data`: contact times (UT). `attributes`: circumstances at maximum.
#[derive(Debug, Clone, PartialEq)]
pub struct SolEclipseWhenLoc {
    pub flag: i32,
    pub error: String,
    pub data: EclipseTimes4,
    pub attributes: EclipseAttributes2,
}
/// Result of `sol_eclipse_where`. `data[0]`, `data[1]`: longitude and latitude of the central line.
#[derive(Debug, Clone, PartialEq)]
pub struct SolEclipseWhere {
    pub flag: i32,
    pub error: String,
    pub data: EclipseCoords,
    pub attributes: EclipseAttributes2,
}
/// Result of `lun_occult_when_loc`. `data`: contact times (UT). `attributes`: circumstances at maximum.
#[derive(Debug, Clone, PartialEq)]
pub struct LunOccultWhenLoc {
    pub flag: i32,
    pub error: String,
    pub data: EclipseTimes4,
    pub attributes: EclipseAttributes,
}
/// Result of `lun_occult_where`. `data[0]`, `data[1]`: longitude and latitude of the central line.
#[derive(Debug, Clone, PartialEq)]
pub struct LunOccultWhere {
    pub flag: i32,
    pub error: String,
    pub data: EclipseCoords,
    pub attributes: LunEclipseAttributes2,
}
/// Result of `lun_eclipse_when`. Times in `data` are UT Julian days; 0 for phases that do not occur.
#[derive(Debug, Clone, PartialEq)]
pub struct LunEclipseWhen {
    pub flag: i32,
    pub error: String,
    pub data: EclipseTimes,
}
/// Result of `lun_eclipse_how`. `data` holds magnitudes and the Moon's position.
#[derive(Debug, Clone, PartialEq)]
pub struct LunEclipseHow {
    pub flag: i32,
    pub error: String,
    pub data: LunEclipseAttributes,
}
/// Result of `lun_eclipse_when_loc`. `data`: phase times plus moonrise and moonset (UT).
#[derive(Debug, Clone, PartialEq)]
pub struct LunEclipseWhenLoc {
    pub flag: i32,
    pub error: String,
    pub data: EclipseTimes2,
    pub attributes: LunEclipseAttributes,
}

// The helpers below build plain lists; each public function copies its
// result into the fixed-size array above. The list lengths match those types.
struct RawWhenGlob {
    flag: i32,
    error: String,
    data: Vec<f64>,
}
struct RawHow {
    flag: i32,
    error: String,
    data: Vec<f64>,
}
struct RawWhenLoc {
    flag: i32,
    error: String,
    data: Vec<f64>,
    attributes: Vec<f64>,
}

/// The first N values of a list as an array (0 where the list is shorter).
fn arr<const N: usize>(v: &[f64]) -> [f64; N] {
    let mut out = [0.0; N];
    for (o, x) in out.iter_mut().zip(v) {
        *o = *x;
    }
    out
}

const ERR: i32 = -1;

/// `t.toFixed(6)`.
fn fmt_jd(t: f64) -> String {
    if t.is_nan() {
        "NaN".to_string()
    } else if t.is_infinite() {
        (if t > 0.0 { "Infinity" } else { "-Infinity" }).to_string()
    } else {
        format!("{t:.6}")
    }
}

// --- type filters ------------------------------------------------------------------

/// sweph's ifltype filter for solar eclipses and occultations, worked out by
/// probing: 0 means any. A lone type bit (TOTAL, ANNULAR, PARTIAL or HYBRID)
/// accepts both central and non-central eclipses of that type. Otherwise an
/// eclipse must share a type bit and a centrality bit with the filter, so a
/// filter with several type bits and no centrality bit matches nothing.
///
/// Gives the mask an eclipse type is tested against with `accepts`, or the error message.
fn solar_filter(ifltype: i32) -> std::result::Result<i32, &'static str> {
    let mut f = if ifltype == 0 { 63 } else { ifltype & 63 };
    if f == (ecl::PARTIAL | ecl::CENTRAL) {
        return Err("central partial eclipses do not exist");
    }
    if f == (ecl::ANNULAR_TOTAL | ecl::NONCENTRAL) {
        return Err("non-central hybrid (annular-total) eclipses do not exist");
    }
    if f == ecl::TOTAL || f == ecl::ANNULAR || f == ecl::PARTIAL || f == ecl::ANNULAR_TOTAL {
        f |= 3;
    }
    Ok(f)
}

/// Whether eclipse type `t` passes the filter mask `f` of `solar_filter`.
fn accepts(f: i32, t: i32) -> bool {
    (t & f & !3) != 0 && (t & f & 3) != 0
}

/// Whether any eclipse type can pass the filter at all.
fn filter_can_match(f: i32) -> bool {
    let kinds = [5, 6, 9, 10, 18, 33];
    kinds.iter().any(|&t| accepts(f, t))
}

const NOT_FOUND: &str = "open-ephemeris: no eclipse of the requested type exists";

// --- targets -----------------------------------------------------------------------

/// The target of an occultation, or the error message.
fn occult_target(ipl: i32, starname: Option<&str>) -> Result<std::result::Result<Target, String>> {
    if let Some(name) = starname {
        if !name.is_empty() {
            return Ok(star_target(name));
        }
    }
    if ipl == 1 {
        return Ok(Err("occultation of the Moon by itself is not possible".to_string()));
    }
    // sweph never returns for the Earth; refuse it.
    if ipl == 14 {
        return Ok(Err("occultation of the Earth by the Moon is not possible".to_string()));
    }
    if (40..10000).contains(&ipl) && planet_radius(ipl).is_none() {
        return Ok(Err(format!("error no elements for fictitious body no {:>7}", ipl - 40)));
    }
    // Anything swe_calc can compute (planets, nodes, apogees) can be occulted.
    let probe = calc_safe(2451545.0, ipl, f::SWIEPH)?;
    if probe.flag < 0 {
        return Ok(Err(probe.error));
    }
    Ok(Ok(Target { ipl, star: None, radius: planet_radius(ipl).unwrap_or(0.0), star_dir: None }))
}

// --- global search -------------------------------------------------------------------

/// Lunations to try before giving up (about 600 years).
const MAX_LUNATIONS: i32 = 7500;
const START_GAP: f64 = 1e-4;

fn search_global(
    start_ut: f64, tgt: &Target, backwards: bool, accept: &dyn Fn(&GlobalEclipse) -> bool, full: bool,
) -> Result<Option<GlobalEclipse>> {
    let dir = if backwards { -1.0 } else { 1.0 };
    let mut tt = ut_to_tt(start_ut) - dir * 2.0;
    for _ in 0..MAX_LUNATIONS {
        let tc = next_conjunction(tt, tgt, dir)?;
        if !tc.is_finite() {
            return Ok(None);
        }
        tt = tc + dir * 0.5;
        let Some(g) = global_eclipse(tc, tgt, full)? else { continue };
        // sweph skips an eclipse whose maximum is within 0.0001 day of the start.
        let after = if backwards { g.times[0] < start_ut - START_GAP } else { g.times[0] > start_ut + START_GAP };
        if after && accept(&g) {
            return Ok(Some(g));
        }
    }
    Ok(None)
}

// --- solar eclipses ------------------------------------------------------------------

/// Next solar eclipse anywhere on Earth, after (or before) a given time.
///
/// - `tjd_start`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
/// - `ifltype`: eclipse types to accept, or 0 for any: `SE_ECL_TOTAL`, `SE_ECL_ANNULAR`, `SE_ECL_PARTIAL`,
///   `SE_ECL_ANNULAR_TOTAL` (hybrid), optionally combined with `SE_ECL_CENTRAL` / `SE_ECL_NONCENTRAL`.
/// - `backwards`: true to search backward in time.
///
/// Returns `{ flag, error, data }`. `flag` is the eclipse type (`SE_ECL_TOTAL`, `SE_ECL_ANNULAR`, `SE_ECL_PARTIAL`,
/// `SE_ECL_ANNULAR_TOTAL`, plus `SE_ECL_CENTRAL` or `SE_ECL_NONCENTRAL`), or -1 on error (read `error`).
/// `data` (UT Julian days, 0 if not applicable): [0] maximum, [1] local noon of the eclipse, [2] start, [3] end,
/// [4] totality start, [5] totality end, [6] central line start, [7] central line end,
/// [8] annular becomes total, [9] total becomes annular.
pub fn sol_eclipse_when_glob(tjd_start: f64, ifl: i32, ifltype: i32, backwards: bool) -> Result<EclipseWhenGlob> {
    let _ = ifl;
    let r = when_glob(tjd_start, &SUN_TARGET, ifltype, backwards)?;
    Ok(EclipseWhenGlob { flag: r.flag, error: r.error, data: arr(&r.data) })
}

fn when_glob(tjd_start: f64, tgt: &Target, ifltype: i32, backwards: bool) -> Result<RawWhenGlob> {
    let fail = |error: &str| RawWhenGlob { flag: ERR, error: error.to_string(), data: vec![0.0; 10] };
    let filter = match solar_filter(ifltype) {
        Ok(filter) => filter,
        Err(error) => return Ok(fail(error)),
    };
    if !filter_can_match(filter) {
        return Ok(fail(NOT_FOUND));
    }
    let Some(g) = search_global(tjd_start, tgt, backwards, &|e| accepts(filter, e.kind), true)? else {
        return Ok(fail(NOT_FOUND));
    };
    Ok(RawWhenGlob { flag: g.kind, error: String::new(), data: g.times })
}

struct Where {
    kind: i32,
    lon: f64,
    lat: f64,
}

/// Central line point (or the point nearest the axis) and its attributes.
fn where_core(tjd_ut: f64, tgt: &Target) -> Result<Where> {
    let tt = ut_to_tt(tjd_ut);
    let sh = shadow(tt, tgt)?;
    let q = match axis_hit(&sh) {
        Some(hit) => hit.q,
        None => scale(sh.p, EARTH_A / sh.rho),
    };
    let [lon, lat] = surface_lon_lat(tt, q);
    Ok(Where { kind: instant_type(tt, tgt)?, lon, lat })
}

/// Where on Earth a solar eclipse is central (or greatest) at a given time.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
///
/// Returns `{ flag, error, data, attributes }`. `flag` is the eclipse type, or 0 if no eclipse at that time.
/// `data`: [0] longitude, [1] latitude of the central line (or nearest point), degrees. Slots 2-9 are 0.
/// `attributes`: [0] fraction of the Sun's diameter covered, [1] Moon/Sun diameter ratio,
/// [2] fraction of the Sun's disc covered (obscuration), [3] umbra diameter (km), [4] Sun azimuth,
/// [5] Sun true altitude, [6] Sun apparent altitude, [7] Moon-Sun separation (degrees),
/// [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
pub fn sol_eclipse_where(tjd_ut: f64, ifl: i32) -> Result<SolEclipseWhere> {
    let _ = ifl;
    let w = where_core(tjd_ut, &SUN_TARGET)?;
    let mut data = [0.0; 10];
    data[0] = w.lon;
    data[1] = w.lat;
    let attributes = arr(&solar_attributes(tjd_ut, &[w.lon, w.lat, 0.0], &SUN_TARGET, true)?);
    Ok(if w.kind != 0 {
        SolEclipseWhere { flag: w.kind, error: String::new(), data, attributes }
    } else {
        SolEclipseWhere { flag: 0, error: format!("no solar eclipse at tjd = {}", fmt_jd(tjd_ut)), data, attributes }
    })
}

/// Attributes as sweph returns them: 11 for the Sun (with saros), 8 for occultations.
///
/// `is_sun` stands for the TypeScript test `tgt === SUN_TARGET`: true for the
/// solar eclipse functions only. An occultation of body 0 is not "the Sun" here.
fn solar_attributes(tjd_ut: f64, geo: &[f64], tgt: &Target, is_sun: bool) -> Result<Vec<f64>> {
    let mut a = local_attributes(ut_to_tt(tjd_ut), geo, tgt)?.attr.to_vec();
    if !is_sun {
        a.truncate(8);
        return Ok(a);
    }
    a.extend(solar_saros(tjd_ut).map(|x| x as f64));
    Ok(a)
}

/// Circumstances of a solar eclipse at a given time and place.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
/// - `geopos`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
///
/// Returns `{ flag, error, data }`. `flag` is 0 if no eclipse is visible there, otherwise the type plus `SE_ECL_VISIBLE`.
/// `data`: [0] fraction of the Sun's diameter covered, [1] Moon/Sun diameter ratio,
/// [2] fraction of the Sun's disc covered (obscuration), [3] umbra diameter (km), [4] Sun azimuth,
/// [5] Sun true altitude, [6] Sun apparent altitude, [7] Moon-Sun separation (degrees),
/// [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
pub fn sol_eclipse_how(tjd_ut: f64, ifl: i32, geopos: Geopos) -> Result<SolEclipseHow> {
    let _ = ifl;
    let r = how_core(tjd_ut, &geopos, &SUN_TARGET, true)?;
    Ok(SolEclipseHow { flag: r.flag, error: r.error, data: arr(&r.data) })
}

fn how_core(tjd_ut: f64, geopos: &[f64], tgt: &Target, is_sun: bool) -> Result<RawHow> {
    let tt = ut_to_tt(tjd_ut);
    let la = local_attributes(tt, geopos, tgt)?;
    if la.kind == 0 || !la.visible {
        let mut data = vec![0.0, 0.0, 0.0, 0.0, la.attr[4], la.attr[5], la.attr[6], la.attr[7], 0.0];
        if is_sun {
            data.extend([0.0, 0.0]);
        }
        return Ok(RawHow { flag: 0, error: String::new(), data });
    }
    let mut data = la.attr.to_vec();
    if is_sun {
        data.extend(solar_saros(tjd_ut).map(|x| x as f64));
    }
    Ok(RawHow { flag: ecl::VISIBLE | la.kind | (instant_type(tt, tgt)? & 3), error: String::new(), data })
}

/// Local search shared by sol_eclipse_when_loc and lun_occult_when_loc.
fn when_loc(tjd_start: f64, geopos: &[f64], tgt: &Target, is_sun: bool, backwards: bool) -> Result<Option<RawWhenLoc>> {
    let dir = if backwards { -1.0 } else { 1.0 };
    // The local maximum can come hours after the global one, so start early
    // and test the local time below.
    let mut start_ut = tjd_start - dir * 0.5;
    for _ in 0..MAX_LUNATIONS {
        let Some(g) = search_global(start_ut, tgt, backwards, &|_| true, false)? else {
            return Ok(None);
        };
        start_ut = g.times[0] + dir * 1e-3;
        let Some(loc) = local_eclipse(g.tt_max, geopos, tgt)? else { continue };
        let Some(r) = local_result(&loc, geopos, tgt, is_sun)? else { continue };
        let t0 = r.data[0];
        if if backwards { t0 >= tjd_start - START_GAP } else { t0 <= tjd_start + START_GAP } {
            continue;
        }
        return Ok(Some(r));
    }
    Ok(None)
}

fn local_result(loc: &LocalEclipse, geo: &[f64], tgt: &Target, is_sun: bool) -> Result<Option<RawWhenLoc>> {
    let vis = |t: f64| -> Result<bool> { Ok(t.is_finite() && local_attributes(t, geo, tgt)?.visible) };
    let contacts = [loc.c1, loc.c2, loc.c3, loc.c4];
    let (begin, end) = (loc.c1, loc.c4);
    // For occultations sweph reports the rising and setting of the occulted body.
    let rise = if is_sun { sun_rise_set_between(begin, end, geo, true)? } else { target_rise_set_between(begin, end, geo, tgt, true)? };
    let set = if is_sun { sun_rise_set_between(begin, end, geo, false)? } else { target_rise_set_between(begin, end, geo, tgt, false)? };
    let mut flag = loc.kind;
    if vis(loc.t_max)? {
        flag |= ecl::MAX_VISIBLE;
    }
    let bits = [ecl::C1, ecl::C2, ecl::C3, ecl::C4];
    for (i, &c) in contacts.iter().enumerate() {
        if vis(c)? {
            flag |= bits[i];
        }
    }
    let any_visible = (flag & (ecl::MAX_VISIBLE | ecl::C1 | ecl::C2 | ecl::C3 | ecl::C4)) != 0
        || rise.is_finite() || set.is_finite();
    if !any_visible {
        return Ok(None);
    }
    flag |= ecl::VISIBLE;
    if !is_sun {
        // Occultation in daylight: the Sun is up at first or last contact.
        if sun_up(loc.c1, geo)? {
            flag |= ecl::PENUMBBEG;
        }
        if sun_up(loc.c4, geo)? {
            flag |= ecl::PENUMBEND;
        }
    }
    // When the maximum is below the horizon sweph reports sunrise or sunset
    // instead. It does not do this for occultations.
    let mut t_max = loc.t_max;
    if is_sun && (flag & ecl::MAX_VISIBLE) == 0 {
        if rise.is_finite() && rise > t_max {
            t_max = rise;
        } else if set.is_finite() && set < t_max {
            t_max = set;
        }
    }
    // sweph flags the eclipse non-central when the shadow axis misses the Earth at that moment.
    if instant_type(t_max, tgt)? & ecl::NONCENTRAL != 0 {
        flag |= ecl::NONCENTRAL;
    }
    let ut = |t: f64| if t.is_finite() { tt_to_ut(t) } else { 0.0 };
    let data = vec![ut(t_max), ut(loc.c1), ut(loc.c2), ut(loc.c3), ut(loc.c4), ut(rise), ut(set)];
    let attributes = solar_attributes(tt_to_ut(t_max), geo, tgt, is_sun)?;
    Ok(Some(RawWhenLoc { flag, error: String::new(), data, attributes }))
}

/// Next solar eclipse visible from a given place.
///
/// - `tjd_start`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
/// - `geopos`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
/// - `backwards`: true to search backward in time.
///
/// Returns `{ flag, error, data, attributes }`. `flag` holds the eclipse type plus `SE_ECL_VISIBLE`,
/// `SE_ECL_MAX_VISIBLE` and `SE_ECL_1ST_VISIBLE` ... `SE_ECL_4TH_VISIBLE` for the parts that can be seen; -1 on error.
/// `data` (UT Julian days, 0 if none): [0] maximum, [1] first contact, [2] second contact, [3] third contact,
/// [4] fourth contact, [5] sunrise during the eclipse, [6] sunset during the eclipse.
/// If the maximum is below the horizon, [0] is the sunrise or sunset instead.
/// `attributes`: [0] fraction of the Sun's diameter covered, [1] Moon/Sun diameter ratio,
/// [2] fraction of the Sun's disc covered (obscuration), [3] umbra diameter (km), [4] Sun azimuth,
/// [5] Sun true altitude, [6] Sun apparent altitude, [7] Moon-Sun separation (degrees),
/// [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
///
/// The observer place is left set to `geopos`, as after `set_topo`.
pub fn sol_eclipse_when_loc(tjd_start: f64, ifl: i32, geopos: Geopos, backwards: bool) -> Result<SolEclipseWhenLoc> {
    let _ = ifl;
    Ok(match when_loc(tjd_start, &geopos, &SUN_TARGET, true, backwards)? {
        Some(r) => SolEclipseWhenLoc { flag: r.flag, error: r.error, data: arr(&r.data), attributes: arr(&r.attributes) },
        None => SolEclipseWhenLoc { flag: ERR, error: NOT_FOUND.to_string(), data: [0.0; 7], attributes: [0.0; 11] },
    })
}

// --- occultations ------------------------------------------------------------------

/// Next occultation of a planet or star by the Moon, anywhere on Earth.
///
/// - `tjd_start`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ipl`: occulted body number, e.g. `SE_VENUS`. Ignored when `starname` is set.
/// - `starname`: fixed-star name (e.g. "Regulus"), or None (or an empty name) to use `ipl`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
/// - `ifltype`: eclipse types to accept, or 0 for any: `SE_ECL_TOTAL`, `SE_ECL_ANNULAR`, `SE_ECL_PARTIAL`,
///   `SE_ECL_ANNULAR_TOTAL` (hybrid), optionally combined with `SE_ECL_CENTRAL` / `SE_ECL_NONCENTRAL`.
/// - `backwards`: true to search backward in time.
///
/// Returns `{ flag, error, data }`, with the same slots as `sol_eclipse_when_glob`.
pub fn lun_occult_when_glob(
    tjd_start: f64, ipl: i32, starname: Option<&str>, ifl: i32, ifltype: i32, backwards: bool,
) -> Result<EclipseWhenGlob> {
    let _ = ifl;
    let r = match occult_target(ipl, starname)? {
        Err(error) => RawWhenGlob { flag: ERR, error, data: vec![0.0; 10] },
        Ok(tgt) => when_glob(tjd_start, &tgt, ifltype, backwards)?,
    };
    Ok(EclipseWhenGlob { flag: r.flag, error: r.error, data: arr(&r.data) })
}

/// Next occultation of a planet or star by the Moon, visible from a given place.
///
/// - `tjd_start`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ipl`: occulted body number, e.g. `SE_VENUS`. Ignored when `starname` is set.
/// - `starname`: fixed-star name (e.g. "Regulus"), or None (or an empty name) to use `ipl`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
/// - `geopos`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
/// - `backwards`: true to search backward in time.
///
/// Returns `{ flag, error, data, attributes }`. `flag` holds the eclipse type plus `SE_ECL_VISIBLE`,
/// `SE_ECL_MAX_VISIBLE` and `SE_ECL_1ST_VISIBLE` ... `SE_ECL_4TH_VISIBLE` for the parts that can be seen; -1 on error.
/// `SE_ECL_OCC_BEG_DAYLIGHT` / `SE_ECL_OCC_END_DAYLIGHT` mean the Sun is up at the start / end.
/// `data` (UT): [0] maximum, [1]-[4] contacts 1-4, [5] rising and [6] setting of the object during the event.
/// `attributes`: [0] fraction of the object's diameter covered, [1] Moon/object diameter ratio,
/// [2] fraction of the disc covered, [3] umbra diameter (km), [4] object azimuth, [5] true altitude,
/// [6] apparent altitude, [7] separation from the Moon (degrees).
///
/// The observer place is left set to `geopos`, as after `set_topo`.
pub fn lun_occult_when_loc(
    tjd_start: f64, ipl: i32, starname: Option<&str>, ifl: i32, geopos: Geopos, backwards: bool,
) -> Result<LunOccultWhenLoc> {
    let _ = ifl;
    let fail = |error: String| LunOccultWhenLoc { flag: ERR, error, data: [0.0; 7], attributes: [0.0; 8] };
    Ok(match occult_target(ipl, starname)? {
        Err(error) => fail(error),
        Ok(tgt) => match when_loc(tjd_start, &geopos, &tgt, false, backwards)? {
            Some(r) => LunOccultWhenLoc { flag: r.flag, error: r.error, data: arr(&r.data), attributes: arr(&r.attributes) },
            None => fail(NOT_FOUND.to_string()),
        },
    })
}

/// Where on Earth an occultation by the Moon is central at a given time.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ipl`: occulted body number, e.g. `SE_VENUS`. Ignored when `starname` is set.
/// - `starname`: fixed-star name (e.g. "Regulus"), or None (or an empty name) to use `ipl`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
///
/// Returns `{ flag, error, data, attributes }`. `flag` is the type, 0 if none at that time, -1 on error.
/// `data`: [0] longitude, [1] latitude of the central line, degrees. Slots 2-9 are 0.
/// `attributes`: [0] fraction of the object's diameter covered, [1] Moon/object diameter ratio,
/// [2] fraction of the disc covered, [3] umbra diameter (km), [4] object azimuth, [5] true altitude,
/// [6] apparent altitude, [7] separation from the Moon (degrees).
pub fn lun_occult_where(tjd_ut: f64, ipl: i32, starname: Option<&str>, ifl: i32) -> Result<LunOccultWhere> {
    let _ = ifl;
    let tgt = match occult_target(ipl, starname)? {
        Err(error) => return Ok(LunOccultWhere { flag: ERR, error, data: [0.0; 10], attributes: [0.0; 8] }),
        Ok(tgt) => tgt,
    };
    let w = where_core(tjd_ut, &tgt)?;
    let mut data = [0.0; 10];
    data[0] = w.lon;
    data[1] = w.lat;
    let attributes = arr(&solar_attributes(tjd_ut, &[w.lon, w.lat, 0.0], &tgt, false)?);
    // sweph reuses the solar message here.
    Ok(if w.kind != 0 {
        LunOccultWhere { flag: w.kind, error: String::new(), data, attributes }
    } else {
        LunOccultWhere { flag: 0, error: format!("no solar eclipse at tjd = {}", fmt_jd(tjd_ut)), data, attributes }
    })
}

// --- lunar eclipses ------------------------------------------------------------------

/// Next lunar eclipse after (or before) a given time.
///
/// - `tjd_start`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
/// - `ifltype`: eclipse types to accept, or 0 for any: `SE_ECL_TOTAL`, `SE_ECL_PARTIAL`, `SE_ECL_PENUMBRAL`
///   (or their sum).
/// - `backwards`: true to search backward in time.
///
/// Returns `{ flag, error, data }`. `flag` is `SE_ECL_TOTAL`, `SE_ECL_PARTIAL` or `SE_ECL_PENUMBRAL`, or -1 on error.
/// `data` (UT Julian days, 0 if the phase does not occur): [0] maximum, [1] unused, [2] partial start,
/// [3] partial end, [4] totality start, [5] totality end, [6] penumbral start, [7] penumbral end.
pub fn lun_eclipse_when(tjd_start: f64, ifl: i32, ifltype: i32, backwards: bool) -> Result<LunEclipseWhen> {
    let _ = ifl;
    let r = lunar_search(tjd_start, ifltype, backwards)?;
    Ok(LunEclipseWhen { flag: r.flag, error: r.error, data: r.data })
}

/// Circumstances of a lunar eclipse at a given time, as seen from a place.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
/// - `geopos`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
///
/// Returns `{ flag, error, data }`. `flag` is the eclipse type, or 0 if there is no eclipse at that time.
/// `data`: [0] umbral magnitude, [1] penumbral magnitude, [2] and [3] unused, [4] Moon azimuth,
/// [5] Moon true altitude, [6] Moon apparent altitude, [7] Moon's distance from opposition (degrees),
/// [8] umbral magnitude, [9] saros series, [10] member number in that series.
pub fn lun_eclipse_how(tjd_ut: f64, ifl: i32, geopos: Geopos) -> Result<LunEclipseHow> {
    let _ = ifl;
    let r = lunar_how(tjd_ut, &geopos)?;
    Ok(LunEclipseHow { flag: r.flag, error: r.error, data: r.data })
}

/// Next lunar eclipse visible from a given place.
///
/// - `tjd_start`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ifl`: ephemeris flag, e.g. `SEFLG_SWIEPH`. Other bits have no effect.
/// - `geopos`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
/// - `backwards`: true to search backward in time.
///
/// Returns `{ flag, error, data, attributes }`. `flag` is the type plus visibility bits, or -1 on error.
/// `data` (UT Julian days, 0 if none): the 8 slots of `lun_eclipse_when`, then [8] moonrise, [9] moonset.
/// `attributes`: [0] umbral magnitude, [1] penumbral magnitude, [2] and [3] unused, [4] Moon azimuth,
/// [5] Moon true altitude, [6] Moon apparent altitude, [7] Moon's distance from opposition (degrees),
/// [8] umbral magnitude, [9] saros series, [10] member number in that series.
///
/// The observer place is left set to `geopos`, as after `set_topo`.
pub fn lun_eclipse_when_loc(tjd_start: f64, ifl: i32, geopos: Geopos, backwards: bool) -> Result<LunEclipseWhenLoc> {
    let _ = ifl;
    let r = lunar_local(tjd_start, &geopos, backwards)?;
    Ok(LunEclipseWhenLoc { flag: r.flag, error: r.error, data: r.data, attributes: r.attributes })
}
