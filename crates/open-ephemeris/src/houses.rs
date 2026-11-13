//! House cusps from ARMC, geographic latitude and obliquity.
//!
//! Everything here works in degrees. The definitions follow the published
//! descriptions of each house system (Placidus, Koch, Regiomontanus, Campanus,
//! Alcabitius, Polich-Page, Morinus, Meridian, Krusinski, Pullen, Makransky,
//! Knappich APC, Gauquelin and the equal systems).
//!
//! Shared idea: many systems take a great circle through the north and south
//! points of the horizon. Such a circle is the horizon of a "fictitious"
//! place with a different latitude (the pole) and sidereal time, so its
//! intersection with the ecliptic is an ascendant: `ascendant(armc', pole)`.

use std::cell::Cell;

use crate::math::{degnorm, Vec3, DEG, RAD};

fn sind(x: f64) -> f64 { (x * DEG).sin() }
fn cosd(x: f64) -> f64 { (x * DEG).cos() }
fn tand(x: f64) -> f64 { (x * DEG).tan() }
fn asind(x: f64) -> f64 {
    // Math.max(-1, Math.min(1, x)): a NaN stays a NaN.
    let c = if x > 1.0 { 1.0 } else if x < -1.0 { -1.0 } else { x };
    c.asin() * RAD
}
fn atand(x: f64) -> f64 { x.atan() * RAD }
fn atan2d(y: f64, x: f64) -> f64 { y.atan2(x) * RAD }

/// JavaScript's `Math.hypot` as V8 computes it: scale by the largest
/// argument, then sum the squares with Kahan compensation.
fn js_hypot(v: &[f64]) -> f64 {
    let mut max = 0.0_f64;
    let mut nan = false;
    for &x in v {
        let a = x.abs();
        if a.is_nan() { nan = true; } else if a > max { max = a; }
    }
    if max == f64::INFINITY { return f64::INFINITY; }
    if nan { return f64::NAN; }
    if max == 0.0 { return 0.0; }
    let mut sum = 0.0;
    let mut compensation = 0.0;
    for &x in v {
        let n = x.abs() / max;
        let summand = n * n - compensation;
        let preliminary = sum + summand;
        compensation = (preliminary - sum) - summand;
        sum = preliminary;
    }
    sum.sqrt() * max
}

/// Eastern horizon point at sidereal time armc for latitude phi, without any flip.
pub fn raw_ascendant(armc: f64, phi: f64, eps: f64) -> f64 {
    degnorm(atan2d(cosd(armc), -(sind(armc) * cosd(eps) + tand(phi) * sind(eps))))
}

/// Ascendant at sidereal time armc for latitude phi, kept in the half of the
/// ecliptic east of the matching MC.
pub fn ascendant(armc: f64, phi: f64, eps: f64) -> f64 {
    let lon = raw_ascendant(armc, phi, eps);
    // Keep the result in the half of the ecliptic east of the matching MC.
    // Inside the polar circles the eastern horizon point can lie on the other side.
    if degnorm(lon - ra_to_lon(armc, eps)) > 180.0 { degnorm(lon + 180.0) } else { lon }
}

/// Ecliptic longitude of the ecliptic point with right ascension ra.
pub fn ra_to_lon(ra: f64, eps: f64) -> f64 {
    degnorm(atan2d(sind(ra), cosd(ra) * cosd(eps)))
}

/// Right ascension of an ecliptic point (latitude 0).
pub fn lon_to_ra(lon: f64, eps: f64) -> f64 {
    degnorm(atan2d(sind(lon) * cosd(eps), cosd(lon)))
}

/// Declination of an ecliptic point (latitude 0).
pub fn lon_to_dec(lon: f64, eps: f64) -> f64 {
    asind(sind(eps) * sind(lon))
}

/// Ecliptic longitude of the equator point at right ascension ra, projected
/// along a circle of ecliptic latitude. Same formula as lon_to_ra, read the
/// other way round.
fn equator_point_to_lon(ra: f64, eps: f64) -> f64 { lon_to_ra(ra, eps) }

/// Semi-diurnal arc (degrees) of a body with declination dec; clamped for circumpolar cases.
fn semi_arc(dec: f64, phi: f64) -> f64 {
    let x = tand(phi) * tand(dec);
    90.0 + asind(x)
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Points {
    pub asc: f64,
    pub mc: f64,
    pub armc: f64,
    pub vertex: f64,
    pub equasc: f64,
    pub coasc1: f64,
    pub coasc2: f64,
    pub polasc: f64,
}

pub fn points(armc: f64, phi: f64, eps: f64) -> Points {
    let asc = ascendant(armc, phi, eps);
    let mc = ra_to_lon(armc, eps);
    Points {
        asc,
        mc,
        armc: degnorm(armc),
        vertex: ascendant(armc + 180.0, 90.0 - phi, eps),
        equasc: ra_to_lon(armc + 90.0, eps),
        // Only the vertex gets the east-of-MC turn; the co-ascendants and the
        // polar ascendant are the plain formula (checked against sweph).
        coasc1: raw_ascendant(armc, -phi, eps),
        coasc2: raw_ascendant(armc, 90.0 - phi, eps),
        polasc: raw_ascendant(armc + 180.0, phi, eps),
    }
}

/// Fill a 12-cusp array from cusps 1..3 and 10..12 using opposites.
fn fill_opposite(c: &mut [f64]) {
    for i in 4..=9 {
        c[i] = degnorm(c[if i <= 6 { i + 6 } else { i - 6 }] + 180.0);
    }
}

/// Placidus-type cusp: the ecliptic point that has covered fraction f of its
/// diurnal semi-arc (above the horizon), or of its nocturnal semi-arc when
/// `below` is set, counted from the meridian. Solved by secant iteration on RA.
fn placidus_cusp(armc: f64, phi: f64, eps: f64, f: f64, below: bool, west: bool) -> f64 {
    let resid = |ra: f64| -> f64 {
        let dec = lon_to_dec(ra_to_lon(ra, eps), eps);
        let sda = semi_arc(dec, phi);
        let g = if west { -f } else { f };
        let target = if below { armc + 180.0 - g * (180.0 - sda) } else { armc + g * sda };
        ((target - ra + 540.0) % 360.0) - 180.0
    };
    let g0 = if west { -f } else { f };
    let mut x0 = if below { armc + 180.0 - 90.0 * g0 } else { armc + 90.0 * g0 };
    // Plain fixed-point steps first: they stay on the right branch near the polar circle.
    for _ in 0..30 {
        x0 += resid(x0);
    }
    let mut r0 = resid(x0);
    let mut x1 = x0 + r0;
    let mut r1 = resid(x1);
    let mut i = 0;
    while i < 100 && r1.abs() > 1e-13 {
        let den = r1 - r0;
        let x2 = if den == 0.0 { x1 + r1 } else { x1 - r1 * (x1 - x0) / den };
        x0 = x1;
        r0 = r1;
        x1 = x2;
        r1 = resid(x1);
        i += 1;
    }
    ra_to_lon(x1, eps)
}

type V = Vec3;

/// Local equatorial frame: x toward the upper meridian on the equator
/// (RA = armc), y toward the east point (RA = armc + 90), z toward the
/// north celestial pole.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Frame {
    pub n: V,
    pub z: V,
    pub e: V,
    pub ecl_pole: V,
    pub armc: f64,
    pub phi: f64,
    pub eps: f64,
}

