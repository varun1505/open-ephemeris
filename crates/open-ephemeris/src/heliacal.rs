//! Heliacal events (swe_heliacal_ut, swe_heliacal_pheno_ut) and the limiting
//! visual magnitude (swe_vis_limit_mag).
//!
//! The photometric model is in heliacal_vis.rs (Schaefer 1993). This file
//! places the object, Sun and Moon in the observer's sky and searches for the
//! first or last day on which the object can be seen in twilight.
//!
//! Search, in short: find the conjunction with the Sun that the event belongs
//! to, then step day by day away from it (first visibility) or towards it
//! (last visibility). On each day, scan the morning or evening twilight and
//! test whether the object is brighter than the limiting magnitude.
//!
//! Known gaps compared with sweph (documented, not hidden):
//! - The arcus-visionis methods (SE_HELFLAG_AV and its kinds) are not
//!   implemented; those flags fall back to the default (VR) method and return
//!   only the start time, as sweph does.
//! - Acronychal events (types 5 and 6) are reported as "not provided", which
//!   is also what sweph does for planets and stars without the AV method.
//! - Optical aids (SE_HELFLAG_OPTICAL_PARAMS) follow Schaefer's correction
//!   factors but were not tuned against sweph.
//! - Meteorological range (datm[3] >= 1) replaces the aerosol term by
//!   Koschmieder's 3.912 / range, as in Reijs' public program (see
//!   heliacal_vis.rs); negative datm[3] is treated as unknown and the
//!   coefficient is computed from the other parameters.

use std::cell::Cell;
use std::f64::consts::PI;

use crate::api_horizon::{azalt, fixstar2_mag, fixstar2_ut, rise_trans};
use crate::calc::{calc_safe, f};
use crate::error::{Error, ErrorKind};
use crate::heliacal_vis::{airmass, extinction, limiting_magnitude, sky_brightness, Atmosphere, Observer, SkyInput};
use crate::math::clamp;
use crate::pheno::pheno_tt;
use crate::state::{self, Topo};
use crate::time::{revjul, ut_to_tt};
use crate::Result;

const DEG: f64 = PI / 180.0;
const RAD: f64 = 180.0 / PI;

/// Event types and the SE_HELFLAG_* option bits.
pub mod hel {
    pub const MORNING_FIRST: i32 = 1;
    pub const EVENING_LAST: i32 = 2;
    pub const EVENING_FIRST: i32 = 3;
    pub const MORNING_LAST: i32 = 4;
    pub const ACRONYCHAL_RISING: i32 = 5;
    pub const ACRONYCHAL_SETTING: i32 = 6;
    pub const LONG_SEARCH: i32 = 128;
    pub const HIGH_PRECISION: i32 = 256;
    pub const OPTICAL_PARAMS: i32 = 512;
    pub const NO_DETAILS: i32 = 1024;
    pub const SEARCH_1_PERIOD: i32 = 2048;
    pub const VISLIM_DARK: i32 = 4096;
    pub const VISLIM_NOMOON: i32 = 8192;
    pub const VISLIM_PHOTOPIC: i32 = 16384;
    pub const VISLIM_SCOTOPIC: i32 = 32768;
    pub const AV: i32 = 65536;
}

/// `[longitude, latitude, elevation]`.
type Geo = [f64; 3];

// --- objects -----------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TargetKind {
    Sun,
    Moon,
    Inner,
    Outer,
    Star,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Target {
    /// Body number, or -1 for a fixed star.
    pub ipl: i32,
    pub star: String,
    /// Name used in sweph's messages.
    pub label: String,
    pub kind: TargetKind,
}

/// Body number, label and kind for a planet name in lower case.
fn planet_by_name(key: &str) -> Option<(i32, &'static str, TargetKind)> {
    Some(match key {
        "sun" => (0, "Sun", TargetKind::Sun),
        "moon" => (1, "moon", TargetKind::Moon),
        "mercury" => (2, "Mercury", TargetKind::Inner),
        "venus" => (3, "Venus", TargetKind::Inner),
        "mars" => (4, "Mars", TargetKind::Outer),
        "jupiter" => (5, "Jupiter", TargetKind::Outer),
        "saturn" => (6, "Saturn", TargetKind::Outer),
        "uranus" => (7, "Uranus", TargetKind::Outer),
        "neptune" => (8, "Neptune", TargetKind::Outer),
        _ => return None,
    })
}

