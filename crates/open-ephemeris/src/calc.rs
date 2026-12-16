//! Body positions: the swe_calc family.
//!
//! Every body is first expressed as an ICRS vector (apparent or geometric as
//! the flags ask), then rotated to the output frame. Speeds come from a
//! central difference of the complete pipeline, so every flag combination gets
//! consistent speeds.

use std::cell::Cell;
use std::f64::consts::PI;

use crate::apparent::{aberrate, deflect, light_time};
use crate::apsides_data::{Series, APOGEE, PERIGEE};
use crate::ayanamsa::{ayanamsa_mean, sidereal_epoch};
use crate::engine::{astronomy, get_engine, EngineBody, StateVector};
use crate::error::{Error, ErrorKind, Result};
use crate::fictitious::{fictitious_helio, is_fictitious};
use crate::frames::{
    equator_of_date_to_icrs, frame_obliquity, icrs_to_equator_of_date, mean_obliquity, nutation, true_obliquity,
    FrameOptions,
};
use crate::math::{
    add, clamp, cross, degnorm, dot, ecl_to_equ, equ_to_ecl, from_polar, norm, scale, sub, to_polar, unit, Vec3, DEG, J2000,
    KM_PER_AU, RAD,
};
use crate::state;

const SE_SIDBIT_ECL_T0: i32 = 256;

/// The SEFLG_* calculation flags.
pub mod f {
    pub const JPLEPH: i32 = 1;
    pub const SWIEPH: i32 = 2;
    pub const MOSEPH: i32 = 4;
    pub const HELCTR: i32 = 8;
    pub const TRUEPOS: i32 = 16;
    pub const J2000: i32 = 32;
    pub const NONUT: i32 = 64;
    pub const SPEED3: i32 = 128;
    pub const SPEED: i32 = 256;
    pub const NOGDEFL: i32 = 512;
    pub const NOABERR: i32 = 1024;
    pub const EQUATORIAL: i32 = 2048;
    pub const XYZ: i32 = 4096;
    pub const RADIANS: i32 = 8192;
    pub const BARYCTR: i32 = 16384;
    pub const TOPOCTR: i32 = 32768;
    pub const SIDEREAL: i32 = 65536;
    pub const ICRS: i32 = 131072;
}
const EPHMASK: i32 = f::JPLEPH | f::SWIEPH | f::MOSEPH;

/// The SE_* body numbers.
pub mod body {
    pub const ECL_NUT: i32 = -1;
    pub const SUN: i32 = 0;
    pub const MOON: i32 = 1;
    pub const MERCURY: i32 = 2;
    pub const VENUS: i32 = 3;
    pub const MARS: i32 = 4;
    pub const JUPITER: i32 = 5;
    pub const SATURN: i32 = 6;
    pub const URANUS: i32 = 7;
    pub const NEPTUNE: i32 = 8;
    pub const PLUTO: i32 = 9;
    pub const MEAN_NODE: i32 = 10;
    pub const TRUE_NODE: i32 = 11;
    pub const MEAN_APOG: i32 = 12;
    pub const OSCU_APOG: i32 = 13;
    pub const EARTH: i32 = 14;
    pub const CHIRON: i32 = 15;
    pub const PHOLUS: i32 = 16;
    pub const CERES: i32 = 17;
    pub const PALLAS: i32 = 18;
    pub const JUNO: i32 = 19;
    pub const VESTA: i32 = 20;
    pub const INTP_APOG: i32 = 21;
    pub const INTP_PERG: i32 = 22;
}

/// The engine body behind a body number, for the Sun, Moon, planets and Earth.
pub fn planet(ipl: i32) -> Option<EngineBody> {
    Some(match ipl {
        0 => EngineBody::Sun,
        1 => EngineBody::Moon,
        2 => EngineBody::Mercury,
        3 => EngineBody::Venus,
        4 => EngineBody::Mars,
        5 => EngineBody::Jupiter,
        6 => EngineBody::Saturn,
        7 => EngineBody::Uranus,
        8 => EngineBody::Neptune,
        9 => EngineBody::Pluto,
        14 => EngineBody::Earth,
        _ => return None,
    })
}

pub type Six = [f64; 6];

#[derive(Debug, Clone, PartialEq)]
pub struct CalcResult {
    pub flag: i32,
    pub error: String,
    pub data: Six,
}

const ZERO6: Six = [0.0; 6];