impl Frame {
    pub fn new(armc: f64, phi: f64, eps: f64) -> Frame {
        Frame {
            n: [-sind(phi), 0.0, cosd(phi)],
            z: [cosd(phi), 0.0, sind(phi)],
            e: [0.0, 1.0, 0.0],
            ecl_pole: [-sind(eps) * sind(armc), -sind(eps) * cosd(armc), cosd(eps)],
            armc,
            phi,
            eps,
        }
    }

    /// Ecliptic longitude of a local-frame direction.
    pub fn lon(&self, d: V) -> f64 {
        let (ca, sa) = (cosd(self.armc), sind(self.armc));
        let (x, y, z) = (d[0] * ca - d[1] * sa, d[0] * sa + d[1] * ca, d[2]);
        degnorm(atan2d(y * cosd(self.eps) + z * sind(self.eps), x))
    }

    /// Ecliptic point on the great circle with normal n, on the side of hint.
    pub fn cut(&self, n: V, hint: V) -> f64 {
        let p = self.ecl_pole;
        let mut d: V = [n[1] * p[2] - n[2] * p[1], n[2] * p[0] - n[0] * p[2], n[0] * p[1] - n[1] * p[0]];
        if d[0] * hint[0] + d[1] * hint[1] + d[2] * hint[2] < 0.0 {
            d = [-d[0], -d[1], -d[2]];
        }
        self.lon(d)
    }

    /// Cusp on the great circle through the north and south points and q.
    /// That circle is the horizon of a fictitious place, so the cusp is that
    /// place's ascendant (same quadrant convention as the real one). Its zenith
    /// is taken above the real horizon for eastern cusps and below it for
    /// western ones; this matches sweph in every case probed.
    pub fn ns_circle(&self, q: V, west: bool) -> f64 {
        let (nn, z) = (self.n, self.z);
        let mut n: V = [nn[1] * q[2] - nn[2] * q[1], nn[2] * q[0] - nn[0] * q[2], nn[0] * q[1] - nn[1] * q[0]];
        if (n[0] * z[0] + n[2] * z[2] < 0.0) != west {
            n = [-n[0], -n[1], -n[2]];
        }
        let pole = asind(n[2] / js_hypot(&[n[0], n[1], n[2]]));
        raw_ascendant(self.armc + atan2d(n[1], n[0]), pole, self.eps)
    }

