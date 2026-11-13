//! Geometry shared by the eclipse and occultation functions.
//!
//! Everything works on apparent geocentric positions in kilometres, in the
//! true equator and equinox of date. The Earth is an ellipsoid. For the shadow
//! geometry we stretch the z axis by a / b so the Earth becomes a sphere of
//! radius a; straight lines stay straight under that stretch, so the shadow
//! axis and its intersection with the Earth are exact.
//!
//! References: Meeus, "Astronomical Algorithms", ch. 54; Explanatory
//! Supplement to the Astronomical Almanac (Besselian elements chapter).

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;

use crate::calc::{calc_tt, f};
use crate::engine::get_engine;
use crate::frames::gast_deg;
use crate::math::{add, clamp, degnorm, dot, norm, scale, sub, Vec3, DEG, KM_PER_AU, RAD};
use crate::Result;

pub use crate::time::{tt_to_ut, ut_to_tt};

pub const R_SUN: f64 = 696000.0;
pub const R_MOON: f64 = 1738.15;
pub const EARTH_A: f64 = 6378.137;
pub const EARTH_F: f64 = 1.0 / 298.257223563;
const EARTH_E2: f64 = EARTH_F * (2.0 - EARTH_F);
/// z stretch that turns the Earth ellipsoid into a sphere of radius EARTH_A.
const Z_STRETCH: f64 = 1.0 / (1.0 - EARTH_F);

/// Planet radii in km, as used for occultations. `None` for a body without an entry.
pub fn planet_radius(ipl: i32) -> Option<f64> {
    match ipl {
        0 => Some(R_SUN),
        2 => Some(2439.4),
        3 => Some(6051.8),
        4 => Some(3389.5),
        5 => Some(69911.0),
        6 => Some(58232.0),
        7 => Some(25362.0),
        8 => Some(24622.0),
        9 => Some(1188.3),
        _ => None,
    }
}

/// Direction source for stars: returns an apparent equatorial unit vector at tt.
pub type StarDir = Rc<dyn Fn(f64) -> Result<Vec3>>;

/// The body being eclipsed or occulted (the Sun for solar eclipses).
#[derive(Clone)]
pub struct Target {
    pub ipl: i32,
    /// Fixed star name, or `None` for a planet.
    pub star: Option<String>,
    pub radius: f64,
    /// Direction source for stars: returns an apparent equatorial unit vector at tt.
    pub star_dir: Option<StarDir>,
}

pub const SUN_TARGET: Target = Target { ipl: 0, star: None, radius: R_SUN, star_dir: None };

/// Fixed stars are put at this distance (km); far enough to be "at infinity".
const STAR_DIST: f64 = 1e15;

const EQ_XYZ: i32 = f::SWIEPH | f::EQUATORIAL | f::XYZ;

fn geo_vec(tt: f64, ipl: i32) -> Result<Vec3> {
    let d = calc_tt(tt, ipl, EQ_XYZ)?.data;
    Ok([d[0] * KM_PER_AU, d[1] * KM_PER_AU, d[2] * KM_PER_AU])
}

/// Positions are evaluated exactly on a grid of NODE_STEP days and
/// interpolated with a cubic through the four nearest nodes. The Moon's
/// geocentric motion is smooth enough that this stays within a metre, and it
/// makes the many evaluations of a search about ten times cheaper.
const NODE_STEP: f64 = 1.0 / 32.0;

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Which {
    M,
    T,
}

/// The TypeScript key is the text `${which}${i}|${ipl}|${star ?? ''}`.
/// Here: which, the bits of the node index, ipl, and the star name ("" for none).
type NodeKey = (Which, u64, i32, String);

thread_local! {
    static NODES: RefCell<HashMap<NodeKey, Vec3>> = RefCell::new(HashMap::new());
    static CACHE_ENGINE: Cell<Option<u64>> = const { Cell::new(None) };
}

/// Bits of a node index, such that two indexes get the same bits exactly when
/// JavaScript prints them as the same text: -0 prints as "0", every NaN as "NaN".
fn index_bits(i: f64) -> u64 {
    if i.is_nan() {
        f64::NAN.to_bits()
    } else if i == 0.0 {
        0
    } else {
        i.to_bits()
    }
}

fn node(i: f64, tgt: &Target, which: Which) -> Result<Vec3> {
    let key: NodeKey = (which, index_bits(i), tgt.ipl, tgt.star.clone().unwrap_or_default());
    if let Some(v) = NODES.with(|n| n.borrow().get(&key).copied()) {
        return Ok(v);
    }
    let tt = i * NODE_STEP;
    // The cache is not borrowed while the position is computed.
    let v = if which == Which::M {
        geo_vec(tt, 1)?
    } else {
        match &tgt.star_dir {
            Some(star_dir) => scale(star_dir(tt)?, STAR_DIST),
            None => geo_vec(tt, tgt.ipl)?,
        }
    };
    NODES.with(|n| {
        let mut n = n.borrow_mut();
        if n.len() > 20000 {
            n.clear();
        }
        n.insert(key, v);
    });
    Ok(v)
}