fn failed(message: impl Into<String>) -> CalcResult {
    CalcResult { flag: -1, error: message.into(), data: ZERO6 }
}

/// An apparent ICRS vector supplied from outside the engine (fixed stars).
pub type Source<'a> = &'a dyn Fn(f64, i32) -> Result<Vec3>;

/// Normalise flags the way the Swiss Ephemeris reports them back.
pub fn normalise_flags(iflag: i32) -> i32 {
    let mut f = iflag;
    if (f & EPHMASK) == 0 {
        f |= f::SWIEPH;
    }
    // Only one ephemeris bit is ever reported; prefer the most precise asked for.
    if f & f::JPLEPH != 0 {
        f = (f & !EPHMASK) | f::JPLEPH;
    } else if f & f::SWIEPH != 0 {
        f = (f & !EPHMASK) | f::SWIEPH;
    }
    if f & f::SPEED3 != 0 {
        f = (f & !f::SPEED3) | f::SPEED;
    }
    if f & (f::HELCTR | f::BARYCTR) != 0 {
        f |= f::NOABERR | f::NOGDEFL;
    }
    if f & f::TRUEPOS != 0 {
        f |= f::NOABERR | f::NOGDEFL;
    }
    if f & (f::SIDEREAL | f::J2000) != 0 {
        f |= f::NONUT;
    }
    f
}

// --- observers -------------------------------------------------------------

fn topocentric_offset(tt: f64) -> StateVector {
    let (lon, lat, alt) = match state::topo() {
        Some(t) => (t.lon, t.lat, t.alt),
        None => (0.0, 0.0, 0.0),
    };
    astronomy::observer_state(tt, lat, lon, alt)
}

thread_local! {
    /// Set while computing a planet-centric position (swe_calc_pctr).
    static CENTER_BODY: Cell<Option<EngineBody>> = const { Cell::new(None) };
}

/// Observer state (barycentric) for the given flags. Exported for fixed stars.
pub fn observer_state(tt: f64, flags: i32) -> StateVector {
    observer(tt, flags)
}

/// Run the swe_calc output pipeline (frames, sidereal, polar or xyz, speeds,
/// radians) on an apparent ICRS vector supplied by `source`.
pub fn calc_custom_tt(tt: f64, iflag: i32, source: Source) -> Result<CalcResult> {
    calc_tt_from(tt, body::SUN, iflag, Some(source))
}

fn observer(tt: f64, flags: i32) -> StateVector {
    let engine = get_engine();
    if let Some(center) = CENTER_BODY.with(|c| c.get()) {
        if center == EngineBody::Moon {
            let e = engine.barycentric(EngineBody::Earth, tt);
            let m = engine.geocentric_moon(tt);
            return StateVector { pos: add(e.pos, m.pos), vel: add(e.vel, m.vel) };
        }
        return engine.barycentric(center, tt);
    }
    if flags & f::BARYCTR != 0 {
        return StateVector { pos: [0.0; 3], vel: [0.0; 3] };
    }
    if flags & f::HELCTR != 0 {
        return engine.barycentric(EngineBody::Sun, tt);
    }
    let earth = engine.barycentric(EngineBody::Earth, tt);
    if flags & f::TOPOCTR != 0 {
        let o = topocentric_offset(tt);
        return StateVector { pos: add(earth.pos, o.pos), vel: add(earth.vel, o.vel) };
    }
    earth
}

fn bary_state(body: EngineBody, tt: f64) -> StateVector {
    let engine = get_engine();
    if body == EngineBody::Moon {
        let e = engine.barycentric(EngineBody::Earth, tt);
        let m = engine.geocentric_moon(tt);
        return StateVector { pos: add(e.pos, m.pos), vel: add(e.vel, m.vel) };
    }
    engine.barycentric(body, tt)
}

// --- planets ---------------------------------------------------------------

/// Apparent (or geometric) observer-to-body vector in the ICRS, AU.
fn planet_icrs(body: EngineBody, tt: f64, flags: i32) -> Vec3 {
    apparent_icrs(bary_state(body, tt), body == EngineBody::Sun, tt, flags)
}

