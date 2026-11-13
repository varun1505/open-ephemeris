//! Nodes and apsides (swe_nod_aps).
//!
//! Planets: points of the heliocentric orbit, either from mean elements
//! (Simon et al. 1994, as tabulated in Meeus, "Astronomical Algorithms",
//! table 31.A, mean equinox of date) or from the osculating orbit of the
//! moment. Apsides are physical points in space, so the osculating orbit is
//! computed in the inertial J2000 frame; nodes are where that orbit crosses
//! the ecliptic of date. The points are then seen from the Earth (or Sun,
//! barycentre, observer) like any body: with annual aberration, without light
//! time, and rotated to the output frame the flags ask for.
//!
//! Moon: mean node and mean perigee/apogee on the mean lunar orbit, or the
//! osculating geocentric orbit (true node, osculating apogee).

use std::f64::consts::PI;

use crate::apparent::aberrate;
use crate::ayanamsa::ayanamsa_mean;
use crate::calc::{body, f, mean_node_lon};
use crate::engine::{astronomy, get_engine, EngineBody, StateVector};
use crate::frames::{
    equator_of_date_to_icrs, frame_obliquity, icrs_to_equator_of_date, mean_obliquity, nutation, FrameOptions,
};
use crate::math::{
    add, cross, degnorm, dot, ecl_to_equ, equ_to_ecl, from_polar, norm, scale, sub, to_polar, Vec3, DEG, J2000,
    KM_PER_AU, RAD,
};
use crate::orbit::{EARTH_MOON_RATIO, GAUSS_K};
use crate::state;
use crate::Result;

/// First body whose OSCU_BAR orbit is barycentric.
const BARY_FROM: i32 = 5;

/// Method bits of swe_nod_aps.
pub mod nodbit {
    pub const MEAN: i32 = 1;
    pub const OSCU: i32 = 2;
    pub const OSCU_BAR: i32 = 4;
    pub const FOPOINT: i32 = 256;
}

pub type Six = [f64; 6];

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct NodApsData {
    pub ascending: Six,
    pub descending: Six,
    pub perihelion: Six,
    pub aphelion: Six,
}

#[derive(Debug, Clone, PartialEq)]
pub struct NodApsResult {
    pub flag: i32,
    pub error: String,
    pub data: NodApsData,
}