fn interp(tt: f64, tgt: &Target, which: Which) -> Result<Vec3> {
    let x = tt / NODE_STEP;
    let i = x.floor();
    let u = x - i;
    let p0 = node(i - 1.0, tgt, which)?;
    let p1 = node(i, tgt, which)?;
    let p2 = node(i + 1.0, tgt, which)?;
    let p3 = node(i + 2.0, tgt, which)?;
    // Lagrange weights for nodes at -1, 0, 1, 2.
    let w0 = -u * (u - 1.0) * (u - 2.0) / 6.0;
    let w1 = (u + 1.0) * (u - 1.0) * (u - 2.0) / 2.0;
    let w2 = -(u + 1.0) * u * (u - 2.0) / 2.0;
    let w3 = (u + 1.0) * u * (u - 1.0) / 6.0;
    let at = |k: usize| w0 * p0[k] + w1 * p1[k] + w2 * p2[k] + w3 * p3[k];
    Ok([at(0), at(1), at(2)])
}

/// Apparent geocentric Moon (`m`) and target (`t`) vectors, km.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bodies {
    pub m: Vec3,
    pub t: Vec3,
}

/// Apparent geocentric Moon and target vectors (km) at tt.
pub fn bodies(tt: f64, tgt: &Target) -> Result<Bodies> {
    let id = get_engine().id;
    if CACHE_ENGINE.with(|c| c.get()) != Some(id) {
        NODES.with(|n| n.borrow_mut().clear());
        CACHE_ENGINE.with(|c| c.set(Some(id)));
    }
    Ok(Bodies { m: interp(tt, tgt, Which::M)?, t: interp(tt, tgt, Which::T)? })
}

/// Clear cached positions (needed after changing global settings such as Delta T).
pub fn clear_eclipse_cache() {
    NODES.with(|n| n.borrow_mut().clear());
}

fn stretch(v: Vec3) -> Vec3 { [v[0], v[1], v[2] * Z_STRETCH] }
fn unstretch(v: Vec3) -> Vec3 { [v[0], v[1], v[2] / Z_STRETCH] }

/// Shadow of the Moon cast by the target, in the stretched frame.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Shadow {
    /// Unit axis direction, from target through Moon towards the Earth.
    pub u: Vec3,
    pub m: Vec3,
    /// Distance from the Moon to the fundamental plane through the Earth's centre.
    pub x: f64,
    /// Closest point of the axis to the Earth's centre.
    pub p: Vec3,
    /// Distance of the axis from the Earth's centre.
    pub rho: f64,
    /// Distance target to Moon.
    pub d: f64,
    pub r_t: f64,
}

pub fn shadow(tt: f64, tgt: &Target) -> Result<Shadow> {
    let b = bodies(tt, tgt)?;
    let m = stretch(b.m);
    let t = stretch(b.t);
    let mt = sub(m, t);
    let d = norm(mt);
    let u = scale(mt, 1.0 / d);
    let x = -dot(m, u);
    let p = add(m, scale(u, x));
    Ok(Shadow { u, m, x, p, rho: norm(p), d, r_t: tgt.radius })
}

/// Umbra radius at distance s behind the Moon. Positive: umbra; negative: antumbra.
pub fn umbra_r(sh: &Shadow, s: f64) -> f64 { R_MOON - s * (sh.r_t - R_MOON) / sh.d }
pub fn penumbra_r(sh: &Shadow, s: f64) -> f64 { R_MOON + s * (sh.r_t + R_MOON) / sh.d }

/// Point where the shadow axis meets the Earth, and its distance behind the Moon.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AxisHit {
    pub q: Vec3,
    pub s: f64,
}

/// Where the axis meets the Earth (near side), or `None` if it misses.
pub fn axis_hit(sh: &Shadow) -> Option<AxisHit> {
    if sh.rho >= EARTH_A {
        return None;
    }
    let z = (EARTH_A * EARTH_A - sh.rho * sh.rho).sqrt();
    Some(AxisHit { q: sub(sh.p, scale(sh.u, z)), s: sh.x - z })
}

/// Core shadow diameter in km as sweph reports it: negative for an umbra
/// (total), positive for an antumbra (annular). Measured where the axis meets
/// the Earth, or on the fundamental plane when it misses.
pub fn core_shadow(sh: &Shadow) -> f64 {
    let s = match axis_hit(sh) {
        Some(hit) => hit.s,
        None => sh.x,
    };
    -2.0 * umbra_r(sh, s)
}