/// Apparent (or geometric) observer-to-body vector for a body whose
/// barycentric state at tt is known. Light time is solved by moving the body
/// back along its velocity: over a light time of at most a few hours the
/// curvature of any orbit changes the result by far less than 0.001".
fn apparent_icrs(state: StateVector, is_sun: bool, tt: f64, flags: i32) -> Vec3 {
    let obs = observer(tt, flags);
    let geometric_only = (flags & f::TRUEPOS) != 0;
    let pos_at = |t: f64| -> Vec3 { add(state.pos, scale(state.vel, t - tt)) };
    let pos = if geometric_only { state.pos } else { light_time(pos_at, obs.pos, tt).pos };
    let rel = sub(pos, obs.pos);
    let dist = norm(rel);
    if dist == 0.0 {
        return [0.0, 0.0, 0.0];
    }
    let mut p = scale(rel, 1.0 / dist);
    if flags & f::NOGDEFL == 0 && !is_sun {
        let engine = get_engine();
        let tau = dist / 173.1446326742403;
        let sun_then = engine.barycentric(EngineBody::Sun, tt - tau).pos;
        let sun_now = engine.barycentric(EngineBody::Sun, tt).pos;
        p = deflect(p, sub(pos, sun_then), sub(obs.pos, sun_now));
    }
    if flags & f::NOABERR == 0 {
        p = aberrate(p, obs.vel);
    }
    scale(p, dist)
}

// --- lunar nodes and apogees -------------------------------------------------

const MOON_A_KM: f64 = 384400.0;
const MOON_E: f64 = 0.054900489;
const MOON_I: f64 = 5.1453964 * DEG;
/// GM of Earth + Moon, AU^3/day^2.
const MU_EM: f64 = (398600.4418 + 4902.800066) * 86400.0 * 86400.0 / (KM_PER_AU * KM_PER_AU * KM_PER_AU);

fn centuries(tt: f64) -> f64 {
    (tt - J2000) / 36525.0
}

/// Mean longitude of the ascending node (mean equinox of date), degrees.
pub fn mean_node_lon(tt: f64) -> f64 {
    let t = centuries(tt);
    degnorm(125.0445479 + t * (-1934.1362891 + t * (0.0020754 + t * (1.0 / 467441.0 + t * (-1.0 / 60616000.0)))))
}

/// Mean longitude of the lunar perigee, degrees.
fn mean_perigee_lon(tt: f64) -> f64 {
    let t = centuries(tt);
    degnorm(83.3532465 + t * (4069.0137287 + t * (-0.01032 + t * (-1.0 / 80053.0 + t * (1.0 / 18999000.0)))))
}

/// Vector on the mean ecliptic of date to ICRS.
fn mean_ecliptic_of_date_to_icrs(v: Vec3, tt: f64) -> Vec3 {
    equator_of_date_to_icrs(ecl_to_equ(v, mean_obliquity(tt)), tt, FrameOptions { no_nutation: true, ..Default::default() })
}

fn mean_node_icrs(tt: f64) -> Vec3 {
    mean_ecliptic_of_date_to_icrs(from_polar(mean_node_lon(tt) * DEG, 0.0, MOON_A_KM / KM_PER_AU), tt)
}

/// Mean apogee on the mean ecliptic of date: [lon rad, lat rad, dist AU].
fn mean_apogee_polar(tt: f64) -> Vec3 {
    let node = mean_node_lon(tt) * DEG;
    let u = (mean_perigee_lon(tt) + 180.0) * DEG - node;
    let lon = node + (MOON_I.cos() * u.sin()).atan2(u.cos());
    let lat = (MOON_I.sin() * u.sin()).asin();
    [lon, lat, MOON_A_KM * (1.0 + MOON_E) / KM_PER_AU]
}

fn mean_apogee_icrs(tt: f64) -> Vec3 {
    let [lon, lat, r] = mean_apogee_polar(tt);
    mean_ecliptic_of_date_to_icrs(from_polar(lon, lat, r), tt)
}

const ARCSEC_RAD: f64 = PI / 648000.0;

/// Interpolated ("natural") apogee or perigee: mean apogee plus a periodic series.
fn interp_apsis_icrs(tt: f64, ipl: i32) -> Vec3 {
    let t = (tt - J2000) / 36525.0;
    let d = (297.8501921 + 445267.1114034 * t) * DEG;
    let m = (357.5291092 + 35999.0502909 * t) * DEG;
    let mp = (134.9633964 + 477198.8675055 * t) * DEG;
    let fa = (93.272095 + 483202.0175233 * t) * DEG;
    let sum = |s: &Series| -> f64 {
        let mut v = s.coef[0][0];
        for i in 0..s.args.len() {
            let a = s.args[i];
            let c = s.coef[i + 1];
            let x = a[0] * d + a[1] * m + a[2] * mp + a[3] * fa;
            v += c[0] * x.sin() + c[1] * x.cos();
        }
        v
    };
    let s = if ipl == body::INTP_PERG { &PERIGEE } else { &APOGEE };
    let [lon, _, r] = mean_apogee_polar(tt);
    let l = lon + if ipl == body::INTP_PERG { PI } else { 0.0 } + sum(s.lon) * ARCSEC_RAD;
    let plane = (MOON_I.sin() * (l - mean_node_lon(tt) * DEG).sin()).asin();
    mean_ecliptic_of_date_to_icrs(from_polar(l, plane + sum(s.lat) * ARCSEC_RAD, r + sum(s.dist) * 1e-6), tt)
}