/// White space as JavaScript's `String.prototype.trim` defines it.
fn is_js_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}'
            | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}'
    )
}

fn resolve_target(name: &str, tjd: f64) -> Result<Target> {
    let key = name.trim_matches(is_js_space).to_lowercase();
    if let Some((ipl, label, kind)) = planet_by_name(&key) {
        return Ok(Target { ipl, star: String::new(), label: label.to_string(), kind });
    }
    let r = fixstar2_ut(name, tjd, f::SWIEPH)?;
    if r.flag < 0 {
        return Err(Error::heliacal(format!("star {name} not found")));
    }
    Ok(Target { ipl: -1, star: name.to_string(), label: name.to_string(), kind: TargetKind::Star })
}

// --- observing conditions -----------------------------------------------------------

/// Defaults for missing atmosphere values, as the Swiss Ephemeris documents them.
fn atmosphere(datm: [f64; 4], height: f64) -> Atmosphere {
    let [mut press, temp, mut rh, vr] = datm;
    if press <= 0.0 {
        press = 1013.25 * (1.0 - 0.0065 * height / 288.0).powf(5.255);
    }
    if rh <= 0.0 {
        rh = 40.0;
    }
    Atmosphere { press, temp, rh, vr }
}

fn observer(dobs: [f64; 6], helflag: i32) -> Observer {
    let optical = (helflag & hel::OPTICAL_PARAMS) != 0;
    // A JavaScript number is "truthy" when it is not zero and not NaN.
    let truthy = |x: f64| x != 0.0 && !x.is_nan();
    Observer {
        age: if dobs[0] > 0.0 { dobs[0] } else { 36.0 },
        snellen: if dobs[1] > 0.0 { dobs[1] } else { 1.0 },
        binocular: if optical { dobs[2] != 0.0 } else { true },
        mag: if optical && truthy(dobs[3]) { dobs[3] } else { 1.0 },
        aperture: if optical && truthy(dobs[4]) { dobs[4] } else { 0.0 },
        trans: if optical && truthy(dobs[5]) { dobs[5] } else { 1.0 },
    }
}

/// Extinction coefficient (per air mass) for the date and conditions.
fn ktot(ut: f64, geo: Geo, atm: Atmosphere, alt_sun: f64) -> f64 {
    if atm.vr > 0.0 && atm.vr < 1.0 {
        return atm.vr;
    }
    let d = revjul(ut, 1);
    extinction(geo[2], geo[1], d.month, d.day.floor(), atm, alt_sun).total
}

/// Decimal year of ut, for the solar-cycle term of the night sky.
fn decimal_year(ut: f64) -> f64 {
    2000.0 + (ut - 2451545.0) / 365.25
}

// --- positions ------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sky {
    pub alt_o: f64,
    pub azi_o: f64,
    pub app_alt_o: f64,
    pub geo_alt_o: f64,
    pub alt_s: f64,
    pub azi_s: f64,
    pub alt_m: f64,
    pub azi_m: f64,
    /// Ecliptic longitudes (for ARCL).
    pub lon_o: f64,
    pub lon_s: f64,
}

/// Apparent topocentric RA/Dec of the object, Sun or Moon.
fn radec(ut: f64, ipl: i32, star: &str, topo: bool) -> Result<[f64; 3]> {
    let fl = f::SWIEPH | f::EQUATORIAL | (if topo { f::TOPOCTR } else { 0 });
    if ipl < 0 {
        let r = fixstar2_ut(star, ut, fl)?;
        return Ok([r.data[0], r.data[1], r.data[2]]);
    }
    let r = calc_safe(ut_to_tt(ut), ipl, fl)?;
    Ok([r.data[0], r.data[1], r.data[2]])
}

fn ecl_lon(ut: f64, ipl: i32, star: &str) -> Result<f64> {
    if ipl < 0 {
        return Ok(fixstar2_ut(star, ut, f::SWIEPH)?.data[0]);
    }
    Ok(calc_safe(ut_to_tt(ut), ipl, f::SWIEPH)?.data[0])
}

/// Horizontal coordinates: [azimuth from north, true altitude, apparent altitude].
fn horizon(ut: f64, geo: Geo, atm: Atmosphere, x: [f64; 3]) -> [f64; 3] {
    let [az, alt, app] = azalt(ut, 1, geo, atm.press, atm.temp, x);
    [(az + 180.0) % 360.0, alt, app]
}

