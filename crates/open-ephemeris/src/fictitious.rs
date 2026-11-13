//! Fictitious bodies 40-54: the Uranian (Hamburg School) planets and other
//! hypothetical planets. Each is a two-body heliocentric orbit built from
//! orbital elements as they were published, with the source cited next to
//! each entry. Angles are referred to the mean ecliptic and equinox the
//! source names; positions are rotated from that frame to the ICRS.

use crate::frames::{mean_obliquity, precession_matrix};
use crate::kepler::{elliptic_position, propagate, MU_SUN};
use crate::math::{ecl_to_equ, mtxv, Vec3, J2000, RAD};

/// Julian day (TT) of a Gregorian calendar date at 0h, plus a day fraction.
fn jd(mut y: f64, mut m: f64, d: f64) -> f64 {
    if m <= 2.0 {
        y -= 1.0;
        m += 12.0;
    }
    let a = (y / 100.0).floor();
    (365.25 * (y + 4716.0)).floor() + (30.6001 * (m + 1.0)).floor() + d + 2.0 - a + (a / 4.0).floor() - 1524.5
}

/// The equinox the angles of an orbit are referred to.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Equinox {
    /// Julian day of the mean equinox and ecliptic.
    Fixed(f64),
    /// The mean equinox and ecliptic of date.
    #[allow(dead_code)]
    Date,
}

#[derive(Debug, Clone, Copy, PartialEq)]
struct Orbit {
    /// Julian day (TT) at which the mean anomaly is m0 and the node is node.
    epoch: f64,
    equinox: Equinox,
    /// Semi-major axis, AU.
    a: f64,
    e: f64,
    /// Inclination, node, argument of perihelion, mean anomaly at epoch: degrees.
    i: f64,
    node: f64,
    w: f64,
    m0: f64,
    /// Mean motion and motion of the node, degrees per day.
    n: f64,
    node_rate: f64,
}

/// Mean motion (degrees/day) of a massless body with semi-major axis a.
fn kepler_motion(a: f64) -> f64 {
    (MU_SUN / (a * a * a)).sqrt() * RAD
}

/// Elements given with a time of perihelion passage t and argument of perihelion w.
fn from_perihelion(t: f64, equinox: f64, a: f64, e: f64, i: f64, node: f64, w: f64) -> Orbit {
    Orbit { epoch: t, equinox: Equinox::Fixed(equinox), a, e, i, node, w, m0: 0.0, n: kepler_motion(a), node_rate: 0.0 }
}

/// Elements given as longitudes: mean longitude l at epoch, and longitude
/// of perihelion peri, measured from the equinox like the node.
#[allow(clippy::too_many_arguments)]
fn from_longitudes(epoch: f64, equinox: f64, a: f64, e: f64, i: f64, node: f64, peri: f64, l: f64) -> Orbit {
    Orbit { epoch, equinox: Equinox::Fixed(equinox), a, e, i, node, w: peri - node, m0: l - peri, n: kepler_motion(a), node_rate: 0.0 }
}

/// Elements given with the true (heliocentric) longitude lon at epoch
/// instead of the mean longitude; the orbit lies in the ecliptic.
#[allow(clippy::too_many_arguments)]
fn from_true_longitude(epoch: f64, equinox: f64, a: f64, e: f64, i: f64, node: f64, peri: f64, lon: f64) -> Orbit {
    let v = (lon - peri) / RAD;
    let ea = 2.0 * (((1.0 - e) / (1.0 + e)).sqrt() * (v / 2.0).tan()).atan();
    from_longitudes(epoch, equinox, a, e, i, node, peri, peri + (ea - e * ea.sin()) * RAD)
}