/// Geocentric Moon state rotated onto the ecliptic of date, and what is
/// needed to go back. The osculating node and apogee are always defined on
/// the ecliptic of date; J2000 output then precesses the resulting point, as
/// sweph does.
struct MoonEcliptic {
    r: Vec3,
    v: Vec3,
    tt: f64,
    eps: f64,
    opt: FrameOptions,
}

impl MoonEcliptic {
    fn to_icrs(&self, x: Vec3) -> Vec3 {
        equator_of_date_to_icrs(ecl_to_equ(x, self.eps), self.tt, self.opt)
    }
}

fn moon_ecliptic_state(tt: f64, flags: i32) -> MoonEcliptic {
    let m = get_engine().geocentric_moon(tt);
    let opt = FrameOptions { no_nutation: (flags & f::NONUT) != 0, ..Default::default() };
    let eps = frame_obliquity(tt, opt);
    let rot = |x: Vec3| equ_to_ecl(icrs_to_equator_of_date(x, tt, opt), eps);
    MoonEcliptic { r: rot(m.pos), v: rot(m.vel), tt, eps, opt }
}

fn true_node_icrs(tt: f64, flags: i32) -> Vec3 {
    let me = moon_ecliptic_state(tt, flags);
    let h = cross(me.r, me.v);
    let lon = h[0].atan2(-h[1]);
    // Distance of the osculating orbit at the node.
    let el = osc_elements(me.r, me.v);
    let node_dist = el.p / (1.0 + el.ecc * (-el.arg_peri).cos());
    me.to_icrs(from_polar(lon, 0.0, node_dist))
}

struct OscElements {
    ev: Vec3,
    ecc: f64,
    p: f64,
    arg_peri: f64,
}

fn osc_elements(r: Vec3, v: Vec3) -> OscElements {
    let h = cross(r, v);
    let rm = norm(r);
    let ev = sub(scale(cross(v, h), 1.0 / MU_EM), scale(r, 1.0 / rm));
    let ecc = norm(ev);
    let p = dot(h, h) / MU_EM;
    let node_dir: Vec3 = [-h[1], h[0], 0.0];
    let nn = norm(node_dir);
    let mut arg_peri = clamp(dot(node_dir, ev) / (nn * ecc), -1.0, 1.0).acos();
    if ev[2] < 0.0 {
        arg_peri = 2.0 * PI - arg_peri;
    }
    OscElements { ev, ecc, p, arg_peri }
}

fn oscu_apogee_icrs(tt: f64, flags: i32) -> Vec3 {
    let me = moon_ecliptic_state(tt, flags);
    let el = osc_elements(me.r, me.v);
    let a = el.p / (1.0 - el.ecc * el.ecc);
    me.to_icrs(scale(unit(el.ev), -a * (1.0 + el.ecc)))
}

// --- output ------------------------------------------------------------------