/// Run `f` with the observer place set to `geo`, then put the old place back.
fn with_topo<T>(geo: Geo, f: impl FnOnce() -> Result<T>) -> Result<T> {
    let saved = state::topo();
    state::update(|s| s.topo = Some(Topo { lon: geo[0], lat: geo[1], alt: geo[2] }));
    let r = f();
    state::update(|s| s.topo = saved);
    r
}

/// Where the object, the Sun and the Moon stand. `with_lon` also fills the
/// geocentric altitude and the ecliptic longitudes.
pub fn sky(ut: f64, geo: Geo, atm: Atmosphere, t: &Target, with_lon: bool) -> Result<Sky> {
    with_topo(geo, || {
        let o = horizon(ut, geo, atm, radec(ut, t.ipl, &t.star, true)?);
        let og = if with_lon { horizon(ut, geo, atm, radec(ut, t.ipl, &t.star, false)?) } else { o };
        let s = horizon(ut, geo, atm, radec(ut, 0, "", true)?);
        let m = if t.ipl == 1 { o } else { horizon(ut, geo, atm, radec(ut, 1, "", true)?) };
        Ok(Sky {
            azi_o: o[0],
            alt_o: o[1],
            app_alt_o: o[2],
            geo_alt_o: og[1],
            azi_s: s[0],
            alt_s: s[1],
            azi_m: m[0],
            alt_m: m[1],
            lon_o: if with_lon { ecl_lon(ut, t.ipl, &t.star)? } else { 0.0 },
            lon_s: if with_lon { ecl_lon(ut, 0, "")? } else { 0.0 },
        })
    })
}

fn separation(alt1: f64, az1: f64, alt2: f64, az2: f64) -> f64 {
    let c = (alt1 * DEG).sin() * (alt2 * DEG).sin() + (alt1 * DEG).cos() * (alt2 * DEG).cos() * ((az1 - az2) * DEG).cos();
    clamp(c, -1.0, 1.0).acos() * RAD
}

fn magnitude(ut: f64, t: &Target) -> Result<f64> {
    if t.ipl < 0 {
        return Ok(fixstar2_mag(&t.star).data);
    }
    Ok(pheno_tt(ut_to_tt(ut), t.ipl, f::SWIEPH)?.data[4])
}

/// B-V colour used for the scotopic colour correction.
fn colour(t: &Target) -> f64 {
    if t.kind == TargetKind::Star { 0.0 } else { 0.8 }
}

// --- visibility -----------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Visibility {
    pub lim: f64,
    pub mag: f64,
    pub scotopic: bool,
    pub k: f64,
    pub sky: Sky,
}

#[derive(Debug, Clone, Copy, PartialEq)]
struct MagCache {
    day: f64,
    mag: f64,
    moon_phase: f64,
}

/// One search: place, conditions, observer, object and flags.
#[derive(Debug, Clone)]
pub struct Ctx {
    pub geo: Geo,
    pub atm: Atmosphere,
    pub obs: Observer,
    pub t: Target,
    pub helflag: i32,
    /// The object's magnitude and the Moon's phase, kept for a quarter of a day.
    mag_cache: Cell<Option<MagCache>>,
}

impl Ctx {
    pub fn new(geo: Geo, atm: Atmosphere, obs: Observer, t: Target, helflag: i32) -> Self {
        Ctx { geo, atm, obs, t, helflag, mag_cache: Cell::new(None) }
    }
}

fn day_magnitude(ctx: &Ctx, ut: f64) -> Result<MagCache> {
    let day = (ut * 4.0).floor() / 4.0;
    if let Some(c) = ctx.mag_cache.get() {
        if c.day == day {
            return Ok(c);
        }
    }
    let c = MagCache { day, mag: magnitude(ut, &ctx.t)?, moon_phase: pheno_tt(ut_to_tt(ut), 1, f::SWIEPH)?.data[0] };
    ctx.mag_cache.set(Some(c));
    Ok(c)
}