// --- Earth surface ---------------------------------------------------------------

/// Greenwich apparent sidereal time in degrees for a TT instant.
pub fn gast_tt(tt: f64) -> f64 {
    gast_deg(tt_to_ut(tt), tt)
}

/// `geo[2] ?? 0`: the height, 0 when the list has no third entry.
fn height(geo: &[f64]) -> f64 { geo.get(2).copied().unwrap_or(0.0) }

/// Geocentric observer vector (km, true equator of date) for geodetic [lon, lat, h(m)].
pub fn observer_vec(tt: f64, geo: &[f64]) -> Vec3 {
    let lat = geo[1] * DEG;
    let h = height(geo) / 1000.0;
    let (sl, cl) = (lat.sin(), lat.cos());
    let n = EARTH_A / (1.0 - EARTH_E2 * sl * sl).sqrt();
    let th = (gast_tt(tt) + geo[0]) * DEG;
    let rc = (n + h) * cl;
    [rc * th.cos(), rc * th.sin(), (n * (1.0 - EARTH_E2) + h) * sl]
}

/// Geodetic [lon, lat] (degrees) of a point on the surface given in the stretched frame.
pub fn surface_lon_lat(tt: f64, qs: Vec3) -> [f64; 2] {
    let q = unstretch(qs);
    let p = q[0].hypot(q[1]);
    let lat = q[2].atan2(p * (1.0 - EARTH_E2)) * RAD;
    let mut lon = degnorm(q[1].atan2(q[0]) * RAD - gast_tt(tt));
    if lon > 180.0 {
        lon -= 360.0;
    }
    [lon, lat]
}

// --- topocentric view ----------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LocalView {
    /// Topocentric vectors.
    pub m: Vec3,
    pub t: Vec3,
    /// Angular radii and separation, degrees.
    pub rm: f64,
    pub rt: f64,
    pub sep: f64,
}

/// `Math.min(1, x)`: a NaN stays a NaN.
fn min1(x: f64) -> f64 {
    if x > 1.0 { 1.0 } else { x }
}

pub fn local_view(tt: f64, geo: &[f64], tgt: &Target) -> Result<LocalView> {
    let b = bodies(tt, tgt)?;
    let o = observer_vec(tt, geo);
    let m = sub(b.m, o);
    let t = sub(b.t, o);
    let (dm, dt) = (norm(m), norm(t));
    let rm = (R_MOON / dm).asin() * RAD;
    let rt = if tgt.radius > 0.0 { min1(tgt.radius / dt).asin() * RAD } else { 0.0 };
    let c = dot(m, t) / (dm * dt);
    let sep = clamp(c, -1.0, 1.0).acos() * RAD;
    Ok(LocalView { m, t, rm, rt, sep })
}

/// Fraction of the target disc (radius r1) covered by a disc of radius r2 at distance d.
pub fn covered_fraction(r1: f64, r2: f64, d: f64) -> f64 {
    if r1 <= 0.0 {
        return if d < r2 { 1.0 } else { 0.0 };
    }
    if d >= r1 + r2 {
        return 0.0;
    }
    if d <= (r1 - r2).abs() {
        return if r2 >= r1 { 1.0 } else { (r2 * r2) / (r1 * r1) };
    }
    let a1 = ((d * d + r1 * r1 - r2 * r2) / (2.0 * d * r1)).acos();
    let a2 = ((d * d + r2 * r2 - r1 * r1) / (2.0 * d * r2)).acos();
    let area = r1 * r1 * (a1 - (2.0 * a1).sin() / 2.0) + r2 * r2 * (a2 - (2.0 * a2).sin() / 2.0);
    area / (std::f64::consts::PI * r1 * r1)
}

// --- horizon -------------------------------------------------------------------------

/// Azimuth (from south, westward, as sweph) and true altitude of a topocentric
/// true-equator-of-date vector, both degrees.
pub fn az_alt(tt: f64, geo: &[f64], v: Vec3) -> [f64; 2] {
    let ra = v[1].atan2(v[0]);
    let dec = (v[2] / norm(v)).asin();
    let lat = geo[1] * DEG;
    let ha = (gast_tt(tt) + geo[0]) * DEG - ra;
    // Horizon frame: x to south, y to west, z to zenith.
    let x = ha.cos() * dec.cos() * lat.sin() - dec.sin() * lat.cos();
    let y = ha.sin() * dec.cos();
    let z = ha.cos() * dec.cos() * lat.cos() + dec.sin() * lat.sin();
    [degnorm(y.atan2(x) * RAD), clamp(z, -1.0, 1.0).asin() * RAD]
}