    /// Point on the parallel of declination dec at hour angle h (west positive).
    pub fn parallel(&self, dec: f64, h: f64) -> V {
        [cosd(dec) * cosd(h), -cosd(dec) * sind(h), sind(dec)]
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct CuspResult {
    /// 13 entries (index 0 unused), or 37 for Gauquelin sectors.
    pub cusps: Vec<f64>,
    /// Cusps fell back to Porphyry because the system fails here.
    pub polar_fallback: bool,
    /// MC as returned in the points array (some systems swap it with the IC).
    pub mc: f64,
    pub asc: f64,
}

fn porphyry(asc: f64, mc: f64) -> [f64; 13] {
    let mut c = [0.0; 13];
    let q = degnorm(asc - mc);
    c[1] = asc;
    c[10] = mc;
    c[11] = degnorm(mc + q / 3.0);
    c[12] = degnorm(mc + 2.0 * q / 3.0);
    let q2 = 180.0 - q;
    c[2] = degnorm(asc + q2 / 3.0);
    c[3] = degnorm(asc + 2.0 * q2 / 3.0);
    fill_opposite(&mut c);
    c
}

/// Sunshine-type cusps: the semi-arcs of the parallel `dec` cut in thirds, circles through N and S.
pub fn sunshine(f: &Frame, dec: f64, mc: f64, asc: f64) -> [f64; 13] {
    let mut c = [0.0; 13];
    let sda = semi_arc(dec, f.phi);
    let nsa = 180.0 - sda;
    let hs: [(usize, f64); 8] = [
        (2, -sda - nsa / 3.0),
        (3, -sda - 2.0 * nsa / 3.0),
        (5, sda + 2.0 * nsa / 3.0),
        (6, sda + nsa / 3.0),
        (8, 2.0 * sda / 3.0),
        (9, sda / 3.0),
        (11, -sda / 3.0),
        (12, -2.0 * sda / 3.0),
    ];
    for (k, h) in hs {
        c[k] = f.ns_circle(f.parallel(dec, h), h > 0.0);
    }
    // A parallel that never sets puts the cusps below the horizon on the lower
    // meridian; one that never rises puts the upper cusps on the upper meridian.
    let x = tand(f.phi) * tand(dec);
    if x > 1.0 {
        for k in [2, 3, 5, 6] {
            c[k] = degnorm(mc + 180.0);
        }
    }
    if x < -1.0 {
        for k in [8, 9, 11, 12] {
            c[k] = mc;
        }
    }
    c[1] = asc;
    c[7] = degnorm(asc + 180.0);
    c[10] = mc;
    c[4] = degnorm(mc + 180.0);
    c
}

/// Pullen sinusoidal delta: house sizes for a quadrant of size q (<= 90) and its complement.
fn pullen_sd(q: f64) -> [f64; 6] {
    let d = (90.0 - q) / 4.0;
    let x = (q - 2.0 * d) / 3.0;
    // A negative middle house is set to zero in the small quadrant only.
    let small = if x < 0.0 { [q / 2.0, 0.0, q / 2.0] } else { [x + d, x, x + d] };
    [small[0], small[1], small[2], x + 3.0 * d, x + 4.0 * d, x + 3.0 * d]
}

/// Pullen sinusoidal ratio: solve (180 - q) / q = r^3 (2 + r) / (1 + 2r) for r.
fn pullen_sr(q: f64) -> [f64; 6] {
    let k = (180.0 - q) / q;
    let (mut lo, mut hi) = (1.0_f64, 1e6_f64);
    for _ in 0..200 {
        let r = (lo * hi).sqrt();
        if r * r * r * (2.0 + r) / (1.0 + 2.0 * r) > k { hi = r; } else { lo = r; }
    }
    let r = (lo * hi).sqrt();
    let x = q / (1.0 + 2.0 * r);
    [x * r, x, x * r, x * r.powi(3), x * r.powi(4), x * r.powi(3)]
}

/// Systems whose cusps all turn by 180 degrees when the ascendant is flipped.
fn flip_all(hsys: char) -> bool {
    matches!(hsys, 'C' | 'I' | 'R' | 'T' | 'Y')
}

/// Cusps for house system hsys. Returns 13 entries (index 0 unused) or 37 for
/// Gauquelin sectors. `sun_dec` is used by the Sunshine systems.
pub fn cusps(hsys: char, armc: f64, phi: f64, eps: f64, sun_dec: f64) -> CuspResult {
    let p = points(armc, phi, eps);
    let (asc, mc) = (p.asc, p.mc);
    let raw_asc = raw_ascendant(armc, phi, eps);
    let flipped = (((raw_asc - asc + 540.0) % 360.0) - 180.0).abs() > 90.0;
    let f = Frame::new(armc, phi, eps);
    let mut c: Vec<f64> = vec![0.0; 13];
    let mut polar_fallback = false;
    let polar = phi.abs() >= 90.0 - eps;
    match hsys {
        'A' | 'E' => {
            for i in 1..=12 {
                c[i] = degnorm(asc + (30 * (i as i32 - 1)) as f64);
            }
        }
        'D' => {
            for i in 1..=12 {
                c[i] = degnorm(mc + (30 * (i as i32 - 10)) as f64);
            }
        }
        'N' => {
            for i in 1..=12 {
                c[i] = (30 * (i as i32 - 1)) as f64;
            }
        }
        'V' => {
            for i in 1..=12 {
                c[i] = degnorm(asc - 15.0 + (30 * (i as i32 - 1)) as f64);
            }
        }
        'W' => {
            // A hair of slack so an ascendant that rounds to just below a sign
            // boundary (where sweph gets it exactly) lands in the same sign.
            let base = ((asc + 1e-10) / 30.0).floor() * 30.0;
            for i in 1..=12 {
                c[i] = degnorm(base + (30 * (i as i32 - 1)) as f64);
            }
        }
        'O' => {
            c = porphyry(asc, mc).to_vec();
        }
        'S' => {
            let o = porphyry(asc, mc);
            for i in 1..=12 {
                let prev = o[if i == 1 { 12 } else { i - 1 }];
                c[i] = degnorm(prev + degnorm(o[i] - prev) / 2.0);
            }
        }
        'X' => {
            for i in 1..=12 {
                c[i] = ra_to_lon(armc + (30 * (i as i32 - 10)) as f64, eps);
            }
        }
        'M' => {
            for i in 1..=12 {
                c[i] = equator_point_to_lon(armc + (30 * (i as i32 - 10)) as f64, eps);
            }
        }
        'F' => {
            let ra_asc = lon_to_ra(asc, eps);
            for i in 1..=12 {
                c[i] = ra_to_lon(ra_asc + (30 * (i as i32 - 1)) as f64, eps);
            }
        }
        'R' => {
            c = sunshine(&f, 0.0, mc, raw_asc).to_vec();
        }
        'I' => {
            // sweph gives up when the Sun's parallel just touches the horizon
            // (|tan(phi) tan(dec)| = 1 to rounding) in the northern hemisphere.
            if phi > 0.0 && ((tand(phi) * tand(sun_dec)).abs() - 1.0).abs() < 1e-15 {
                c = porphyry(asc, mc).to_vec();
                polar_fallback = true;
            } else {
                c = sunshine(&f, sun_dec, mc, raw_asc).to_vec();
            }
        }
        'i' => {
            // This variant has no answer when the Sun is circumpolar.
            if (tand(phi) * tand(sun_dec)).abs() > 1.0 {
                c = porphyry(asc, mc).to_vec();
                polar_fallback = true;
            } else {
                c = sunshine(&f, sun_dec, mc, raw_asc).to_vec();
            }
        }
        'Y' => {
            // The parallel of the (possibly turned) ascendant.
            c = sunshine(&f, lon_to_dec(asc, eps), mc, raw_asc).to_vec();
        }
        'T' => {
            let t = tand(phi);
            c[1] = raw_asc;
            c[10] = mc;
            c[11] = raw_ascendant(armc - 60.0, atand(t / 3.0), eps);
            c[12] = raw_ascendant(armc - 30.0, atand(t * 2.0 / 3.0), eps);
            c[2] = raw_ascendant(armc + 30.0, atand(t * 2.0 / 3.0), eps);
            c[3] = raw_ascendant(armc + 60.0, atand(t / 3.0), eps);
            fill_opposite(&mut c);
        }
        'C' => {
            // Prime vertical cut in 30 degree steps, circles through N and S.
            c[1] = raw_asc;
            c[10] = mc;
            let pv = |alt: f64| -> V {
                let (ca, sa) = (cosd(alt), sind(alt));
                [sa * f.z[0], ca, sa * f.z[2]]
            };
            c[11] = f.ns_circle(pv(60.0), false);
            c[12] = f.ns_circle(pv(30.0), false);
            c[2] = f.ns_circle(pv(-30.0), false);
            c[3] = f.ns_circle(pv(-60.0), false);
            fill_opposite(&mut c);
        }
        'B' => {
            let sda = semi_arc(lon_to_dec(asc, eps), phi);
            let nsa = 180.0 - sda;
            c[1] = asc;
            c[10] = mc;
            c[11] = ra_to_lon(armc + sda / 3.0, eps);
            c[12] = ra_to_lon(armc + 2.0 * sda / 3.0, eps);
            c[2] = ra_to_lon(armc + sda + nsa / 3.0, eps);
            c[3] = ra_to_lon(armc + sda + 2.0 * nsa / 3.0, eps);
            fill_opposite(&mut c);
        }
        'P' | 'K' | 'G' => {
            if polar || (eps == 0.0 && hsys != 'K') {
                c = porphyry(asc, mc).to_vec();
                if hsys == 'G' {
                    c.extend_from_slice(&[0.0; 24]);
                }
                polar_fallback = true;
            } else if hsys == 'P' {
                c[1] = asc;
                c[10] = mc;
                c[11] = placidus_cusp(armc, phi, eps, 1.0 / 3.0, false, false);
                c[12] = placidus_cusp(armc, phi, eps, 2.0 / 3.0, false, false);
                c[2] = placidus_cusp(armc, phi, eps, 2.0 / 3.0, true, false);
                c[3] = placidus_cusp(armc, phi, eps, 1.0 / 3.0, true, false);
                fill_opposite(&mut c);
            } else if hsys == 'K' {
                let d = semi_arc(lon_to_dec(mc, eps), phi) / 3.0;
                c[1] = asc;
                c[10] = mc;
                c[11] = raw_ascendant(armc - 2.0 * d, phi, eps);
                c[12] = raw_ascendant(armc - d, phi, eps);
                c[2] = raw_ascendant(armc + d, phi, eps);
                c[3] = raw_ascendant(armc + 2.0 * d, phi, eps);
                fill_opposite(&mut c);
            } else {
                // 36 sectors, numbered clockwise from the ascendant.
                c = vec![0.0; 37];
                c[1] = asc;
                c[10] = mc;
                for j in 1..9 {
                    let jf = j as f64;
                    c[j + 1] = placidus_cusp(armc, phi, eps, 1.0 - jf / 9.0, false, false);
                    c[j + 10] = placidus_cusp(armc, phi, eps, jf / 9.0, false, true);
                }
                // Western sectors mirror the eastern ones: hour angle +h instead of -h.
                for i in 19..=36 {
                    c[i] = degnorm(c[i - 18] + 180.0);
                }
            }
        }
        'L' | 'Q' => {
            // Pullen: each quadrant split so house sizes change smoothly round the
            // circle. Sizes in a half circle are, with the middle house of the
            // quadrant from MC to ASC as x:
            //   SD (sinusoidal delta): x+d, x, x+d | x+3d, x+4d, x+3d
            //   SR (sinusoidal ratio): x*r, x, x*r | x*r^3, x*r^4, x*r^3
            // The pattern runs from the smaller quadrant to the larger one.
            let q1 = degnorm(asc - mc); // houses 10..12
            let small = q1.min(180.0 - q1);
            let sizes = if hsys == 'L' { pullen_sd(small) } else { pullen_sr(small) };
            // sizes[0..3]: the small quadrant, sizes[3..6]: the large one.
            let (a, b) = if q1 <= 90.0 { (&sizes[0..3], &sizes[3..6]) } else { (&sizes[3..6], &sizes[0..3]) };
            c[10] = mc;
            c[11] = degnorm(mc + a[0]);
            c[12] = degnorm(c[11] + a[1]);
            c[1] = asc;
            c[2] = degnorm(asc + b[0]);
            c[3] = degnorm(c[2] + b[1]);
            fill_opposite(&mut c);
        }
        'H' => {
            // Horizon divided in 30 degree steps of azimuth from the south point,
            // cusps on vertical circles (through the zenith).
            for i in 1..=12 {
                let az = (30 * (i as i32 - 10)) as f64; // 0 = south, 90 = east
                // Horizon point cos(az) * M + sin(az) * E, where M is the south point
                // (or the north point in the southern hemisphere).
                let m = if phi <= 0.0 { -1.0 } else { 1.0 };
                let h: V = [m * cosd(az) * sind(phi), sind(az), -m * cosd(az) * cosd(phi)];
                let z = f.z;
                let n: V = [z[1] * h[2] - z[2] * h[1], z[2] * h[0] - z[0] * h[2], z[0] * h[1] - z[1] * h[0]];
                c[i] = f.cut(n, h);
            }
            // Keep the MC (not the IC) as cusp 10.
            if (((c[10] - mc + 540.0) % 360.0) - 180.0).abs() > 90.0 {
                for i in 1..=12 {
                    c[i] = degnorm(c[i] + 180.0);
                }
            }
        }
        'U' => {
            // Great circle through ascendant and zenith cut in 30 degree steps,
            // projected onto the ecliptic along hour circles.
            let ra = lon_to_ra(asc, eps) - armc;
            let dec = lon_to_dec(asc, eps);
            let a_vec: V = [cosd(ra) * cosd(dec), sind(ra) * cosd(dec), sind(dec)];
            let z = f.z;
            for i in 1..=12 {
                // House 12 lies 30 degrees above the ascendant, house 2 30 degrees below.
                let a = (-30 * (i as i32 - 1)) as f64;
                let u: V = [
                    cosd(a) * a_vec[0] + sind(a) * z[0],
                    cosd(a) * a_vec[1] + sind(a) * z[1],
                    cosd(a) * a_vec[2] + sind(a) * z[2],
                ];
                c[i] = ra_to_lon(armc + atan2d(u[1], u[0]), eps);
            }
        }
        _ => {
            // 'J' (Savard-A) lands here: not implemented, see compute_houses.
            c = porphyry(asc, mc).to_vec();
        }
    }
    let mut out_mc = mc;
    if flipped && flip_all(hsys) {
        // The ascendant had to be turned; these systems turn every cusp with it.
        for i in 1..c.len() {
            c[i] = degnorm(c[i] + 180.0);
        }
        out_mc = degnorm(mc + 180.0);
    } else if flipped && hsys == 'i' {
        c[1] = asc;
        c[7] = degnorm(asc + 180.0);
    }
    CuspResult { cusps: c, polar_fallback, mc: out_mc, asc }
}

thread_local! {
    /// sweph remembers the Sun declination of the last Sunshine house call and
    /// house_pos uses it for systems I and i. We copy that.
    static LAST_SUNSHINE_DEC: Cell<f64> = const { Cell::new(0.0) };
}

/// Sidereal rate: degrees of ARMC per day. sweph reports this as the ARMC speed.
pub const ARMC_RATE: f64 = 360.98564733498665;

fn ang_diff(a: f64, b: f64) -> f64 { ((a - b + 540.0) % 360.0) - 180.0 }

/// d(ascendant)/d(armc) for a fixed latitude, by the chain rule on the atan2 form.
fn asc_rate(armc: f64, phi: f64, eps: f64) -> f64 {
    let y = cosd(armc);
    let x = -(sind(armc) * cosd(eps) + tand(phi) * sind(eps));
    let dy = -sind(armc);
    let dx = -cosd(armc) * cosd(eps);
    (x * dy - y * dx) / (x * x + y * y)
}

/// Pole of the circle Asc(armc + off, pole) that passes through ecliptic longitude lon.
fn pole_through(lon: f64, armc_off: f64, eps: f64) -> f64 {
    // From tan(lon) = cos(a) / -(sin(a) cos(eps) + tan(p) sin(eps)).
    let a = armc_off;
    let t = (-cosd(a) * cosd(lon) / sind(lon) - sind(a) * cosd(eps)) / sind(eps);
    atand(t)
}

#[derive(Debug, Clone, PartialEq)]
pub struct HouseOutput {
    pub flag: i32,
    pub error: String,
    /// 12 or 36 cusps, index 0 = cusp 1.
    pub cusps: Vec<f64>,
    /// asc, mc, armc, vertex, equasc, coasc1, coasc2, polasc.
    pub points: [f64; 8],
    /// Empty unless speeds were asked for.
    pub cusp_speeds: Vec<f64>,
    /// Empty unless speeds were asked for.
    pub point_speeds: Vec<f64>,
}

fn point_list(p: &Points, mc: f64) -> [f64; 8] {
    [p.asc, mc, p.armc, p.vertex, p.equasc, p.coasc1, p.coasc2, p.polasc]
}

/// Systems sweph knows. Anything else is treated as Placidus.
fn known(ch: char) -> bool {
    matches!(ch, 'A'..='Y' | 'i')
}

/// Map a house-system argument to the system letter sweph would use.
pub fn normalise_system(hsys: &str) -> char {
    let ch = match hsys.chars().next() {
        Some(ch) => ch,
        None => return 'P',
    };
    if ch == 'i' {
        return 'i';
    }
    // A character whose upper case is more than one character is unknown.
    let mut it = ch.to_uppercase();
    match (it.next(), it.next()) {
        (Some(up), None) if known(up) => up,
        _ => 'P',
    }
}

/// Full house computation, sweph style. `hsys_arg` is the raw argument: only an
/// upper-case 'G' gives 36 sectors back, a lower-case 'g' computes them but
/// returns the first 12 (that is what the binding does).
pub fn compute_houses(hsys_arg: &str, armc: f64, phi: f64, eps: f64, sun_dec: f64, with_speeds: bool) -> HouseOutput {
    let sys = normalise_system(hsys_arg);
    if sys == 'I' || sys == 'i' {
        LAST_SUNSHINE_DEC.with(|d| d.set(sun_dec));
    }
    let n: usize = if hsys_arg.starts_with('G') { 36 } else { 12 };
    let r = cusps(sys, armc, phi, eps, sun_dec);
    let mut flag = 0;
    let mut error = String::new();
    if r.polar_fallback {
        flag = -1;
        error = if eps == 0.0 && (sys == 'P' || sys == 'G') && phi.abs() < 90.0 {
            "very close to polar circle, switched to Porphyry"
        } else {
            "within polar circle, switched to Porphyry"
        }
        .to_string();
    }
    if sys == 'J' {
        flag = -1;
        error = "open-ephemeris: Savard-A houses (J) are not implemented, switched to Porphyry".to_string();
    }
    let mut cusps_out = vec![0.0; n];
    let len = if r.polar_fallback { 12 } else { n.min(r.cusps.len() - 1) };
    for i in 0..len {
        cusps_out[i] = r.cusps[i + 1];
    }
    let p = points(armc, phi, eps);
    let mut out = HouseOutput {
        flag,
        error,
        cusps: cusps_out,
        points: point_list(&p, r.mc),
        cusp_speeds: Vec::new(),
        point_speeds: Vec::new(),
    };
    if !with_speeds {
        return out;
    }

    // Speeds per day of ARMC motion, with obliquity and Sun declination fixed.
    let h = 1e-4;
    let up = cusps(sys, armc + h, phi, eps, sun_dec);
    let dn = cusps(sys, armc - h, phi, eps, sun_dec);
    let pu = point_list(&points(armc + h, phi, eps), up.mc);
    let pd = point_list(&points(armc - h, phi, eps), dn.mc);
    out.point_speeds = pu
        .iter()
        .enumerate()
        .map(|(i, &v)| if i == 2 { ARMC_RATE } else { ang_diff(v, pd[i]) / (2.0 * h) * ARMC_RATE })
        .collect();
    let asc_s = out.point_speeds[0];
    let mc_s = asc_rate(armc - 90.0, 0.0, eps) * ARMC_RATE;
    let mut sp = vec![0.0; n];
    let porphyry_like = r.polar_fallback || sys == 'O' || sys == 'J';
    if porphyry_like {
        // sweph's Porphyry speeds: cusps 11 and 12 take the sign of the lower
        // quadrant (reproduced as found by probing).
        let k = (mc_s - asc_s) / 3.0;
        let v = [asc_s, asc_s + k, asc_s + 2.0 * k, mc_s, asc_s - k, asc_s - 2.0 * k];
        for i in 0..12 {
            sp[i] = v[i % 6];
        }
    } else if sys == 'W' || sys == 'N' || sys == 'U' {
        // Only the angles get a speed.
        sp[0] = asc_s;
        sp[6] = asc_s;
        sp[3] = mc_s;
        sp[9] = mc_s;
    } else if sys == 'A' || sys == 'E' || sys == 'V' {
        for x in sp.iter_mut().take(12) {
            *x = asc_s;
        }
    } else if sys == 'D' {
        for x in sp.iter_mut().take(12) {
            *x = mc_s;
        }
    } else if sys == 'K' {
        // Koch cusps are ascendants at shifted sidereal times; the shift is held fixed.
        let d = semi_arc(lon_to_dec(r.cusps[10], eps), phi) / 3.0;
        let v = [
            asc_s,
            asc_rate(armc + d, phi, eps) * ARMC_RATE,
            asc_rate(armc + 2.0 * d, phi, eps) * ARMC_RATE,
            mc_s,
            asc_rate(armc - 2.0 * d, phi, eps) * ARMC_RATE,
            asc_rate(armc - d, phi, eps) * ARMC_RATE,
        ];
        for i in 0..12 {
            sp[i] = v[i % 6];
        }
    } else if sys == 'P' || sys == 'G' {
        // Placidus-type cusps move like the circle Asc(armc + off, pole) through
        // them, with the pole held fixed. off is 30 degrees per house (Placidus)
        // or -10 degrees per sector (Gauquelin), as found by probing.
        let sectors: usize = if sys == 'G' { 36 } else { 12 };
        let quarter = sectors / 4;
        for i in 0..n.min(sectors) {
            // The four angles move with the ascendant and the MC.
            if i % quarter == 0 {
                sp[i] = if (i / quarter) % 2 == 0 { asc_s } else { mc_s };
                continue;
            }
            let off = if sys == 'G' { -10.0 * i as f64 } else { 30.0 * i as f64 };
            let lon = r.cusps[i + 1];
            // At 0 or 180 degrees the pole is undefined; sweph reports the ARMC rate.
            if sind(lon).abs() < 1e-12 {
                sp[i] = ARMC_RATE;
                continue;
            }
            let pole = pole_through(lon, armc + off, eps);
            sp[i] = asc_rate(armc + off, pole, eps) * ARMC_RATE;
        }
    } else {
        for i in 0..n {
            sp[i] = ang_diff(up.cusps[i + 1], dn.cusps[i + 1]) / (2.0 * h) * ARMC_RATE;
        }
    }
    out.cusp_speeds = sp;
    out
}

fn name_of(sys: char) -> &'static str {
    match sys {
        'A' => "equal",
        'B' => "Alcabitius",
        'C' => "Campanus",
        'D' => "equal (MC)",
        'E' => "equal",
        'F' => "Carter poli-equ.",
        'G' => "Gauquelin sectors",
        'H' => "horizon/azimut",
        'I' => "Sunshine",
        'i' => "Sunshine/alt.",
        'J' => "Savard-A",
        'K' => "Koch",
        'L' => "Pullen SD",
        'M' => "Morinus",
        'N' => "equal/1=Aries",
        'O' => "Porphyry",
        'P' => "Placidus",
        'Q' => "Pullen SR",
        'R' => "Regiomontanus",
        'S' => "Sripati",
        'T' => "Polich/Page",
        'U' => "Krusinski-Pisa-Goelzer",
        'V' => "equal/Vehlow",
        'W' => "equal/ whole sign",
        'X' => "axial rotation system/Meridian houses",
        'Y' => "APC houses",
        // normalise_system only returns the letters above.
        _ => "Placidus",
    }
}

pub fn house_name_of(hsys: &str) -> &'static str {
    name_of(normalise_system(hsys))
}