/// Limiting magnitude at the object's place, and the object's own magnitude.
/// `sky_pos`: the positions, if the caller has them already.
pub fn visibility(ctx: &Ctx, ut: f64, sky_pos: Option<Sky>) -> Result<Visibility> {
    let sk = match sky_pos {
        Some(s) => s,
        None => sky(ut, ctx.geo, ctx.atm, &ctx.t, false)?,
    };
    let MagCache { mag, moon_phase, .. } = day_magnitude(ctx, ut)?;
    let dark = (ctx.helflag & hel::VISLIM_DARK) != 0;
    // DARK puts both the Sun and the Moon below the horizon.
    let no_moon = (ctx.helflag & (hel::VISLIM_NOMOON | hel::VISLIM_DARK)) != 0 || ctx.t.ipl == 1;
    // The extinction depends on the Sun's altitude (night-vision blend).
    let k = ktot(ut, ctx.geo, ctx.atm, if dark { -90.0 } else { sk.alt_s });
    let b = sky_brightness(SkyInput {
        alt_o: sk.alt_o,
        alt_s: if dark { -90.0 } else { sk.alt_s },
        alt_m: if no_moon { -90.0 } else { sk.alt_m },
        rho_s: separation(sk.alt_o, sk.azi_o, sk.alt_s, sk.azi_s),
        rho_m: separation(sk.alt_o, sk.azi_o, sk.alt_m, sk.azi_m),
        moon_phase,
        k,
        year: decimal_year(ut),
        dark,
        no_moon,
    });
    let res = limiting_magnitude(b, k, airmass(90.0 - sk.alt_o), ctx.obs, colour(&ctx.t));
    Ok(Visibility { lim: res.mag, mag, scotopic: res.scotopic, k, sky: sk })
}

// --- public: vis_limit_mag ---------------------------------------------------------------

#[derive(Debug, Clone, PartialEq)]
pub struct VisLimitResult {
    pub flag: i32,
    pub error: String,
    pub data: [f64; 8],
}

pub fn vis_limit_mag(
    ut: f64, dgeo: [f64; 3], datm: [f64; 4], dobs: [f64; 6], name: &str, helflag: i32,
) -> Result<VisLimitResult> {
    let zero = [0.0; 8];
    // Any failure to find the object is reported in the result.
    let t = match resolve_target(name, ut) {
        Ok(t) => t,
        Err(e) => return Ok(VisLimitResult { flag: -1, error: e.message, data: zero }),
    };
    let atm = atmosphere(datm, dgeo[2]);
    let ctx = Ctx::new(dgeo, atm, observer(dobs, helflag), t, helflag);
    let sk = sky(ut, dgeo, atm, &ctx.t, false)?;
    if sk.alt_o < 0.0 {
        return Ok(VisLimitResult {
            flag: -2,
            error: "object is below local horizon".to_string(),
            data: [-100.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        });
    }
    let v = visibility(&ctx, ut, Some(sk))?;
    let dark = (helflag & hel::VISLIM_DARK) != 0;
    let no_moon = (helflag & (hel::VISLIM_NOMOON | hel::VISLIM_DARK)) != 0;
    Ok(VisLimitResult {
        flag: if v.scotopic { 1 } else { 0 },
        error: String::new(),
        data: [
            v.lim,
            sk.alt_o,
            sk.azi_o,
            if dark { -90.0 } else { sk.alt_s },
            if dark { 0.0 } else { sk.azi_s },
            if no_moon { -90.0 } else { sk.alt_m },
            if no_moon { 0.0 } else { sk.azi_m },
            v.mag,
        ],
    })
}

// --- day windows ------------------------------------------------------------------------

/// Sun altitude at ut.
fn sun_alt(ctx: &Ctx, ut: f64) -> Result<f64> {
    with_topo(ctx.geo, || Ok(horizon(ut, ctx.geo, ctx.atm, radec(ut, 0, "", true)?)[1]))
}

fn obj_alt(ctx: &Ctx, ut: f64) -> Result<f64> {
    with_topo(ctx.geo, || Ok(horizon(ut, ctx.geo, ctx.atm, radec(ut, ctx.t.ipl, &ctx.t.star, true)?)[1]))
}

/// Root of f between a and b (f(a), f(b) of opposite sign), bisection.
fn root(f: &dyn Fn(f64) -> Result<f64>, a: f64, b: f64, tol: f64) -> Result<f64> {
    let (mut a, mut b) = (a, b);
    let mut fa = f(a)?;
    let mut i = 0;
    while i < 60 && b - a > tol {
        let m = (a + b) / 2.0;
        let fm = f(m)?;
        if (fm > 0.0) == (fa > 0.0) {
            a = m;
            fa = fm;
        } else {
            b = m;
        }
        i += 1;
    }
    Ok((a + b) / 2.0)
}

/// Sunrise (morning) or sunset (evening) nearest to local 6h/18h of the given civil day.
fn sun_event(ctx: &Ctx, day_start: f64, morning: bool) -> Result<Option<f64>> {
    // Upper limb on the refracted horizon: centre at about -0.83 degrees.
    let h0 = -0.8333;
    let local_noon = day_start + 0.5 - ctx.geo[0] / 360.0;
    let a = if morning { local_noon - 0.5 } else { local_noon };
    let b = if morning { local_noon } else { local_noon + 0.5 };
    let f = |x: f64| -> Result<f64> { Ok(sun_alt(ctx, x)? - h0) };
    // Coarse scan for the crossing.
    let n = 24;
    let mut prev = f(a)?;
    let mut xp = a;
    for i in 1..=n {
        let x = a + (b - a) * i as f64 / n as f64;
        let v = f(x)?;
        if (prev < 0.0) != (v < 0.0) && (if morning { v > 0.0 } else { v < 0.0 }) {
            return Ok(Some(root(&f, xp, x, 1e-5)?));
        }
        prev = v;
        xp = x;
    }
    Ok(None)
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DayVisibility {
    pub start: f64,
    pub opt: f64,
    pub end: f64,
}

/// `Math.max(a, b)` and `Math.min(a, b)`: a NaN on either side gives NaN.
fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.max(b) }
}
fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.min(b) }
}