/// ICRS vector of a body as the flags ask (apparent, geometric, centre).
fn body_icrs(tt: f64, ipl: i32, flags: i32, source: Option<Source>) -> Result<Vec3> {
    if let Some(src) = source {
        return src(tt, flags);
    }
    if let Some(pl) = planet(ipl) {
        if let Some(center) = CENTER_BODY.with(|c| c.get()) {
            if pl == center {
                return Ok([0.0, 0.0, 0.0]);
            }
        } else if (ipl == body::EARTH && flags & (f::HELCTR | f::BARYCTR) == 0)
            || (ipl == body::SUN && flags & f::HELCTR != 0)
        {
            return Ok([0.0, 0.0, 0.0]);
        }
        return Ok(planet_icrs(pl, tt, flags));
    }
    if ipl == body::MEAN_NODE {
        return Ok(mean_node_icrs(tt));
    }
    if ipl == body::MEAN_APOG {
        return Ok(mean_apogee_icrs(tt));
    }
    if ipl == body::TRUE_NODE {
        return Ok(true_node_icrs(tt, flags));
    }
    if ipl == body::OSCU_APOG {
        return Ok(oscu_apogee_icrs(tt, flags));
    }
    if ipl == body::INTP_APOG || ipl == body::INTP_PERG {
        return Ok(interp_apsis_icrs(tt, ipl));
    }
    if is_fictitious(ipl) {
        let engine = get_engine();
        let sun = engine.barycentric(EngineBody::Sun, tt);
        // Velocity by a short difference of the two-body orbit.
        let a = fictitious_helio(ipl, tt - 0.01);
        let b = fictitious_helio(ipl, tt + 0.01);
        let vel = add(sun.vel, scale(sub(b, a), 1.0 / 0.02));
        return Ok(apparent_icrs(StateVector { pos: add(sun.pos, fictitious_helio(ipl, tt)), vel }, false, tt, flags));
    }
    Err(Error::calc(unsupported_message(ipl)))
}

/// Ecliptic (or equatorial) output frame vector for a body, before sidereal.
fn body_frame_vector(tt: f64, ipl: i32, flags: i32, source: Option<Source>) -> Result<Vec3> {
    let icrs = body_icrs(tt, ipl, flags, source)?;
    let opt = FrameOptions {
        j2000: (flags & f::J2000) != 0,
        no_nutation: (flags & f::NONUT) != 0,
        icrs: (flags & f::ICRS) != 0,
    };
    let eq = icrs_to_equator_of_date(icrs, tt, opt);
    if flags & f::EQUATORIAL != 0 {
        return Ok(eq);
    }
    Ok(equ_to_ecl(eq, frame_obliquity(tt, opt)))
}

fn unsupported_message(ipl: i32) -> String {
    // Messages follow sweph's wording for a missing data file, without a path.
    if (15..=20).contains(&ipl) {
        return "SwissEph file 'seas_18.se1' not found (open-ephemeris: asteroids need an engine with asteroid data)".to_string();
    }
    if (40..1000).contains(&ipl) {
        return format!("error no elements for fictitious body no {:>7}", ipl - 40);
    }
    if (9000..10000).contains(&ipl) {
        return format!("SwissEph file 'sepm{ipl}.se1' not found (open-ephemeris: planetary moons are not supported)");
    }
    if ipl >= 10000 {
        let n = ipl - 10000;
        let file = format!("se{:05}{}.se1", n, if n < 100000 { "s" } else { "" });
        return format!("SwissEph file '{file}' not found (open-ephemeris: asteroids need an engine with asteroid data)");
    }
    format!("illegal planet number {ipl}.")
}

/// Polar output [lon, lat, dist] in degrees and AU, with sidereal applied.
fn polar_at(tt: f64, ipl: i32, flags: i32, source: Option<Source>) -> Result<Vec3> {
    if flags & f::SIDEREAL != 0 && flags & f::EQUATORIAL == 0 && state::sid().bits & SE_SIDBIT_ECL_T0 != 0 {
        // Sidereal positions measured on the ecliptic of the ayanamsa's epoch.
        if let Some(ep) = sidereal_epoch(tt)? {
            let icrs = body_icrs(tt, ipl, flags, source)?;
            let e = equ_to_ecl(
                icrs_to_equator_of_date(icrs, ep.t0, FrameOptions { no_nutation: true, ..Default::default() }),
                mean_obliquity(ep.t0),
            );
            let [lon, lat, r] = to_polar(e);
            return Ok([degnorm(lon * RAD - ep.aya_t0), lat * RAD, r]);
        }
    }
    let v = body_frame_vector(tt, ipl, flags, source)?;
    let [lon, lat, r] = to_polar(v);
    let mut l = lon * RAD;
    if flags & f::SIDEREAL != 0 && flags & f::EQUATORIAL == 0 {
        l = degnorm(l - ayanamsa_mean(tt)?);
    }
    Ok([l, lat * RAD, r])
}

fn cartesian_at(tt: f64, ipl: i32, flags: i32, source: Option<Source>) -> Result<Vec3> {
    let [l, b, r] = polar_at(tt, ipl, flags, source)?;
    Ok(from_polar(l * DEG, b * DEG, r))
}

const SPEED_STEP: f64 = 1e-3;