/// Local-frame unit vector of an ecliptic position (lon, lat) for sidereal time armc.
fn local_vector(armc: f64, eps: f64, lon: f64, lat: f64) -> V {
    let cl = cosd(lat);
    let (x, y, z) = (cl * cosd(lon), cl * sind(lon), sind(lat));
    // Ecliptic to equator, then rotate RA by -armc.
    let ye = y * cosd(eps) - z * sind(eps);
    let ze = y * sind(eps) + z * cosd(eps);
    let (ca, sa) = (cosd(armc), sind(armc));
    [x * ca + ye * sa, -x * sa + ye * ca, ze]
}

/// Interpolate a house position from parameter values of the 12 cusps (increasing with house number).
fn interpolate(cusp_params: &[f64], v: f64, period: f64) -> f64 {
    let n = cusp_params.len();
    for k in 0..n {
        let a = cusp_params[k];
        let b = cusp_params[(k + 1) % n];
        let width = (((b - a) % period) + period) % period;
        let off = (((v - a) % period) + period) % period;
        if off < width || (width == 0.0 && off == 0.0) {
            return k as f64 + 1.0 + if width == 0.0 { 0.0 } else { off / width };
        }
    }
    1.0
}

/// True when the body never rises or never sets.
fn circumpolar(v: V, phi: f64) -> bool {
    (tand(phi) * tand(asind(v[2]))).abs() > 1.0
}