/// Visibility of the object in the morning or evening twilight of one day:
/// the span of time when it is brighter than the limiting magnitude.
pub fn day_window(ctx: &Ctx, day_start: f64, morning: bool) -> Result<Option<DayVisibility>> {
    let Some(sun_t) = sun_event(ctx, day_start, morning)? else { return Ok(None) };
    // Scan the hours before sunrise (after sunset); the window ends at the
    // Sun's rising (starts at its setting).
    let span = 3.0 / 24.0;
    let step = 8.0 / 1440.0;
    let lo = if morning { sun_t - span } else { sun_t };
    let hi = if morning { sun_t } else { sun_t + span };
    let margin = |ut: f64| -> Result<f64> {
        if ut < lo || ut > hi {
            return Ok(-99.0);
        }
        let v = visibility(ctx, ut, None)?;
        if v.sky.alt_o <= 0.0 {
            return Ok(-99.0 + v.sky.alt_o / 100.0);
        }
        Ok(v.lim - v.mag)
    };
    let mut times: Vec<f64> = Vec::new();
    let mut x = lo;
    while x <= hi + 1e-9 {
        times.push(x);
        x += step;
    }
    let mut vals: Vec<f64> = Vec::with_capacity(times.len());
    for &t in &times {
        vals.push(margin(t)?);
    }
    let mut bi = 0;
    for i in 1..vals.len() {
        if vals[i] > vals[bi] {
            bi = i;
        }
    }
    // Far from visible all morning: nothing to refine.
    if vals[bi] < -2.0 {
        return Ok(None);
    }
    let tm = golden_max(&margin, js_max(lo, times[bi] - step), js_min(hi, times[bi] + step))?;
    if margin(tm)? <= 0.0 {
        return Ok(None);
    }
    Ok(Some(refine_window(&margin, tm, step / 4.0)?))
}

fn golden_max(f: &dyn Fn(f64) -> Result<f64>, a: f64, b: f64) -> Result<f64> {
    let (mut a, mut b) = (a, b);
    let g = (5f64.sqrt() - 1.0) / 2.0;
    let mut c = b - g * (b - a);
    let mut d = a + g * (b - a);
    let mut fc = f(c)?;
    let mut fd = f(d)?;
    for _ in 0..30 {
        if fc > fd {
            b = d;
            d = c;
            fd = fc;
            c = b - g * (b - a);
            fc = f(c)?;
        } else {
            a = c;
            c = d;
            fc = fd;
            d = a + g * (b - a);
            fd = f(d)?;
        }
    }
    Ok((a + b) / 2.0)
}