fn engine_body(ipl: i32) -> Option<EngineBody> {
    Some(match ipl {
        0 => EngineBody::Earth,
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

/// Sun/planet mass ratios (see orbit.rs), in the order of the body numbers.
const MASS_RATIO: [(i32, f64); 9] = [
    (2, 6030155.79),
    (3, 408553.842),
    (4, 3100437.56),
    (5, 1047.348842),
    (6, 3497.904009),
    (7, 22903.0747),
    (8, 19412.3280),
    (9, 6030155.79),
    (14, 328900.56),
];

fn mass_ratio(ipl: i32) -> f64 {
    MASS_RATIO.iter().find(|(k, _)| *k == ipl).map_or(f64::NAN, |(_, v)| *v)
}

const K2: f64 = GAUSS_K * GAUSS_K;

// --- mean planetary elements -------------------------------------------------

type Poly = &'static [f64];

struct MeanEl {
    a: Poly,
    e: Poly,
    i: Poly,
    node: Poly,
    peri: Poly,
}

/// Meeus table 31.A: mean equinox of date. Angles in degrees, T in centuries.
fn mean_el(ipl: i32) -> Option<MeanEl> {
    Some(match ipl {
        2 => MeanEl {
            a: &[0.387098310],
            e: &[0.20563175, 0.000020407, -0.0000000283, -0.00000000018],
            i: &[7.004986, 0.0018215, -0.00001810, 0.000000056],
            node: &[48.330893, 1.1861883, 0.00017542, 0.000000215],
            peri: &[77.456119, 1.5564776, 0.00029544, 0.000000009],
        },
        3 => MeanEl {
            a: &[0.723329820],
            e: &[0.00677192, -0.000047765, 0.0000000981, 0.00000000046],
            i: &[3.394662, 0.0010037, -0.00000088, -0.000000007],
            node: &[76.679920, 0.9011206, 0.00040618, -0.000000093],
            peri: &[131.563703, 1.4022288, -0.00107618, -0.000005678],
        },
        14 => MeanEl {
            a: &[1.000001018],
            e: &[0.01670863, -0.000042037, -0.0000001267, 0.00000000014],
            i: &[0.0],
            node: &[0.0],
            peri: &[102.937348, 1.7195366, 0.00045688, -0.000000018],
        },
        4 => MeanEl {
            a: &[1.523679342],
            e: &[0.09340065, 0.000090484, -0.0000000806, -0.00000000025],
            i: &[1.849726, -0.0006011, 0.00001276, -0.000000007],
            node: &[49.558093, 0.7720959, 0.00001557, 0.000002267],
            peri: &[336.060234, 1.8410449, 0.00013477, 0.000000536],
        },
        5 => MeanEl {
            a: &[5.202603191, 0.0000001913],
            e: &[0.04849485, 0.000163225, -0.0000004714, -0.00000000201],
            i: &[1.303267, -0.0054965, 0.00000466, -0.000000002],
            node: &[100.464407, 1.0209774, 0.00040315, 0.000000404],
            peri: &[14.331309, 1.6126352, 0.00103042, -0.000004464],
        },
        6 => MeanEl {
            a: &[9.554909596, 0.0000021389, -0.000000003],
            e: &[0.05550862, -0.000346641, -0.0000006436, 0.00000000340],
            i: &[2.488879, -0.0037362, -0.00001519, 0.000000087],
            node: &[113.665503, 0.8770880, -0.00012176, -0.000002249],
            peri: &[93.056787, 1.9637613, 0.00083753, 0.000004928],
        },
        7 => MeanEl {
            a: &[19.218446062, -0.0000000372, 0.00000000098],
            e: &[0.04629590, -0.000027293, 0.0000000789, 0.00000000024],
            i: &[0.773197, 0.0007744, 0.00003749, -0.000000092],
            node: &[74.005957, 0.5211278, 0.00133947, 0.000018484],
            peri: &[173.005291, 1.4863790, 0.00021406, 0.000000434],
        },
        8 => MeanEl {
            a: &[30.110386869, -0.0000001663, 0.00000000069],
            e: &[0.00898809, 0.000006408, 0.0, -0.0000000008],
            i: &[1.769953, -0.0093082, -0.00000708, 0.000000027],
            node: &[131.784057, 1.1022039, 0.00025952, -0.000001637],
            peri: &[48.123691, 1.4262957, 0.00038434, 0.000000020],
        },
        _ => return None,
    })
}

fn poly(c: Poly, t: f64) -> f64 {
    c.iter().rev().fold(0.0, |acc, k| acc * t + k)
}

/// Orbit described by its focus-centred geometry, any inertial frame.
#[derive(Debug, Clone, Copy)]
struct Orbit {
    /// Unit vectors: towards pericentre, and 90 degrees ahead in the plane.
    p: Vec3,
    q: Vec3,
    /// Orbit pole (unit).
    w: Vec3,
    a: f64,
    e: f64,
}

/// Point of an orbit at true anomaly nu.
fn orbit_point(o: &Orbit, nu: f64) -> Vec3 {
    let r = o.a * (1.0 - o.e * o.e) / (1.0 + o.e * nu.cos());
    add(scale(o.p, r * nu.cos()), scale(o.q, r * nu.sin()))
}

/// Ascending node, descending node, pericentre, apocentre (or second focus).
fn orbit_points(o: &Orbit, ecl_pole: Vec3, fopoint: bool) -> [Vec3; 4] {
    // Ascending node direction: ecliptic pole x orbit pole.
    let mut n = cross(ecl_pole, o.w);
    let nn = norm(n);
    let mut asc: Vec3 = [0.0, 0.0, 0.0];
    let mut dsc: Vec3 = [0.0, 0.0, 0.0];
    if nn > 1e-12 {
        n = scale(n, 1.0 / nn);
        let nu = dot(n, o.q).atan2(dot(n, o.p));
        asc = orbit_point(o, nu);
        dsc = orbit_point(o, nu + PI);
    }
    let peri = scale(o.p, o.a * (1.0 - o.e));
    let apo = if fopoint { scale(o.p, -2.0 * o.a * o.e) } else { scale(o.p, -o.a * (1.0 + o.e)) };
    [asc, dsc, peri, apo]
}

/// Ecliptic-of-date (mean) vector to ICRS.
fn ecl_date_to_icrs(v: Vec3, tt: f64) -> Vec3 {
    equator_of_date_to_icrs(
        ecl_to_equ(v, mean_obliquity(tt)),
        tt,
        FrameOptions { no_nutation: true, ..Default::default() },
    )
}

/// Pole of the mean ecliptic of date, in ICRS.
fn ecliptic_pole(tt: f64) -> Vec3 {
    ecl_date_to_icrs([0.0, 0.0, 1.0], tt)
}

/// Perifocal frame (P, Q, W) in ecliptic coordinates.
/// Standard rotation of the perifocal frame into ecliptic coordinates.
fn perifocal(node: f64, w: f64, i: f64) -> (Vec3, Vec3, Vec3) {
    let (c_o, s_o, ci, si) = (node.cos(), node.sin(), i.cos(), i.sin());
    let (cw, sw) = (w.cos(), w.sin());
    let p: Vec3 = [c_o * cw - s_o * sw * ci, s_o * cw + c_o * sw * ci, sw * si];
    let q: Vec3 = [-c_o * sw - s_o * cw * ci, -s_o * sw + c_o * cw * ci, cw * si];
    let pole: Vec3 = [s_o * si, -c_o * si, ci];
    (p, q, pole)
}

/// Mean orbit (ICRS) of a planet from the Meeus table.
fn mean_orbit(el: &MeanEl, tt: f64) -> Orbit {
    let t = (tt - J2000) / 36525.0;
    let a = poly(el.a, t);
    let e = poly(el.e, t);
    let i = poly(el.i, t) * DEG;
    let node = poly(el.node, t) * DEG;
    let peri = poly(el.peri, t) * DEG;
    let w = peri - node;
    let (p, q, pole) = perifocal(node, w, i);
    Orbit { p: ecl_date_to_icrs(p, tt), q: ecl_date_to_icrs(q, tt), w: ecl_date_to_icrs(pole, tt), a, e }
}

/// Osculating orbit from a state vector (any inertial frame).
fn osc_orbit(r: Vec3, v: Vec3, mu: f64) -> Orbit {
    let h = cross(r, v);
    let rn = norm(r);
    let a = 1.0 / (2.0 / rn - dot(v, v) / mu);
    let ev = sub(scale(cross(v, h), 1.0 / mu), scale(r, 1.0 / rn));
    let e = norm(ev);
    let w = scale(h, 1.0 / norm(h));
    // A circular orbit has no pericentre; use the current position instead.
    let p = if e > 1e-14 { scale(ev, 1.0 / e) } else { scale(r, 1.0 / rn) };
    Orbit { p, q: cross(w, p), w, a, e }
}

fn emb(tt: f64) -> StateVector {
    let eng = get_engine();
    let e = eng.barycentric(EngineBody::Earth, tt);
    let m = eng.geocentric_moon(tt);
    let q = 1.0 / (1.0 + EARTH_MOON_RATIO);
    StateVector { pos: add(e.pos, scale(m.pos, q)), vel: add(e.vel, scale(m.vel, q)) }
}

/// Planet state (ICRS) about the Sun, or about the barycentre for OSCU_BAR.
/// Returns (r, v, mu). `body` is the engine body of `ipl`.
fn planet_state(ipl: i32, body: EngineBody, tt: f64, bary: bool) -> (Vec3, Vec3, f64) {
    let eng = get_engine();
    let p = if ipl == body::EARTH || ipl == body::SUN { emb(tt) } else { eng.barycentric(body, tt) };
    let m = if ipl == body::SUN { mass_ratio(14) } else { mass_ratio(ipl) };
    if bary {
        // Total mass of the Sun and planets, in solar masses.
        let total = 1.0 + MASS_RATIO.iter().fold(0.0, |s, (k, v)| s + if *k == 9 { 0.0 } else { 1.0 / v });
        return (p.pos, p.vel, K2 * total);
    }
    let sun = eng.barycentric(EngineBody::Sun, tt);
    (sub(p.pos, sun.pos), sub(p.vel, sun.vel), K2 * (1.0 + 1.0 / m))
}

// --- the Moon ------------------------------------------------------------------

const MOON_A_KM: f64 = 384400.0;
const MOON_E: f64 = 0.054900489;
const MOON_I: f64 = 5.1453964 * DEG;

fn mu_em() -> f64 {
    403503.2487767971 * 86400.0 * 86400.0 / KM_PER_AU.powi(3)
}

fn mean_perigee_lon(tt: f64) -> f64 {
    let t = (tt - J2000) / 36525.0;
    degnorm(83.3532465 + t * (4069.0137287 + t * (-0.01032 + t * (-1.0 / 80053.0 + t * (1.0 / 18999000.0)))))
}

/// Mean lunar orbit (ICRS), geocentric.
fn moon_mean_orbit(tt: f64) -> Orbit {
    let node = mean_node_lon(tt) * DEG;
    let w = mean_perigee_lon(tt) * DEG - node;
    let (p, q, pole) = perifocal(node, w, MOON_I);
    Orbit {
        p: ecl_date_to_icrs(p, tt),
        q: ecl_date_to_icrs(q, tt),
        w: ecl_date_to_icrs(pole, tt),
        a: MOON_A_KM / KM_PER_AU,
        e: MOON_E,
    }
}

// --- observer and output ---------------------------------------------------------

fn topo_offset(tt: f64) -> StateVector {
    // nod_aps_tt checks that the place is set before it gets here.
    let topo = state::topo().unwrap_or(state::Topo { lon: 0.0, lat: 0.0, alt: 0.0 });
    astronomy::observer_state(tt, topo.lat, topo.lon, topo.alt)
}

/// Observer, barycentric ICRS.
fn observer(tt: f64, flags: i32) -> StateVector {
    let eng = get_engine();
    if flags & f::BARYCTR != 0 {
        return StateVector { pos: [0.0, 0.0, 0.0], vel: [0.0, 0.0, 0.0] };
    }
    if flags & f::HELCTR != 0 {
        return eng.barycentric(EngineBody::Sun, tt);
    }
    let earth = eng.barycentric(EngineBody::Earth, tt);
    if flags & f::TOPOCTR != 0 {
        let o = topo_offset(tt);
        return StateVector { pos: add(earth.pos, o.pos), vel: add(earth.vel, o.vel) };
    }
    earth
}

/// Barycentric ICRS position of each of the four points at tt.
/// `None` is a point that does not exist (the Earth's nodes).
fn points_at(tt: f64, ipl: i32, method: i32, flags: i32) -> [Option<Vec3>; 4] {
    let eng = get_engine();
    // Mean unless an osculating bit is asked for (FOPOINT alone means mean).
    let mean = (method & nodbit::MEAN) != 0 || (method & !nodbit::FOPOINT) == 0;
    let fopoint = (method & nodbit::FOPOINT) != 0;
    let pole = ecliptic_pole(tt);
    if ipl == body::MOON {
        let earth = eng.barycentric(EngineBody::Earth, tt);
        let orbit = if mean {
            moon_mean_orbit(tt)
        } else {
            let m = eng.geocentric_moon(tt);
            // The osculating lunar orbit lives in the output frame of the flags,
            // as for the true node in swe_calc: rotate the state first.
            osc_orbit(m.pos, m.vel, mu_em())
        };
        // The mean apogee and perigee use the mean orbit's distances.
        return orbit_points(&orbit, pole, fopoint).map(|p| Some(add(earth.pos, p)));
    }
    // Barycentric ellipses only for the outer planets; others stay heliocentric.
    let bary = !mean && (method & nodbit::OSCU_BAR) != 0 && ipl >= BARY_FROM && ipl <= body::PLUTO;
    let mean_table = if mean { mean_el(if ipl == body::SUN { 14 } else { ipl }) } else { None };
    let orbit = match mean_table {
        Some(el) => mean_orbit(&el, tt),
        None => {
            // nod_aps_tt lets only bodies with an engine body through.
            let b = engine_body(ipl).unwrap_or(EngineBody::Earth);
            let (r, v, mu) = planet_state(ipl, b, tt, bary);
            osc_orbit(r, v, mu)
        }
    };
    let centre: Vec3 = if bary { [0.0, 0.0, 0.0] } else { eng.barycentric(EngineBody::Sun, tt).pos };
    let pts = orbit_points(&orbit, pole, fopoint);
    // The Earth's orbit has no nodes on the ecliptic.
    let no_nodes = ipl == body::EARTH || ipl == body::SUN;
    // Seen from the Earth, the Sun's apsides are the Earth's turned around:
    // perigee of the Sun lies opposite the Earth's perihelion.
    let sun_geo = ipl == body::SUN && (flags & (f::HELCTR | f::BARYCTR)) == 0;
    let earth = if sun_geo { eng.barycentric(EngineBody::Earth, tt).pos } else { centre };
    let mut out = [None; 4];
    for (k, p) in pts.into_iter().enumerate() {
        out[k] = if no_nodes && k < 2 {
            None
        } else if sun_geo {
            Some(sub(earth, p))
        } else {
            Some(add(centre, p))
        };
    }
    out
}

/// Output coordinates (polar or cartesian) of a barycentric point.
fn output(p: Option<Vec3>, tt: f64, flags: i32, no_aberr: bool) -> Result<Vec3> {
    let Some(p) = p else { return Ok([0.0, 0.0, 0.0]) };
    let obs = observer(tt, flags);
    let mut v = sub(p, obs.pos);
    // Lunar points (and the Sun's apsides) get no aberration, as for the
    // nodes and apogees of swe_calc.
    let apparent = !no_aberr && (flags & (f::TRUEPOS | f::NOABERR | f::HELCTR | f::BARYCTR)) == 0;
    if apparent {
        let d = norm(v);
        v = scale(aberrate(scale(v, 1.0 / d), obs.vel), d);
    }
    // The sidereal zodiac is taken from the true ecliptic of date here
    // (swe_calc drops nutation for it; nod_aps does not).
    let opt = FrameOptions {
        j2000: (flags & f::J2000) != 0,
        no_nutation: (flags & (f::NONUT | f::J2000)) != 0,
        ..Default::default()
    };
    let eq = icrs_to_equator_of_date(v, tt, opt);
    let mut out = if flags & f::EQUATORIAL != 0 { eq } else { equ_to_ecl(eq, frame_obliquity(tt, opt)) };
    // Quirk copied from sweph: with J2000 but without NONUT, the ecliptic
    // longitude still gets the nutation in longitude of the date added.
    if (flags & f::J2000) != 0 && (flags & (f::NONUT | f::EQUATORIAL)) == 0 {
        let [l, b, r] = to_polar(out);
        out = from_polar(l + nutation(tt).dpsi, b, r);
    }
    let [lon, lat, r] = to_polar(out);
    let mut l = lon * RAD;
    if (flags & f::SIDEREAL) != 0 && (flags & f::EQUATORIAL) == 0 {
        l = degnorm(l - ayanamsa_mean(tt)?);
    }
    if flags & f::XYZ != 0 {
        return Ok(from_polar(l * DEG, lat, r));
    }
    Ok([l, lat * RAD, r])
}

const STEP: f64 = 1e-3;

fn wrap(d: f64) -> f64 {
    if d > 180.0 {
        return d - 360.0;
    }
    if d < -180.0 {
        return d + 360.0;
    }
    d
}

/// swe_nod_aps on TT. `method` is a combination of the `nodbit` bits.
///
/// An unsupported body or a missing observer place gives a result with
/// `flag` -1 and a message. An invalid sidereal mode is an `Err`.
pub fn nod_aps_tt(tt: f64, ipl: i32, iflag: i32, method: i32) -> Result<NodApsResult> {
    let zero: Six = [0.0; 6];
    let fail = |error: String| NodApsResult {
        flag: -1,
        error,
        data: NodApsData { ascending: zero, descending: zero, perihelion: zero, aphelion: zero },
    };
    if ipl != body::MOON && engine_body(ipl).is_none() {
        if (15..=20).contains(&ipl) || ipl >= 10000 {
            return Ok(fail(format!("open-ephemeris: body {ipl} (asteroid) needs an engine with asteroid data")));
        }
        return Ok(fail(format!("nodes/apsides for planet {ipl:>5} are not implemented")));
    }
    if (iflag & f::TOPOCTR) != 0 && state::topo().is_none() {
        return Ok(fail("geographic position has not been set".to_string()));
    }
    let flags = iflag;
    let xyz = (flags & f::XYZ) != 0;
    let at = |t: f64| -> Result<[Vec3; 4]> {
        let pts = points_at(t, ipl, method, flags);
        let no_aberr = ipl == body::MOON || ipl == body::SUN;
        let mut out = [[0.0; 3]; 4];
        for k in 0..4 {
            out[k] = output(pts[k], t, flags, no_aberr)?;
        }
        Ok(out)
    };
    let x = at(tt)?;
    let mut res: [Six; 4] = [zero; 4];
    for k in 0..4 {
        res[k] = [x[k][0], x[k][1], x[k][2], 0.0, 0.0, 0.0];
    }
    if flags & (f::SPEED | f::SPEED3) != 0 {
        let a = at(tt - STEP)?;
        let b = at(tt + STEP)?;
        for k in 0..4 {
            if x[k][2] == 0.0 && !xyz {
                continue;
            }
            let r = &mut res[k];
            r[3] = (if xyz { b[k][0] - a[k][0] } else { wrap(b[k][0] - a[k][0]) }) / (2.0 * STEP);
            r[4] = (b[k][1] - a[k][1]) / (2.0 * STEP);
            r[5] = (b[k][2] - a[k][2]) / (2.0 * STEP);
            // Quirk copied from sweph: for the apsides, the latitude "speed" slot
            // holds the latitude one day later instead of the daily change.
            if k >= 2 && !xyz {
                r[4] += r[1];
            }
        }
    }
    if (flags & f::RADIANS) != 0 && !xyz {
        for r in res.iter_mut() {
            r[0] *= DEG;
            r[1] *= DEG;
            r[3] *= DEG;
            r[4] *= DEG;
        }
    }
    Ok(NodApsResult {
        flag: 0,
        error: String::new(),
        data: NodApsData { ascending: res[0], descending: res[1], perihelion: res[2], aphelion: res[3] },
    })
}