fn wrap_diff(a: f64, b: f64) -> f64 {
    let mut d = a - b;
    if d > 180.0 {
        d -= 360.0;
    }
    if d < -180.0 {
        d += 360.0;
    }
    d
}

/// swe_calc on TT. Fails with a Calc error for unsupported bodies.
pub fn calc_tt(tt: f64, ipl: i32, iflag: i32) -> Result<CalcResult> {
    calc_tt_from(tt, ipl, iflag, None)
}

fn calc_tt_from(tt: f64, ipl: i32, iflag: i32, source: Option<Source>) -> Result<CalcResult> {
    let flags = normalise_flags(iflag);
    if ipl == body::ECL_NUT {
        let n = nutation(tt);
        return Ok(CalcResult {
            flag: flags,
            error: String::new(),
            data: [true_obliquity(tt) * RAD, mean_obliquity(tt) * RAD, n.dpsi * RAD, n.deps * RAD, 0.0, 0.0],
        });
    }
    let xyz = (flags & f::XYZ) != 0;
    let at = |t: f64, work: i32| if xyz { cartesian_at(t, ipl, work, source) } else { polar_at(t, ipl, work, source) };
    // sweph quirk: the osculating node and apogee ignore J2000 when sidereal.
    let mut work = flags;
    if (ipl == body::TRUE_NODE || ipl == body::OSCU_APOG) && flags & f::SIDEREAL != 0 {
        work &= !f::J2000;
    }
    let x = at(tt, work)?;
    // A JPL file has no data outside its dates, so its engine gives NaN there.
    // The built-in engine extrapolates, so it is never stopped here.
    let (lo, hi) = get_engine().range();
    if !x[0].is_finite() && tt.is_finite() && !(tt >= lo && tt <= hi) {
        return Err(Error::calc(format!("jd {tt:.6} is outside the engine's range {lo:.2} .. {hi:.2};")));
    }
    let mut out: Six = [x[0], x[1], x[2], 0.0, 0.0, 0.0];
    if flags & f::SPEED != 0 {
        let h = SPEED_STEP;
        let a = at(tt - h, work)?;
        let b = at(tt + h, work)?;
        out[3] = if xyz { (b[0] - a[0]) / (2.0 * h) } else { wrap_diff(b[0], a[0]) / (2.0 * h) };
        out[4] = (b[1] - a[1]) / (2.0 * h);
        out[5] = (b[2] - a[2]) / (2.0 * h);
    }
    if flags & f::RADIANS != 0 && !xyz {
        out[0] *= DEG;
        out[1] *= DEG;
        out[3] *= DEG;
        out[4] *= DEG;
    }
    Ok(CalcResult { flag: flags, error: String::new(), data: out })
}

/// Bodies computed without an observer: lunar nodes and apogees ignore SEFLG_TOPOCTR.
fn no_observer(ipl: i32) -> bool {
    matches!(ipl, 10 | 11 | 12 | 13 | 21 | 22)
}

/// swe_calc on TT. A Calc error becomes a result with `flag: -1` and the message.
pub fn calc_safe(tt: f64, ipl: i32, iflag: i32) -> Result<CalcResult> {
    // As in sweph, a topocentric request needs set_topo first.
    if iflag & f::TOPOCTR != 0 && state::topo().is_none() && !no_observer(ipl) {
        return Ok(failed("geographic position has not been set"));
    }
    match calc_tt(tt, ipl, iflag) {
        Err(e) if e.kind == ErrorKind::Calc => Ok(failed(e.message)),
        r => r,
    }
}

/// swe_calc_pctr: position of ipl as seen from the centre of planet iplctr.
pub fn calc_pctr_safe(tt: f64, ipl: i32, iplctr: i32, iflag: i32) -> Result<CalcResult> {
    let Some(ctr) = planet(iplctr) else {
        return Ok(failed(format!("illegal center planet number {iplctr}.")));
    };
    if planet(ipl).is_none() {
        return Ok(failed(format!("illegal planet number {ipl}.")));
    }
    CENTER_BODY.with(|c| c.set(Some(ctr)));
    // Light deflection by the Sun is not applied for other centres, but the
    // flag is not reported back.
    let r = calc_safe(tt, ipl, (iflag | f::NOGDEFL) & !(f::HELCTR | f::BARYCTR | f::TOPOCTR));
    CENTER_BODY.with(|c| c.set(None));
    let mut r = r?;
    if r.flag > 0 && iflag & f::NOGDEFL == 0 {
        r.flag &= !f::NOGDEFL;
    }
    Ok(r)
}