/// Hour-angle position in semi-arc units: 0 at upper meridian, 3 at the eastern horizon (Placidus style).
fn semi_arc_position(v: V, phi: f64) -> f64 {
    let dec = asind(v[2]);
    let ha = atan2d(-v[1], v[0]); // west positive
    let sda = semi_arc(dec, phi);
    // East of meridian (ha < 0): houses 10..12 above, 1..3 below.
    if ha <= 0.0 {
        let e = -ha;
        if e <= sda {
            return 10.0 + 3.0 * e / sda;
        }
        return 1.0 + 3.0 * (e - sda) / (180.0 - sda);
    }
    if ha <= sda {
        return 10.0 - 3.0 * ha / sda;
    }
    7.0 - 3.0 * (ha - sda) / (180.0 - sda)
}

/// Angle (degrees, 0..360) of the half circle through N, S and v, measured
/// about the N-S axis from the east point toward the zenith. Cusp circles of
/// Regiomontanus, Campanus and Sunshine all belong to this family.
fn ns_angle(f: &Frame, v: V) -> f64 {
    let zc = v[0] * f.z[0] + v[2] * f.z[2];
    degnorm(atan2d(zc, v[1]))
}

/// Right ascension offset (0..360) where the half circle through N, S and v meets the equator.
fn ns_equator(f: &Frame, v: V) -> f64 {
    let nn = f.n;
    let n: V = [nn[1] * v[2] - nn[2] * v[1], nn[2] * v[0] - nn[0] * v[2], nn[0] * v[1] - nn[1] * v[0]];
    let mut e: V = [n[1], -n[0], 0.0];
    // Pick the half circle that holds v: compare with v's part across the N-S axis.
    let vn = v[0] * nn[0] + v[2] * nn[2];
    let p: V = [v[0] - vn * nn[0], v[1], v[2] - vn * nn[2]];
    if e[0] * p[0] + e[1] * p[1] < 0.0 {
        e = [-e[0], -e[1], 0.0];
    }
    degnorm(atan2d(e[1], e[0]))
}