/// From a visible instant, walk out both ways to where visibility ends.
fn refine_window(margin: &dyn Fn(f64) -> Result<f64>, tm: f64, step: f64) -> Result<DayVisibility> {
    let edge = |dir: f64| -> Result<f64> {
        let mut x = tm;
        for _ in 0..200 {
            let y = x + dir * step;
            if margin(y)? <= 0.0 {
                return root(margin, js_min(x, y), js_max(x, y), 1e-6);
            }
            x = y;
        }
        Ok(x)
    };
    Ok(DayVisibility { start: edge(-1.0)?, opt: tm, end: edge(1.0)? })
}

// --- conjunctions ----------------------------------------------------------------------------

/// Signed elongation in longitude, object minus Sun, folded to [-180, 180).
fn elong(ctx: &Ctx, ut: f64) -> Result<f64> {
    let mut d = (ecl_lon(ut, ctx.t.ipl, &ctx.t.star)? - ecl_lon(ut, 0, "")?) % 360.0;
    if d >= 180.0 {
        d -= 360.0;
    }
    if d < -180.0 {
        d += 360.0;
    }
    Ok(d)
}

/// Next conjunction after `from` in which the elongation crosses zero going
/// from east to west (east_to_west) or the other way.
pub fn next_conjunction(ctx: &Ctx, from: f64, east_to_west: bool) -> Result<f64> {
    let step = if ctx.t.ipl == 1 { 0.5 } else { 2.0 };
    let mut a = from;
    let mut ea = elong(ctx, a)?;
    let f = |x: f64| elong(ctx, x);
    for _ in 0..20000 {
        let b = a + step;
        let eb = elong(ctx, b)?;
        if (eb - ea).abs() < 90.0 {
            if east_to_west && ea > 0.0 && eb <= 0.0 {
                return root(&f, a, b, 1e-4);
            }
            if !east_to_west && ea < 0.0 && eb >= 0.0 {
                return root(&f, a, b, 1e-4);
            }
        }
        a = b;
        ea = eb;
    }
    Err(Error::heliacal("no heliacal date found within 5 synodic periods"))
}

// --- heliacal_ut ---------------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq)]
pub struct HeliacalResult {
    pub flag: i32,
    pub error: String,
    pub data: [f64; 3],
}

fn event_name(ev: i32) -> &'static str {
    match ev {
        1 => "morning first",
        2 => "evening last",
        3 => "evening first",
        4 => "morning last",
        5 => "acronychal rising",
        6 => "acronychal setting",
        _ => "undefined",
    }
}

fn check_event(t: &Target, ev: i32) -> Result<()> {
    if t.kind == TargetKind::Sun {
        return Err(Error::heliacal("the sun has no heliacal rising or setting\n"));
    }
    if ev == 5 || ev == 6 {
        if t.kind == TargetKind::Moon {
            return Err(Error::with_code(ErrorKind::Heliacal, "heliacal event does not happen", -2));
        }
        return Err(Error::heliacal(format!("{} (event type {ev}) is not provided for {}\n", event_name(ev), t.label)));
    }
    if !(1..=6).contains(&ev) {
        return Err(Error::heliacal("no heliacal date found within 5 synodic periods"));
    }
    let who = if t.kind == TargetKind::Moon { "the moon" } else { t.label.as_str() };
    let missing = || Error::heliacal(format!("{} (event type {ev}) does not exist for {who}\n", event_name(ev)));
    if t.kind == TargetKind::Moon && (ev == 1 || ev == 2) {
        return Err(missing());
    }
    if (t.kind == TargetKind::Outer || t.kind == TargetKind::Star) && (ev == 3 || ev == 4) {
        return Err(missing());
    }
    Ok(())
}

/// Mean synodic period in days, to bound searches.
fn synodic(t: &Target) -> f64 {
    match t.ipl {
        1 => 29.53,
        2 => 115.88,
        3 => 583.92,
        4 => 779.94,
        5 => 398.88,
        6 => 378.09,
        7 => 369.66,
        8 => 367.49,
        _ => 365.25,
    }
}

/// Object altitude at sunrise (morning) or sunset (evening) of a civil day; NaN if the Sun does not rise or set.
fn alt_at_sun_event(ctx: &Ctx, day: f64, morning: bool) -> Result<f64> {
    match sun_event(ctx, day, morning)? {
        None => Ok(f64::NAN),
        Some(t) => obj_alt(ctx, t),
    }
}