/// Neely's form (Matrix VII, 1980, Table I): T in Julian centuries from
/// JD 2415020.0; M = m0 + m1 T; node = node0 + 1.3960 T. Neely reduced the
/// ephemerides to the equinox of 1900.0, and the 1.3960 degrees per century
/// is his allowance for precession. Here the elements are kept in the fixed
/// ecliptic and equinox of 1900.0 and precession is applied rigorously.
fn neely(a: f64, e: f64, i: f64, w: f64, m0: f64, m1: f64, node0: f64) -> Orbit {
    Orbit { epoch: 2415020.0, equinox: Equinox::Fixed(2415020.0), a, e, i, node: node0, w, m0, n: m1 / 36525.0, node_rate: 0.0 }
}

fn orbit(ipl: i32) -> Option<Orbit> {
    Some(match ipl {
        // 40-47, the Hamburg School planets of A. Witte and F. Sieggruen: J. Neely,
        // "Orbital Elements for the Transneptunian Planets", Matrix VII (1980),
        // Table I, p. 8. Neely fitted these to Witte's "Immerwaehrende Ephemeride"
        // and Sieggruen's ephemeris (Witte-Verlag, Hamburg).
        // neely(A, E, I, arg. perihelion, M at T = 0, M per century, node at T = 0)
        40 => neely(40.99837, 0.00460, 1.0833, 171.4333, 163.7409, 137.13640, 129.8325),
        41 => neely(50.66744, 0.00245, 1.0500, 148.1796, 27.6496, 99.81803, 161.3339),
        42 => neely(59.21436, 0.00120, 0.0, 299.0440, 165.1232, 79.00633, 0.0),
        43 => neely(64.81690, 0.00305, 0.0, 208.8801, 169.0193, 68.98746, 0.0),
        44 => neely(70.29949, 0.0, 0.0, 138.0533, 0.0, 61.0765, 0.0),
        45 => neely(73.62765, 0.0, 0.0, 351.3350, 0.0, 56.98245, 0.0),
        46 => neely(77.25568, 0.0, 0.0, 55.8983, 0.0, 53.015987, 0.0),
        47 => neely(83.66907, 0.0, 0.0, 165.5163, 0.0, 47.03868, 0.0),
        // R. S. Harrington, "The Location of Planet X", Astronomical Journal 96,
        // 1476-1478 (1988), p. 1478: the "nominal orbit". The paper works from
        // DE200 residuals; the equinox is taken as J2000, the DE200 frame.
        50 => from_perihelion(jd(1789.0, 8.0, 6.0), jd(2000.0, 1.0, 1.5), 101.2, 0.411, 32.4, 275.4, 208.5),
        // U. J. Le Verrier, Comptes Rendus 23, 428-438 (31 Aug 1846), p. 432.
        // Longitudes "comptees a partir de l'equinoxe du 1er janvier 1847".
        // Mean longitude 318 deg 47' at 1847 Jan 1; perihelion 284 deg 45'. No
        // inclination or node was given: the orbit lies in the ecliptic.
        51 => from_longitudes(jd(1847.0, 1.0, 1.0), jd(1847.0, 1.0, 1.0), 36.154, 0.10761, 0.0, 0.0, 284.0 + 45.0 / 60.0, 318.0 + 47.0 / 60.0),
        // J. C. Adams, "An Explanation of the Observed Irregularities in the
        // Motion of Uranus", Memoirs RAS 16, 427 (1847), hypothesis II, p. 453
        // (also MNRAS 7, 151): mean longitude 323 deg 2' on 1846 Oct 6,
        // perihelion 299 deg 11', e 0.120615; "assumed mean distance = 1.942 x
        // that of Uranus", with Bouvard's mean distance of Uranus, 19.18239, as
        // used by Adams. Longitudes of the equinox of 1846; no inclination or node
        // was found.
        52 => from_longitudes(jd(1846.0, 10.0, 6.0), jd(1846.0, 10.0, 6.0), 1.942 * 19.18239, 0.120615, 0.0, 0.0, 299.0 + 11.0 / 60.0, 323.0 + 2.0 / 60.0),
        // P. Lowell, "Memoir on a Trans-Neptunian Planet", Memoirs of the Lowell
        // Observatory 1, no. 1 (1915), p. 105, section 69: mean longitude at the
        // a 43.0, e 0.202, perihelion 203.8 deg, "hel. long. July 0, 1914" 84.0
        // deg. That longitude is taken as of the equinox of date: it agrees with
        // the memoir's mean longitude 22.1 deg at its 1850.0 epoch and equinox
        // to 0.1 deg. The inclination "should be about 10 deg" but was not solved
        // for, so the orbit lies in the ecliptic.
        53 => from_true_longitude(jd(1914.0, 6.0, 30.0), jd(1914.0, 6.0, 30.0), 43.0, 0.202, 0.0, 0.0, 203.8, 84.0),
        _ => return None,
    })
}