/// Hour angle (0..360, east positive) where the half circle through N, S and v
/// crosses the parallel of declination dec. NaN when it does not.
fn ns_parallel(f: &Frame, v: V, dec: f64) -> f64 {
    let nn = f.n;
    let vn = v[0] * nn[0] + v[2] * nn[2];
    let mut p: V = [v[0] - vn * nn[0], v[1], v[2] - vn * nn[2]];
    let len = js_hypot(&[p[0], p[1], p[2]]);
    p = [p[0] / len, p[1] / len, p[2] / len];
    // Points N cos t + p sin t, t in [0, 180]; need z = sin(dec).
    let (a, b, k) = (nn[2], p[2], sind(dec));
    let r = js_hypot(&[a, b]);
    if k.abs() > r {
        return f64::NAN;
    }
    let t0 = b.atan2(a) * RAD;
    let dt = (k / r).acos() * RAD;
    // The first of the two candidates that lies in [0, 180].
    let mut found = f64::NAN;
    let mut any = false;
    for t in [t0 - dt, t0 + dt] {
        let t = ((t % 360.0) + 360.0) % 360.0;
        if t <= 180.0 {
            found = t;
            any = true;
            break;
        }
    }
    if !any {
        return f64::NAN;
    }
    let t = found;
    let w: V = [
        nn[0] * cosd(t) + p[0] * sind(t),
        nn[1] * cosd(t) + p[1] * sind(t),
        nn[2] * cosd(t) + p[2] * sind(t),
    ];
    degnorm(atan2d(w[1], w[0]))
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum KochStatus {
    Ok,
    Doubtful,
    Failed,
}

/// Koch position from the object's rising or setting time, in units of a
/// third of the MC's semi-arc. sweph rejects a result that puts the body in
/// the wrong half (east or west of the meridian), and calls it doubtful when
/// the body never rises or sets (semi-arc clamped to 0 or 180).
fn koch_position(v: V, phi: f64, eps: f64, mc: f64) -> (f64, KochStatus) {
    let dec = asind(v[2]);
    let ha = atan2d(-v[1], v[0]);
    let x = tand(phi) * tand(dec);
    let xmc = tand(phi) * tand(lon_to_dec(mc, eps));
    let d = semi_arc(lon_to_dec(mc, eps), phi) / 3.0;
    // The MC never rises: no time scale at all.
    if d == 0.0 {
        return (0.0, KochStatus::Failed);
    }
    let sda = semi_arc(dec, phi);
    let mut pos = if ha <= 0.0 { 1.0 + (-sda - ha) / d } else { 7.0 + (sda - ha) / d };
    pos = ((pos - 1.0) % 12.0 + 12.0) % 12.0 + 1.0;
    let tiny = 1e-9;
    let east_ok = pos >= 10.0 - tiny || pos <= 4.0 + tiny;
    let west_ok = pos >= 4.0 - tiny && pos <= 10.0 + tiny;
    if if ha <= 0.0 { !east_ok } else { !west_ok } {
        return (0.0, KochStatus::Failed);
    }
    (pos, if x.abs() > 1.0 || xmc.abs() > 1.0 { KochStatus::Doubtful } else { KochStatus::Ok })
}

/// Polich-Page position: the body lies on one of the topocentric house
/// circles, the horizon of a place with sidereal time armc - 90 + 30t and
/// pole atan(tan(phi) * (3 - |3 - t|) / 3), t in [0, 6]. Find t.
fn polich_page_position(v: V, phi: f64) -> f64 {
    let g = |t: f64| -> f64 {
        let o = -90.0 + 30.0 * t;
        let p = atand(tand(phi) * (3.0 - (3.0 - t).abs()) / 3.0);
        v[0] * cosd(p) * cosd(o) + v[1] * cosd(p) * sind(o) + v[2] * sind(p)
    };
    let mut roots: Vec<f64> = Vec::new();
    let n = 600;
    for i in 0..n {
        let mut a = 6.0 * i as f64 / n as f64;
        let mut b = 6.0 * (i + 1) as f64 / n as f64;
        let mut ga = g(a);
        let gb = g(b);
        if ga == 0.0 {
            roots.push(a);
            continue;
        }
        if ga * gb > 0.0 {
            continue;
        }
        for _ in 0..80 {
            let m = (a + b) / 2.0;
            let gm = g(m);
            if ga * gm <= 0.0 {
                b = m;
            } else {
                a = m;
                ga = gm;
            }
        }
        roots.push((a + b) / 2.0);
    }
    // Near the lower meridian a circumpolar body can sit on several circles;
    // the first one found matches sweph most of the time.
    let t = roots.first().copied().unwrap_or(0.0);
    if v[1] > 0.0 { 10.0 + t } else { 16.0 + t }
}

/// Krusinski: where the hour circle of v meets the circle through ascendant and zenith.
fn krusinski_angle(f: &Frame, a_vec: V, v: V) -> f64 {
    let z = f.z;
    let m: V = [-v[1], v[0], 0.0]; // pole x v
    let k: V = [
        a_vec[1] * z[2] - a_vec[2] * z[1],
        a_vec[2] * z[0] - a_vec[0] * z[2],
        a_vec[0] * z[1] - a_vec[1] * z[0],
    ];
    let mut u: V = [m[1] * k[2] - m[2] * k[1], m[2] * k[0] - m[0] * k[2], m[0] * k[1] - m[1] * k[0]];
    if u[0] * v[0] + u[1] * v[1] < 0.0 {
        u = [-u[0], -u[1], -u[2]];
    }
    let a = atan2d(
        u[0] * z[0] + u[1] * z[1] + u[2] * z[2],
        u[0] * a_vec[0] + u[1] * a_vec[1] + u[2] * a_vec[2],
    );
    degnorm(-a)
}

/// One milliarcsecond. For the ecliptic systems below sweph places the body
/// this much further along, so a body exactly on a cusp counts as inside the
/// next house (found by probing).
const NUDGE: f64 = 1.0 / 3600000.0;
fn nudged(sys: char) -> bool {
    matches!(sys, 'A' | 'E' | 'D' | 'V' | 'O' | 'S')
}

/// Result of `house_position`: the house position, and a warning or error text.
#[derive(Debug, Clone, PartialEq)]
pub struct HousePosition {
    pub error: String,
    pub data: f64,
}

pub fn house_position(hsys_in: &str, armc: f64, phi: f64, eps: f64, lon_in: f64, lat: f64) -> HousePosition {
    let sys = normalise_system(hsys_in);
    let lon = if nudged(sys) { lon_in + NUDGE } else { lon_in };
    let f = Frame::new(armc, phi, eps);
    let v = local_vector(armc, eps, lon, lat);
    let r = cusps(sys, armc, phi, eps, 0.0);
    let c: Vec<f64> = r.cusps[1..13].to_vec();
    let cv: Vec<V> = c.iter().map(|&x| local_vector(armc, eps, x, 0.0)).collect();
    let mut error = String::new();
    let mut pos: f64;
    match sys {
        'A' | 'E' | 'D' | 'N' | 'V' | 'W' => {
            pos = 1.0 + degnorm(lon - c[0]) / 30.0;
        }
        'L' | 'Q' => {
            error = format!("swe_house_pos(): using simplified algorithm for system {sys}\n");
            pos = interpolate(&c, lon, 360.0);
        }
        'S' => {
            // Sripati: the Porphyry position moved half a house; sweph folds
            // everything past 12 back to exactly 1.
            let o = interpolate(&porphyry(r.asc, ra_to_lon(armc, eps))[1..13], lon, 360.0) + 0.5;
            pos = if o > 12.0 { 1.0 } else { o };
        }
        'M' => {
            let params: Vec<f64> = c.iter().map(|&x| ra_to_lon(x, eps)).collect();
            pos = interpolate(&params, ra_to_lon(lon, eps), 360.0);
        }
        'X' | 'F' | 'B' => {
            let ra = |w: V| degnorm(atan2d(w[1], w[0]));
            let params: Vec<f64> = cv.iter().map(|&w| ra(w)).collect();
            pos = interpolate(&params, ra(v), 360.0);
        }
        'H' => {
            // Azimuth from the south point toward the east, 30 degrees per house,
            // in both hemispheres (unlike the cusps).
            pos = 10.0 + degnorm(atan2d(v[1], v[0] * sind(phi) - v[2] * cosd(phi))) / 30.0;
        }
        'C' => {
            let par = |w: V| degnorm(-ns_angle(&f, w));
            let params: Vec<f64> = cv.iter().map(|&w| par(w)).collect();
            pos = interpolate(&params, par(v), 360.0);
        }
        'J' => {
            return HousePosition {
                error: "open-ephemeris: house_pos for Savard-A (J) is not implemented".to_string(),
                data: 0.0,
            };
        }
        'R' => {
            let params: Vec<f64> = cv.iter().map(|&w| ns_equator(&f, w)).collect();
            pos = interpolate(&params, ns_equator(&f, v), 360.0);
        }
        'I' | 'i' => {
            // Measured on the Sun's parallel, with the declination of the last
            // Sunshine house call (sweph keeps it as global state).
            let dec = LAST_SUNSHINE_DEC.with(|d| d.get());
            let params: Vec<f64> = cusps('I', armc, phi, eps, dec).cusps[1..13]
                .iter()
                .map(|&x| ns_parallel(&f, local_vector(armc, eps, x, 0.0), dec))
                .collect();
            pos = interpolate(&params, ns_parallel(&f, v, dec), 360.0);
        }
        'Y' => {
            let dec = lon_to_dec(r.asc, eps);
            let params: Vec<f64> = cv.iter().map(|&w| ns_parallel(&f, w, dec)).collect();
            pos = interpolate(&params, ns_parallel(&f, v, dec), 360.0);
        }
        'U' => {
            let a_vec = local_vector(armc, eps, r.asc, 0.0);
            let params: Vec<f64> = cv.iter().map(|&w| krusinski_angle(&f, a_vec, w)).collect();
            pos = interpolate(&params, krusinski_angle(&f, a_vec, v), 360.0);
        }
        'K' => {
            let (kpos, status) = koch_position(v, phi, eps, ra_to_lon(armc, eps));
            if status == KochStatus::Failed {
                return HousePosition {
                    error: "Koch house position failed in circumpolar area".to_string(),
                    data: 0.0,
                };
            }
            if status == KochStatus::Doubtful {
                error = "Koch house position, doubtful result in circumpolar area".to_string();
            }
            pos = kpos;
        }
        'P' => {
            pos = semi_arc_position(v, phi);
            if circumpolar(v, phi) {
                error = "Otto Ludwig procedure within circumpolar regions.".to_string();
            }
        }
        'T' => {
            pos = polich_page_position(v, phi);
        }
        'G' => {
            // Sectors run clockwise: 3 per Placidus house, sector 10 at the MC.
            let g = 40.0 - 3.0 * semi_arc_position(v, phi);
            if circumpolar(v, phi) {
                error = "Otto Ludwig procedure within circumpolar regions.".to_string();
            }
            return HousePosition { error, data: ((g - 1.0) % 36.0 + 36.0) % 36.0 + 1.0 };
        }
        _ => {
            pos = interpolate(&c, lon, 360.0);
        }
    }
    pos = ((pos - 1.0) % 12.0 + 12.0) % 12.0 + 1.0;
    HousePosition { error, data: pos }
}