/// First civil day, from `from` on, after the object's altitude at sunrise
/// (sunset) changes sign: upward = it starts to rise before the Sun (set
/// after it). This marks the start or end of a visibility period better
/// than the conjunction in longitude, especially for stars far from the
/// ecliptic. Returns None if no crossing is found within `days`.
fn rise_order_crossing(ctx: &Ctx, from: f64, morning: bool, upward: bool, days: f64) -> Result<Option<f64>> {
    let st = if ctx.t.ipl == 1 || ctx.t.ipl == 2 {
        1.0
    } else if ctx.t.kind == TargetKind::Inner {
        2.0
    } else {
        4.0
    };
    let mut d0 = (from - 0.5).floor() + 0.5;
    let mut g0 = alt_at_sun_event(ctx, d0, morning)?;
    let mut i = 0.0;
    while i < days / st {
        let d1 = d0 + st;
        let g1 = alt_at_sun_event(ctx, d1, morning)?;
        if !g0.is_nan() && !g1.is_nan() && (if upward { g0 <= 0.0 && g1 > 0.0 } else { g0 > 0.0 && g1 <= 0.0 }) {
            let mut d = d0 + 1.0;
            while d < d1 {
                let g = alt_at_sun_event(ctx, d, morning)?;
                if if upward { g > 0.0 } else { g <= 0.0 } {
                    return Ok(Some(d));
                }
                d += 1.0;
            }
            return Ok(Some(d1));
        }
        d0 = d1;
        g0 = g1;
        i += 1.0;
    }
    Ok(None)
}

fn heliacal_event(ctx: &Ctx, ut: f64, ev: i32) -> Result<DayVisibility> {
    let morning = ev == 1 || ev == 4;
    let first = ev == 1 || ev == 3;
    let syn = synodic(&ctx.t);
    let max_days = (syn * 0.5).max(20.0).min(200.0);
    let horizon_days = syn * 5.0 + 30.0;
    // Start a little before ut: a first visibility can follow a reference
    // day that falls before the start date.
    let mut from = ut - (if first { max_days } else { 0.0 });
    let mut n = 0;
    while n < 6 && from < ut + horizon_days {
        let day = match rise_order_crossing(ctx, from, morning, first, horizon_days)? {
            Some(d) => d,
            None => {
                // The object never rises or sets with the Sun (high latitudes, stars
                // near the pole): fall back to the conjunction in longitude.
                let conj = next_conjunction(ctx, from, ev == 1 || ev == 2)?;
                (conj - 0.5).floor() + 0.5
            }
        };
        let mut i = -2.0;
        while i <= max_days {
            let d = if first { day + i } else { day - i };
            if !first && d + 1.0 < ut {
                break;
            }
            if let Some(w) = day_window(ctx, d, morning)? {
                if w.start >= ut {
                    return Ok(w);
                }
                break;
            }
            i += 1.0;
        }
        from = day + 1.0;
        n += 1;
    }
    Err(Error::heliacal("no heliacal date found within 5 synodic periods"))
}

/// swe_heliacal_ut. `data` is [start, best, end] of the visibility, UT Julian days.
/// A failed search gives a result with a negative `flag` and the message.
pub fn heliacal_ut(
    ut: f64, dgeo: [f64; 3], datm: [f64; 4], dobs: [f64; 6], name: &str, ev: i32, helflag: i32,
) -> Result<HeliacalResult> {
    let run = || -> Result<HeliacalResult> {
        let t = resolve_target(name, ut)?;
        check_event(&t, ev)?;
        let atm = atmosphere(datm, dgeo[2]);
        let ctx = Ctx::new(dgeo, atm, observer(dobs, helflag), t, helflag);
        let w = heliacal_event(&ctx, ut, ev)?;
        // With NO_DETAILS or an arcus-visionis method sweph returns only the start.
        if helflag & (hel::NO_DETAILS | hel::AV) != 0 {
            return Ok(HeliacalResult { flag: 0, error: String::new(), data: [w.start, 0.0, 0.0] });
        }
        Ok(HeliacalResult { flag: 0, error: String::new(), data: [w.start, w.opt, w.end] })
    };
    match run() {
        Err(e) if e.kind == ErrorKind::Heliacal => Ok(HeliacalResult { flag: e.code, error: e.message, data: [0.0; 3] }),
        r => r,
    }
}

// --- heliacal_pheno_ut ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq)]
pub struct HeliacalPhenoResult {
    pub flag: i32,
    pub error: String,
    pub data: [f64; 30],
}