/// 48 Isis-Transpluto (Landscheidt), 49 Nibiru (Sitchin) and 54 Pickering:
/// no usable public source of orbital elements was found, so these three are
/// J2000 ecliptic state vectors [x, y, z (AU), vx, vy, vz (AU/day)] at J2000 TT
/// fitted by least squares to conventional positions. They are the only
/// fitted entries.
///
/// Pickering published several orbits: Planet O (Annals HCO 61, 1909; revised
/// in Annals HCO 82, 1919, and Popular Astronomy 36, 1928) and Planet P
/// (Popular Astronomy 39, 1931). The conventional position used by astrology
/// software is an inclined orbit that matches none of them; the closest, the
/// 1909 Planet O, is about 124 degrees away. So no published set is used.
fn fitted(ipl: i32) -> Option<[f64; 6]> {
    Some(match ipl {
        48 => [-76.792999508988586, 53.157283512977344, 0.0058021039789912200, -0.0011795202698688192, -0.0010680414333527418, -1.4665279666476658e-7],
        49 => [253.98808440293297, 351.12804624789447, -162.31070082635625, 0.00013675976296122821, 0.0000016702089702676553, -0.000020408643736205521],
        54 => [-59.054115810871558, 22.816449677661069, 14.372546976305761, -0.0010683208807695831, -0.0015729532729482640, 0.00036101318821706718],
        _ => return None,
    })
}

/// The fictitious bodies, by number.
pub static FICTITIOUS: [(i32, &str); 15] = [
    (40, "Cupido"), (41, "Hades"), (42, "Zeus"), (43, "Kronos"), (44, "Apollon"), (45, "Admetos"),
    (46, "Vulkanus"), (47, "Poseidon"), (48, "Isis-Transpluto"), (49, "Nibiru"), (50, "Harrington"),
    (51, "Leverrier"), (52, "Adams"), (53, "Lowell"), (54, "Pickering"),
];

pub fn is_fictitious(ipl: i32) -> bool {
    (40..=54).contains(&ipl)
}

/// Heliocentric ICRS position of a fictitious body at TT, AU.
/// `ipl` must be a fictitious body (`is_fictitious`).
pub fn fictitious_helio(ipl: i32, tt: f64) -> Vec3 {
    if let Some(s) = fitted(ipl) {
        let r = propagate([s[0], s[1], s[2]], [s[3], s[4], s[5]], tt - J2000, MU_SUN).r;
        return ecl_to_equ(r, mean_obliquity(J2000));
    }
    let o = orbit(ipl).expect("not a fictitious body");
    let dt = tt - o.epoch;
    let r = elliptic_position(o.a, o.e, o.i, o.node + o.node_rate * dt, o.w, o.m0 + o.n * dt);
    // Ecliptic of the equinox, to the mean equator of that equinox, to the ICRS.
    let eq = match o.equinox {
        Equinox::Date => tt,
        Equinox::Fixed(t) => t,
    };
    mtxv(precession_matrix(eq), ecl_to_equ(r, mean_obliquity(eq)))
}