/// Details of the object's visibility at a given moment. Slots that need the
/// arcus-visionis or Yallop crescent machinery are filled where the method is
/// simple and left 0 otherwise (see the gaps listed at the top of the file).
pub fn heliacal_pheno_ut(
    ut: f64, dgeo: [f64; 3], datm: [f64; 4], dobs: [f64; 6], name: &str, ev: i32, helflag: i32,
) -> Result<HeliacalPhenoResult> {
    let mut out = [0.0; 30];
    match fill_pheno(&mut out, ut, dgeo, datm, dobs, name, ev, helflag) {
        Ok(()) => Ok(HeliacalPhenoResult { flag: 0, error: String::new(), data: out }),
        Err(e) if e.kind == ErrorKind::Heliacal => Ok(HeliacalPhenoResult { flag: e.code, error: e.message, data: out }),
        Err(e) => Err(e),
    }
}

#[allow(clippy::too_many_arguments)]
fn fill_pheno(
    out: &mut [f64; 30], ut: f64, dgeo: [f64; 3], datm: [f64; 4], dobs: [f64; 6], name: &str, ev: i32, helflag: i32,
) -> Result<()> {
    let t = resolve_target(name, ut)?;
    if t.kind == TargetKind::Sun {
        return Err(Error::heliacal("the sun has no heliacal rising or setting\n"));
    }
    let atm = atmosphere(datm, dgeo[2]);
    let ctx = Ctx::new(dgeo, atm, observer(dobs, helflag), t, helflag);
    let t = &ctx.t;
    let sk = sky(ut, dgeo, atm, t, true)?;
    let v = visibility(&ctx, ut, Some(sk))?;
    out[0] = sk.alt_o;
    out[1] = sk.app_alt_o;
    out[2] = sk.geo_alt_o;
    out[3] = sk.azi_o;
    out[4] = sk.alt_s;
    out[5] = sk.azi_s;
    out[6] = sk.alt_o - sk.alt_s;
    out[7] = sk.geo_alt_o - sk.alt_s;
    out[8] = sk.azi_s - sk.azi_o;
    // Arc of light from the arcus visionis and the azimuth difference.
    out[9] = ((out[7] * DEG).cos() * (out[8] * DEG).cos()).acos() * RAD;
    out[10] = v.k;
    out[19] = if sk.alt_o - sk.geo_alt_o > 0.0 { 0.0 } else { sk.geo_alt_o - sk.alt_o };
    out[20] = v.mag;
    out[26] = separation(sk.alt_o, sk.azi_o, sk.alt_s, sk.azi_s);
    // Illuminated percentage. A star is a point source, fully lit, as in sweph.
    out[27] = if t.ipl >= 0 { pheno_tt(ut_to_tt(ut), t.ipl, f::SWIEPH)?.data[1] * 100.0 } else { 100.0 };
    // Visibility window of the day around ut for the chosen event.
    if (1..=4).contains(&ev) {
        let morning = ev == 1 || ev == 4;
        let day = (ut - 0.5 + dgeo[0] / 360.0).floor() + 0.5;
        match day_window(&ctx, day, morning)? {
            Some(w) => {
                out[12] = w.start;
                out[13] = w.opt;
                out[14] = w.end;
                out[24] = w.end - w.start;
            }
            None => {
                out[12] = 99999999.0;
                out[13] = 99999999.0;
                out[14] = 0.000001;
                out[24] = 99999999.0;
            }
        }
    }
    out[15] = 99999999.0;
    // Rising (morning events) or setting (evening events) of object and Sun
    // on the local civil day.
    if (1..=4).contains(&ev) {
        let rsmi = if ev == 1 || ev == 4 { 1 } else { 2 };
        let midnight = (ut - 0.5 + dgeo[0] / 360.0).floor() + 0.5 - dgeo[0] / 360.0;
        let (ipl, star) = if t.ipl < 0 { (0, Some(t.star.as_str())) } else { (t.ipl, None) };
        let ro = rise_trans(midnight, ipl, star, f::SWIEPH, rsmi, dgeo, atm.press, atm.temp)?;
        let rs = rise_trans(midnight, 0, None, f::SWIEPH, rsmi, dgeo, atm.press, atm.temp)?;
        if ro.flag >= 0 && rs.flag >= 0 {
            out[21] = ro.data;
            out[22] = rs.data;
            out[23] = ro.data - rs.data;
        }
    }
    Ok(())
}
