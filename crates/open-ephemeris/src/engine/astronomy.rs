// Ported from Astronomy Engine 2.1.19, the JavaScript version
// (node_modules/astronomy-engine/astronomy.js). Only the parts open-ephemeris
// calls are here. The original notice follows.
//
//     Astronomy library for JavaScript (browser and Node.js).
//     https://github.com/cosinekitty/astronomy
//
//     MIT License
//
//     Copyright (c) 2019-2023 Don Cross <cosinekitty@gmail.com>
//
//     Permission is hereby granted, free of charge, to any person obtaining a copy
//     of this software and associated documentation files (the "Software"), to deal
//     in the Software without restriction, including without limitation the rights
//     to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
//     copies of the Software, and to permit persons to whom the Software is
//     furnished to do so, subject to the following conditions:
//
//     The above copyright notice and this permission notice shall be included in all
//     copies or substantial portions of the Software.
//
//     THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//     IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//     FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//     AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//     LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//     OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//     SOFTWARE.

//! Engine backed by a port of Astronomy Engine (MIT, https://github.com/cosinekitty/astronomy).
//!
//! Pure Rust, no data files. Accuracy is a few arcseconds for the Sun and
//! Moon and 10-20 arcseconds for the planets (truncated VSOP87).
//!
//! The TypeScript library calls four functions of the npm package
//! `astronomy-engine`: `HelioState`, `BaryState(Sun)`, `GeoMoonState` and
//! `ObserverState`. This file ports those and everything they reach, with the
//! same order of floating-point operations. The function names in the comments
//! are the names in astronomy.js.
//!
//! Astronomy Engine's EQJ frame is the J2000 mean equator. The 0.02" frame bias
//! to the ICRS is below this engine's accuracy, so it is ignored.

mod data;

use std::cell::{Cell, RefCell};
use std::f64::consts::PI;
use std::rc::Rc;

use crate::engine::{EngineBody, EphemerisEngine, StateVector, ZERO_STATE};
use crate::math::{Vec3, J2000};
use crate::time::deltat;

// --- constants ---------------------------------------------------------------

/// The number of kilometers per astronomical unit.
const KM_PER_AU: f64 = 1.4959787069098932e+8;
/// The factor to convert degrees to radians = pi/180.
const DEG2RAD: f64 = 0.017453292519943296;
const PI2: f64 = 2.0 * PI;
/// Arcseconds per radian.
const ARC: f64 = 3600.0 * (180.0 / PI);
const ASEC2RAD: f64 = 4.848136811095359935899141e-6;
/// Arcseconds per 180 degrees (or pi radians).
const ASEC180: f64 = 180.0 * 60.0 * 60.0;
/// Arcseconds per 360 degrees (or 2*pi radians).
const ASEC360: f64 = 2.0 * ASEC180;
const ANGVEL: f64 = 7.2921150e-5;
const EARTH_FLATTENING: f64 = 0.996647180302104;
const EARTH_FLATTENING_SQUARED: f64 = EARTH_FLATTENING * EARTH_FLATTENING;
const EARTH_EQUATORIAL_RADIUS_KM: f64 = 6378.1366;
const EARTH_EQUATORIAL_RADIUS_AU: f64 = EARTH_EQUATORIAL_RADIUS_KM / KM_PER_AU;

// Masses of the Sun and outer planets, used for:
// (1) Calculating the Solar System Barycenter
// (2) Integrating the movement of Pluto
//
// https://web.archive.org/web/20120220062549/http://iau-comm4.jpl.nasa.gov/de405iom/de405iom.pdf
//
// Page 10 in the above document describes the constants used in the DE405 ephemeris.
// The following are G*M values (gravity constant * mass) in [au^3 / day^2].
// This side-steps issues of not knowing the exact values of G and masses M[i];
// the products GM[i] are known extremely accurately.
const SUN_GM: f64 = 0.2959122082855911e-03;
const JUPITER_GM: f64 = 0.2825345909524226e-06;
const SATURN_GM: f64 = 0.8459715185680659e-07;
const URANUS_GM: f64 = 0.1292024916781969e-07;
const NEPTUNE_GM: f64 = 0.1524358900784276e-07;

fn frac(x: f64) -> f64 {
    x - x.floor()
}

// --- time --------------------------------------------------------------------

/// Delta T in seconds for a UT in days since J2000. The TypeScript library
/// replaces Astronomy Engine's own formula with this
/// (`AE.SetDeltaTFunction` in src/engine/index.ts).
fn delta_t(ut: f64) -> f64 {
    deltat(ut + J2000) * 86400.0
}

/// `TerrestrialTime`.
fn terrestrial_time(ut: f64) -> f64 {
    ut + delta_t(ut) / 86400.0
}

/// Most steps `from_terrestrial_time` takes. See there.
const MAX_TT_ITERATIONS: usize = 100;

/// `AstroTime`: a moment as UT and TT, both in days since J2000.
#[derive(Debug, Clone, Copy, PartialEq)]
struct AstroTime {
    ut: f64,
    tt: f64,
}

impl AstroTime {
    fn new(ut: f64) -> Self {
        AstroTime { ut, tt: terrestrial_time(ut) }
    }

    /// `AstroTime.FromTerrestrialTime`: find the UT whose TT is `tt`.
    ///
    /// astronomy.js throws for a `tt` that is not finite. Here the result is
    /// a time of NaN, and the entry points turn that into a state of NaN.
    ///
    /// The JS loop ends only on `abs(err) < 1e-12` and has no limit. For some
    /// times it never ends: the estimate flips for ever between two UT values
    /// one unit in the last place apart, neither of which gives `tt` exactly
    /// (for example tt = J2000 + 584032.721903291, and any tt near 1e12).
    /// The TypeScript library hangs there. This port stops after
    /// `MAX_TT_ITERATIONS` steps and returns the current estimate, which is
    /// then within one such unit of the answer. Where the JS loop ends it
    /// needs at most 3 steps inside the engine's range (4 out to 1e9 days),
    /// so the limit changes no result that JS can produce.
    fn from_terrestrial_time(tt: f64) -> Self {
        if !tt.is_finite() {
            return AstroTime { ut: f64::NAN, tt: f64::NAN };
        }
        let mut time = AstroTime::new(tt);
        for _ in 0..MAX_TT_ITERATIONS {
            let err = tt - time.tt;
            // A NaN Delta T would never pass the test, so stop on NaN too.
            if err.abs() < 1.0e-12 || err.is_nan() {
                return time;
            }
            time = time.add_days(err);
        }
        time
    }

    /// `AddDays`.
    // This is slightly wrong, but the error is tiny.
    // We really should be adding to TT, not to UT.
    fn add_days(self, days: f64) -> Self {
        AstroTime::new(self.ut + days)
    }
}

/// The time object the TypeScript adapter builds for a TT Julian day, or
/// `None` when the time is not a number.
fn time_of(tt: f64) -> Option<AstroTime> {
    let time = AstroTime::from_terrestrial_time(tt - J2000);
    if time.tt.is_nan() {
        return None;
    }
    Some(time)
}

/// The result for a time that is not a number.
const NAN_STATE: StateVector = StateVector { pos: [f64::NAN; 3], vel: [f64::NAN; 3] };

// --- nutation and obliquity --------------------------------------------------

/// `iau2000b`: nutation in longitude and obliquity, arcseconds.
fn iau2000b(time: AstroTime) -> (f64, f64) {
    fn modulo(x: f64) -> f64 {
        (x % ASEC360) * ASEC2RAD
    }
    let t = time.tt / 36525.0;
    let elp = modulo(1287104.79305 + t * 129596581.0481);
    let f = modulo(335779.526232 + t * 1739527262.8478);
    let d = modulo(1072260.70369 + t * 1602961601.2090);
    let om = modulo(450160.398036 - t * 6962890.5431);
    let mut sarg = om.sin();
    let mut carg = om.cos();
    let mut dp = (-172064161.0 - 174666.0 * t) * sarg + 33386.0 * carg;
    let mut de = (92052331.0 + 9086.0 * t) * carg + 15377.0 * sarg;
    let mut arg = 2.0 * (f - d + om);
    sarg = arg.sin();
    carg = arg.cos();
    dp += (-13170906.0 - 1675.0 * t) * sarg - 13696.0 * carg;
    de += (5730336.0 - 3015.0 * t) * carg - 4587.0 * sarg;
    arg = 2.0 * (f + om);
    sarg = arg.sin();
    carg = arg.cos();
    dp += (-2276413.0 - 234.0 * t) * sarg + 2796.0 * carg;
    de += (978459.0 - 485.0 * t) * carg + 1374.0 * sarg;
    arg = 2.0 * om;
    sarg = arg.sin();
    carg = arg.cos();
    dp += (2074554.0 + 207.0 * t) * sarg - 698.0 * carg;
    de += (-897492.0 + 470.0 * t) * carg - 291.0 * sarg;
    sarg = elp.sin();
    carg = elp.cos();
    dp += (1475877.0 - 3633.0 * t) * sarg + 11817.0 * carg;
    de += (73871.0 - 184.0 * t) * carg - 1924.0 * sarg;
    (-0.000135 + (dp * 1.0e-7), 0.000388 + (de * 1.0e-7))
}

/// `mean_obliq`: mean obliquity of the ecliptic, degrees.
fn mean_obliq(time: AstroTime) -> f64 {
    let t = time.tt / 36525.0;
    let asec = ((((-0.0000000434 * t - 0.000000576) * t + 0.00200340) * t - 0.0001831) * t - 46.836769) * t
        + 84381.406;
    asec / 3600.0
}

/// What `e_tilt` returns.
#[derive(Debug, Clone, Copy)]
struct EarthTilt {
    tt: f64,
    dpsi: f64,
    ee: f64,
    mobl: f64,
    tobl: f64,
}

thread_local! {
    /// `cache_e_tilt`. astronomy.js reuses the last result for any time within
    /// 1e-6 days of it, so this cache changes results and has to be kept.
    static CACHE_E_TILT: Cell<Option<EarthTilt>> = const { Cell::new(None) };
    /// `sidereal_time_cache`: (tt, sidereal hours) of the last call.
    static SIDEREAL_TIME_CACHE: Cell<Option<(f64, f64)>> = const { Cell::new(None) };
    /// `pluto_cache`: one entry per segment of the Pluto state table.
    static PLUTO_CACHE: RefCell<Vec<Option<Rc<Vec<BodyGravCalc>>>>> = const { RefCell::new(Vec::new()) };
}

/// `e_tilt`.
fn e_tilt(time: AstroTime) -> EarthTilt {
    if let Some(c) = CACHE_E_TILT.with(|c| c.get()) {
        if !((c.tt - time.tt).abs() > 1.0e-6) {
            return c;
        }
    }
    let (dpsi, deps) = iau2000b(time);
    let mean_ob = mean_obliq(time);
    let true_ob = mean_ob + (deps / 3600.0);
    let tilt = EarthTilt {
        tt: time.tt,
        dpsi,
        ee: dpsi * (mean_ob * DEG2RAD).cos() / 15.0,
        mobl: mean_ob,
        tobl: true_ob,
    };
    CACHE_E_TILT.with(|c| c.set(Some(tilt)));
    tilt
}

/// `obl_ecl2equ_vec`.
fn obl_ecl2equ_vec(obl_degrees: f64, pos: Vec3) -> Vec3 {
    let obl = obl_degrees * DEG2RAD;
    let cos_obl = obl.cos();
    let sin_obl = obl.sin();
    [pos[0], pos[1] * cos_obl - pos[2] * sin_obl, pos[1] * sin_obl + pos[2] * cos_obl]
}

/// `ecl2equ_vec`.
fn ecl2equ_vec(time: AstroTime, pos: Vec3) -> Vec3 {
    obl_ecl2equ_vec(mean_obliq(time), pos)
}

// --- the Moon ----------------------------------------------------------------

/// What `CalcMoon` returns: geocentric ecliptic longitude and latitude of date
/// (radians) and distance (AU).
struct MoonResult {
    geo_eclip_lon: f64,
    geo_eclip_lat: f64,
    distance_au: f64,
}

/// `AddThe`: cosine and sine of the sum of two angles.
fn add_the(c1: f64, s1: f64, c2: f64, s2: f64) -> (f64, f64) {
    (c1 * c2 - s1 * s2, s1 * c2 + c1 * s2)
}

/// `Sine`.
fn sine(phi: f64) -> f64 {
    (PI2 * phi).sin()
}

/// Cosines and sines of the multiples -6..6 of the four arguments (1..4) of
/// `CalcMoon`. Index `[multiple + 6][argument]`.
struct MoonTrig {
    co: [[f64; 5]; 13],
    si: [[f64; 5]; 13],
}

impl MoonTrig {
    fn co(&self, x: i32, y: usize) -> f64 {
        self.co[(x + 6) as usize][y]
    }
    fn si(&self, x: i32, y: usize) -> f64 {
        self.si[(x + 6) as usize][y]
    }
    fn set_co(&mut self, x: i32, y: usize, v: f64) {
        self.co[(x + 6) as usize][y] = v;
    }
    fn set_si(&mut self, x: i32, y: usize, v: f64) {
        self.si[(x + 6) as usize][y] = v;
    }

    /// `Term`: cosine (x) and sine (y) of p*L + q*LS + r*F + s*D.
    fn term(&self, pqrs: [i32; 4]) -> (f64, f64) {
        let mut result = (1.0, 0.0);
        for k in 1..=4 {
            let m = pqrs[k - 1];
            if m != 0 {
                result = add_the(result.0, result.1, self.co(m, k), self.si(m, k));
            }
        }
        result
    }
}

/// `CalcMoon`.
fn calc_moon(time: AstroTime) -> MoonResult {
    let t = time.tt / 36525.0;
    let mut trig = MoonTrig { co: [[0.0; 5]; 13], si: [[0.0; 5]; 13] };
    let t2 = t * t;
    let mut dlam = 0.0;
    let mut ds = 0.0;
    let mut gam1c = 0.0;
    let mut sinpi = 3422.7000;
    let s1 = sine(0.19833 + 0.05611 * t);
    let s2 = sine(0.27869 + 0.04508 * t);
    let s3 = sine(0.16827 - 0.36903 * t);
    let s4 = sine(0.34734 - 5.37261 * t);
    let s5 = sine(0.10498 - 5.37899 * t);
    let s6 = sine(0.42681 - 0.41855 * t);
    let s7 = sine(0.14943 - 5.37511 * t);
    let dl0 = 0.84 * s1 + 0.31 * s2 + 14.27 * s3 + 7.26 * s4 + 0.28 * s5 + 0.24 * s6;
    let dl = 2.94 * s1 + 0.31 * s2 + 14.27 * s3 + 9.34 * s4 + 1.12 * s5 + 0.83 * s6;
    let dls = -6.40 * s1 - 1.89 * s6;
    let df = 0.21 * s1 + 0.31 * s2 + 14.27 * s3 - 88.70 * s4 - 15.30 * s5 + 0.24 * s6 - 1.86 * s7;
    let dd = dl0 - dls;
    let dgam = -3332e-9 * sine(0.59734 - 5.37261 * t)
        - 539e-9 * sine(0.35498 - 5.37899 * t)
        - 64e-9 * sine(0.39943 - 5.37511 * t);
    let l0 = PI2 * frac(0.60643382 + 1336.85522467 * t - 0.00000313 * t2) + dl0 / ARC;
    let l = PI2 * frac(0.37489701 + 1325.55240982 * t + 0.00002565 * t2) + dl / ARC;
    let ls = PI2 * frac(0.99312619 + 99.99735956 * t - 0.00000044 * t2) + dls / ARC;
    let f = PI2 * frac(0.25909118 + 1342.22782980 * t - 0.00000892 * t2) + df / ARC;
    let d = PI2 * frac(0.82736186 + 1236.85308708 * t - 0.00000397 * t2) + dd / ARC;
    for i in 1..=4usize {
        let (arg, max, fac) = match i {
            1 => (l, 4, 1.000002208),
            2 => (ls, 3, 0.997504612 - 0.002495388 * t),
            3 => (f, 4, 1.000002708 + 139.978 * dgam),
            _ => (d, 6, 1.0),
        };
        trig.set_co(0, i, 1.0);
        trig.set_co(1, i, arg.cos() * fac);
        trig.set_si(0, i, 0.0);
        trig.set_si(1, i, arg.sin() * fac);
        for j in 2..=max {
            let (c, s) = add_the(trig.co(j - 1, i), trig.si(j - 1, i), trig.co(1, i), trig.si(1, i));
            trig.set_co(j, i, c);
            trig.set_si(j, i, s);
        }
        for j in 1..=max {
            trig.set_co(-j, i, trig.co(j, i));
            trig.set_si(-j, i, -trig.si(j, i));
        }
    }
    // `AddSol`.
    for &(coeffl, coeffs, coeffg, coeffp, pqrs) in data::MOON_ADDSOL.iter() {
        let (x, y) = trig.term(pqrs);
        dlam += coeffl * y;
        ds += coeffs * y;
        gam1c += coeffg * x;
        sinpi += coeffp * x;
    }
    // `ADDN`.
    let mut n = 0.0;
    for &(coeffn, pqrs) in data::MOON_ADDN.iter() {
        n += coeffn * trig.term(pqrs).1;
    }
    dlam += 0.82 * sine(0.7736 - 62.5512 * t)
        + 0.31 * sine(0.0466 - 125.1025 * t)
        + 0.35 * sine(0.5785 - 25.1042 * t)
        + 0.66 * sine(0.4591 + 1335.8075 * t)
        + 0.64 * sine(0.3130 - 91.5680 * t)
        + 1.14 * sine(0.1480 + 1331.2898 * t)
        + 0.21 * sine(0.5918 + 1056.5859 * t)
        + 0.44 * sine(0.5784 + 1322.8595 * t)
        + 0.24 * sine(0.2275 - 5.7374 * t)
        + 0.28 * sine(0.2965 + 2.6929 * t)
        + 0.33 * sine(0.3132 + 6.3368 * t);
    let s = f + ds / ARC;
    let lat_seconds =
        (1.000002708 + 139.978 * dgam) * (18518.511 + 1.189 + gam1c) * s.sin() - 6.24 * (3.0 * s).sin() + n;
    MoonResult {
        geo_eclip_lon: PI2 * frac((l0 + dlam / ARC) / PI2),
        geo_eclip_lat: (PI / (180.0 * 3600.0)) * lat_seconds,
        distance_au: (ARC * EARTH_EQUATORIAL_RADIUS_AU) / (0.999953253 * sinpi),
    }
}

// --- precession, nutation, sidereal time -------------------------------------

/// `rotate`. The matrix is stored as astronomy.js stores it: `rot[column][row]`.
fn rotate(rot: &[[f64; 3]; 3], vec: Vec3) -> Vec3 {
    [
        rot[0][0] * vec[0] + rot[1][0] * vec[1] + rot[2][0] * vec[2],
        rot[0][1] * vec[0] + rot[1][1] * vec[1] + rot[2][1] * vec[2],
        rot[0][2] * vec[0] + rot[1][2] * vec[1] + rot[2][2] * vec[2],
    ]
}

/// `RotateState`.
fn rotate_state(rot: &[[f64; 3]; 3], state: StateVector) -> StateVector {
    StateVector { pos: rotate(rot, state.pos), vel: rotate(rot, state.vel) }
}

/// `precession_rot` for the direction `PrecessDirection.Into2000`: the
/// rotation from the mean equator of date to J2000. The other direction is
/// never used here.
fn precession_rot_into2000(time: AstroTime) -> [[f64; 3]; 3] {
    let t = time.tt / 36525.0;
    let mut eps0 = 84381.406;
    let mut psia = ((((-0.0000000951 * t + 0.000132851) * t - 0.00114045) * t - 1.0790069) * t + 5038.481507) * t;
    let mut omegaa =
        ((((0.0000003337 * t - 0.000000467) * t - 0.00772503) * t + 0.0512623) * t - 0.025754) * t + eps0;
    let mut chia = ((((-0.0000000560 * t + 0.000170663) * t - 0.00121197) * t - 2.3814292) * t + 10.556403) * t;
    eps0 *= ASEC2RAD;
    psia *= ASEC2RAD;
    omegaa *= ASEC2RAD;
    chia *= ASEC2RAD;
    let sa = eps0.sin();
    let ca = eps0.cos();
    let sb = (-psia).sin();
    let cb = (-psia).cos();
    let sc = (-omegaa).sin();
    let cc = (-omegaa).cos();
    let sd = chia.sin();
    let cd = chia.cos();
    let xx = cd * cb - sb * sd * cc;
    let yx = cd * sb * ca + sd * cc * cb * ca - sa * sd * sc;
    let zx = cd * sb * sa + sd * cc * cb * sa + ca * sd * sc;
    let xy = -sd * cb - sb * cd * cc;
    let yy = -sd * sb * ca + cd * cc * cb * ca - sa * cd * sc;
    let zy = -sd * sb * sa + cd * cc * cb * sa + ca * cd * sc;
    let xz = sb * sc;
    let yz = -sc * cb * ca - sa * cc;
    let zz = -sc * cb * sa + cc * ca;
    // Perform rotation from epoch to J2000.0.
    [[xx, yx, zx], [xy, yy, zy], [xz, yz, zz]]
}

/// `nutation_rot` for the direction `PrecessDirection.Into2000`: the rotation
/// from the true equator of date to the mean equator of date.
fn nutation_rot_into2000(time: AstroTime) -> [[f64; 3]; 3] {
    let tilt = e_tilt(time);
    let oblm = tilt.mobl * DEG2RAD;
    let oblt = tilt.tobl * DEG2RAD;
    let psi = tilt.dpsi * ASEC2RAD;
    let cobm = oblm.cos();
    let sobm = oblm.sin();
    let cobt = oblt.cos();
    let sobt = oblt.sin();
    let cpsi = psi.cos();
    let spsi = psi.sin();
    let xx = cpsi;
    let yx = -spsi * cobm;
    let zx = -spsi * sobm;
    let xy = spsi * cobt;
    let yy = cpsi * cobm * cobt + sobm * sobt;
    let zy = cpsi * sobm * cobt - cobm * sobt;
    let xz = spsi * sobt;
    let yz = cpsi * cobm * sobt - sobm * cobt;
    let zz = cpsi * sobm * sobt + cobm * cobt;
    // convert of-date to J2000
    [[xx, yx, zx], [xy, yy, zy], [xz, yz, zz]]
}

/// `gyration_posvel` for `PrecessDirection.Into2000`.
// Combine nutation and precession into a single operation I call "gyration".
fn gyration_posvel_into2000(state: StateVector, time: AstroTime) -> StateVector {
    let nutated = rotate_state(&nutation_rot_into2000(time), state);
    rotate_state(&precession_rot_into2000(time), nutated)
}

/// `era`: Earth rotation angle, degrees.
fn era(time: AstroTime) -> f64 {
    let thet1 = 0.7790572732640 + 0.00273781191135448 * time.ut;
    let thet3 = time.ut % 1.0;
    let mut theta = 360.0 * ((thet1 + thet3) % 1.0);
    if theta < 0.0 {
        theta += 360.0;
    }
    theta
}

/// `sidereal_time`: Greenwich apparent sidereal time, hours in [0, 24).
fn sidereal_time(time: AstroTime) -> f64 {
    if let Some((tt, st)) = SIDEREAL_TIME_CACHE.with(|c| c.get()) {
        if tt == time.tt {
            return st;
        }
    }
    let t = time.tt / 36525.0;
    let eqeq = 15.0 * e_tilt(time).ee;
    let theta = era(time);
    let st = eqeq
        + 0.014506
        + ((((-0.0000000368 * t - 0.000029956) * t - 0.00000044) * t + 1.3915817) * t + 4612.156534) * t;
    let mut gst = ((st / 3600.0 + theta) % 360.0) / 15.0;
    if gst < 0.0 {
        gst += 24.0;
    }
    SIDEREAL_TIME_CACHE.with(|c| c.set(Some((time.tt, gst))));
    gst
}

/// `terra`: position (AU) and velocity (AU/day) of an observer in the
/// equator of date, from the sidereal time `st` in hours.
fn terra(latitude: f64, longitude: f64, height: f64, st: f64) -> StateVector {
    let phi = latitude * DEG2RAD;
    let sinphi = phi.sin();
    let cosphi = phi.cos();
    let c = 1.0 / cosphi.hypot(EARTH_FLATTENING * sinphi);
    let s = EARTH_FLATTENING_SQUARED * c;
    let ht_km = height / 1000.0;
    let ach = EARTH_EQUATORIAL_RADIUS_KM * c + ht_km;
    let ash = EARTH_EQUATORIAL_RADIUS_KM * s + ht_km;
    let stlocl = (15.0 * st + longitude) * DEG2RAD;
    let sinst = stlocl.sin();
    let cosst = stlocl.cos();
    StateVector {
        pos: [ach * cosphi * cosst / KM_PER_AU, ach * cosphi * sinst / KM_PER_AU, ash * sinphi / KM_PER_AU],
        vel: [
            -ANGVEL * ach * cosphi * sinst * 86400.0 / KM_PER_AU,
            ANGVEL * ach * cosphi * cosst * 86400.0 / KM_PER_AU,
            0.0,
        ],
    }
}

/// `ObserverState` with `ofdate` false.
fn observer_state_at(time: AstroTime, latitude: f64, longitude: f64, height: f64) -> StateVector {
    let gast = sidereal_time(time);
    let svec = terra(latitude, longitude, height, gast);
    gyration_posvel_into2000(svec, time)
}

/// `GeoMoon`: geocentric Moon, J2000 mean equator, AU.
fn geo_moon(time: AstroTime) -> Vec3 {
    let moon = calc_moon(time);
    // Convert geocentric ecliptic spherical coords to cartesian coords.
    let dist_cos_lat = moon.distance_au * moon.geo_eclip_lat.cos();
    let gepos = [
        dist_cos_lat * moon.geo_eclip_lon.cos(),
        dist_cos_lat * moon.geo_eclip_lon.sin(),
        moon.distance_au * moon.geo_eclip_lat.sin(),
    ];
    // Convert ecliptic coordinates to equatorial coordinates, both in mean equinox of date.
    let mpos1 = ecl2equ_vec(time, gepos);
    // Convert from mean equinox of date to J2000...
    rotate(&precession_rot_into2000(time), mpos1)
}

/// `GeoMoonState`.
// This is a hack, because trying to figure out how to derive a time
// derivative for CalcMoon() would be extremely painful!
// Calculate just before and just after the given time.
// Average to find position, subtract to find velocity.
fn geo_moon_state(time: AstroTime) -> StateVector {
    let dt = 1.0e-5; // 0.864 seconds
    let t1 = time.add_days(-dt);
    let t2 = time.add_days(dt);
    let r1 = geo_moon(t1);
    let r2 = geo_moon(t2);
    StateVector {
        pos: [(r1[0] + r2[0]) / 2.0, (r1[1] + r2[1]) / 2.0, (r1[2] + r2[2]) / 2.0],
        vel: [(r2[0] - r1[0]) / (2.0 * dt), (r2[1] - r1[1]) / (2.0 * dt), (r2[2] - r1[2]) / (2.0 * dt)],
    }
}

// --- VSOP87 ------------------------------------------------------------------

/// One coordinate of a VSOP model: a list of series, one per power of t.
type VsopFormula = &'static [&'static [[f64; 3]]];
/// A VSOP model: longitude, latitude, radius.
type VsopModel = [VsopFormula; 3];

/// The planets of the `vsop` table.
#[derive(Debug, Clone, Copy, PartialEq)]
enum VsopBody {
    Mercury,
    Venus,
    Earth,
    Mars,
    Jupiter,
    Saturn,
    Uranus,
    Neptune,
}

fn vsop_model(body: VsopBody) -> VsopModel {
    match body {
        VsopBody::Mercury => [data::VSOP_MERCURY_LON, data::VSOP_MERCURY_LAT, data::VSOP_MERCURY_RAD],
        VsopBody::Venus => [data::VSOP_VENUS_LON, data::VSOP_VENUS_LAT, data::VSOP_VENUS_RAD],
        VsopBody::Earth => [data::VSOP_EARTH_LON, data::VSOP_EARTH_LAT, data::VSOP_EARTH_RAD],
        VsopBody::Mars => [data::VSOP_MARS_LON, data::VSOP_MARS_LAT, data::VSOP_MARS_RAD],
        VsopBody::Jupiter => [data::VSOP_JUPITER_LON, data::VSOP_JUPITER_LAT, data::VSOP_JUPITER_RAD],
        VsopBody::Saturn => [data::VSOP_SATURN_LON, data::VSOP_SATURN_LAT, data::VSOP_SATURN_RAD],
        VsopBody::Uranus => [data::VSOP_URANUS_LON, data::VSOP_URANUS_LAT, data::VSOP_URANUS_RAD],
        VsopBody::Neptune => [data::VSOP_NEPTUNE_LON, data::VSOP_NEPTUNE_LAT, data::VSOP_NEPTUNE_RAD],
    }
}

/// `VsopFormula`.
fn vsop_formula(formula: VsopFormula, t: f64, clamp_angle: bool) -> f64 {
    let mut tpower = 1.0;
    let mut coord = 0.0;
    for series in formula {
        let mut sum = 0.0;
        for &[ampl, phas, freq] in series.iter() {
            sum += ampl * (phas + (t * freq)).cos();
        }
        let mut incr = tpower * sum;
        if clamp_angle {
            incr %= PI2; // improve precision for longitudes: they can be hundreds of radians
        }
        coord += incr;
        tpower *= t;
    }
    coord
}

/// `VsopDeriv`.
fn vsop_deriv(formula: VsopFormula, t: f64) -> f64 {
    let mut tpower = 1.0; // t^s
    let mut dpower = 0.0; // t^(s-1)
    let mut deriv = 0.0;
    let mut s = 0.0;
    for series in formula {
        let mut sin_sum = 0.0;
        let mut cos_sum = 0.0;
        for &[ampl, phas, freq] in series.iter() {
            let angle = phas + (t * freq);
            sin_sum += ampl * freq * angle.sin();
            if s > 0.0 {
                cos_sum += ampl * angle.cos();
            }
        }
        deriv += (s * dpower * cos_sum) - (tpower * sin_sum);
        dpower = tpower;
        tpower *= t;
        s += 1.0;
    }
    deriv
}

const DAYS_PER_MILLENNIUM: f64 = 365250.0;
const LON_INDEX: usize = 0;
const LAT_INDEX: usize = 1;
const RAD_INDEX: usize = 2;

/// `VsopRotate`.
// Convert ecliptic cartesian coordinates to equatorial cartesian coordinates.
fn vsop_rotate(eclip: Vec3) -> Vec3 {
    [
        eclip[0] + 0.000000440360 * eclip[1] - 0.000000190919 * eclip[2],
        -0.000000479966 * eclip[0] + 0.917482137087 * eclip[1] - 0.397776982902 * eclip[2],
        0.397776982902 * eclip[1] + 0.917482137087 * eclip[2],
    ]
}

/// `VsopSphereToRect`.
// Convert spherical coordinates to ecliptic cartesian coordinates.
fn vsop_sphere_to_rect(lon: f64, lat: f64, radius: f64) -> Vec3 {
    let r_coslat = radius * lat.cos();
    let coslon = lon.cos();
    let sinlon = lon.sin();
    [r_coslat * coslon, r_coslat * sinlon, radius * lat.sin()]
}

/// `body_state_t`: position and velocity at a TT in days since J2000.
#[derive(Debug, Clone, Copy)]
struct BodyState {
    tt: f64,
    r: Vec3,
    v: Vec3,
}

/// `CalcVsopPosVel`: heliocentric state, J2000 mean equator, AU and AU/day.
fn calc_vsop_pos_vel(model: VsopModel, tt: f64) -> BodyState {
    let t = tt / DAYS_PER_MILLENNIUM;
    // Calculate the VSOP "B" trigonometric series to obtain ecliptic spherical coordinates.
    let lon = vsop_formula(model[LON_INDEX], t, true);
    let lat = vsop_formula(model[LAT_INDEX], t, false);
    let rad = vsop_formula(model[RAD_INDEX], t, false);
    let dlon_dt = vsop_deriv(model[LON_INDEX], t);
    let dlat_dt = vsop_deriv(model[LAT_INDEX], t);
    let drad_dt = vsop_deriv(model[RAD_INDEX], t);
    // Use spherical coords and spherical derivatives to calculate
    // the velocity vector in rectangular coordinates.
    let coslon = lon.cos();
    let sinlon = lon.sin();
    let coslat = lat.cos();
    let sinlat = lat.sin();
    let vx = (drad_dt * coslat * coslon) - (rad * sinlat * coslon * dlat_dt) - (rad * coslat * sinlon * dlon_dt);
    let vy = (drad_dt * coslat * sinlon) - (rad * sinlat * sinlon * dlat_dt) + (rad * coslat * coslon * dlon_dt);
    let vz = (drad_dt * sinlat) + (rad * coslat * dlat_dt);
    let eclip_pos = vsop_sphere_to_rect(lon, lat, rad);
    // Convert speed units from [AU/millennium] to [AU/day].
    let eclip_vel = [vx / DAYS_PER_MILLENNIUM, vy / DAYS_PER_MILLENNIUM, vz / DAYS_PER_MILLENNIUM];
    // Rotate the vectors from ecliptic to equatorial coordinates.
    let equ_pos = vsop_rotate(eclip_pos);
    let equ_vel = vsop_rotate(eclip_vel);
    BodyState { tt, r: equ_pos, v: equ_vel }
}

// --- Pluto integrator --------------------------------------------------------

const PLUTO_NUM_STATES: usize = 51;
const PLUTO_TIME_STEP: f64 = 29200.0;
const PLUTO_DT: f64 = 146.0;
const PLUTO_NSTEPS: usize = 201;
/// Pluto is not computed further than this many days from J2000: ten times
/// the engine's stated range. Outside the state table (J2000 +- 730000 days)
/// every call integrates in steps of 146 days from the end of the table, so
/// the cost grows with the distance. astronomy.js has no limit: at 1e9 days it
/// runs 7 million steps, and it never finishes for far larger values.
const PLUTO_MAX_TT: f64 = 365250.0 * 3.0 * 10.0;

// `TerseVector` methods, on plain arrays.

fn tv_quadrature(a: Vec3) -> f64 {
    a[0] * a[0] + a[1] * a[1] + a[2] * a[2]
}
fn tv_add(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
fn tv_sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn tv_mul(a: Vec3, scalar: f64) -> Vec3 {
    [scalar * a[0], scalar * a[1], scalar * a[2]]
}
fn tv_mean(a: Vec3, b: Vec3) -> Vec3 {
    [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0, (a[2] + b[2]) / 2.0]
}

/// `BodyStateFromTable`.
fn body_state_from_table(entry: &[f64; 7]) -> BodyState {
    BodyState { tt: entry[0], r: [entry[1], entry[2], entry[3]], v: [entry[4], entry[5], entry[6]] }
}

/// `AdjustBarycenterPosVel`.
fn adjust_barycenter_pos_vel(ssb: &mut BodyState, tt: f64, body: VsopBody, planet_gm: f64) -> BodyState {
    let shift = planet_gm / (planet_gm + SUN_GM);
    let planet = calc_vsop_pos_vel(vsop_model(body), tt);
    ssb.r = tv_add(ssb.r, tv_mul(planet.r, shift));
    ssb.v = tv_add(ssb.v, tv_mul(planet.v, shift));
    planet
}

/// `AccelerationIncrement`.
fn acceleration_increment(small_pos: Vec3, gm: f64, major_pos: Vec3) -> Vec3 {
    let delta = tv_sub(major_pos, small_pos);
    let r2 = tv_quadrature(delta);
    tv_mul(delta, gm / (r2 * r2.sqrt()))
}

/// `major_bodies_t`: barycentric states of the Sun and the four giant planets.
#[derive(Debug, Clone, Copy)]
struct MajorBodies {
    sun: BodyState,
    jupiter: BodyState,
    saturn: BodyState,
    uranus: BodyState,
    neptune: BodyState,
}

impl MajorBodies {
    fn new(tt: f64) -> Self {
        // Accumulate the Solar System Barycenter position.
        let mut ssb = BodyState { tt, r: [0.0; 3], v: [0.0; 3] };
        let mut jupiter = adjust_barycenter_pos_vel(&mut ssb, tt, VsopBody::Jupiter, JUPITER_GM);
        let mut saturn = adjust_barycenter_pos_vel(&mut ssb, tt, VsopBody::Saturn, SATURN_GM);
        let mut uranus = adjust_barycenter_pos_vel(&mut ssb, tt, VsopBody::Uranus, URANUS_GM);
        let mut neptune = adjust_barycenter_pos_vel(&mut ssb, tt, VsopBody::Neptune, NEPTUNE_GM);
        // Convert planets' [pos, vel] vectors from heliocentric to barycentric.
        for planet in [&mut jupiter, &mut saturn, &mut uranus, &mut neptune] {
            planet.r = tv_sub(planet.r, ssb.r);
            planet.v = tv_sub(planet.v, ssb.v);
        }
        // Convert heliocentric SSB to barycentric Sun.
        let sun = BodyState { tt, r: tv_mul(ssb.r, -1.0), v: tv_mul(ssb.v, -1.0) };
        MajorBodies { sun, jupiter, saturn, uranus, neptune }
    }

    /// `Acceleration`.
    // Use barycentric coordinates of the Sun and major planets to calculate
    // the gravitational acceleration vector experienced at location 'pos'.
    fn acceleration(&self, pos: Vec3) -> Vec3 {
        let mut acc = acceleration_increment(pos, SUN_GM, self.sun.r);
        acc = tv_add(acc, acceleration_increment(pos, JUPITER_GM, self.jupiter.r));
        acc = tv_add(acc, acceleration_increment(pos, SATURN_GM, self.saturn.r));
        acc = tv_add(acc, acceleration_increment(pos, URANUS_GM, self.uranus.r));
        acc = tv_add(acc, acceleration_increment(pos, NEPTUNE_GM, self.neptune.r));
        acc
    }
}

/// `body_grav_calc_t`: barycentric position, velocity and acceleration.
#[derive(Debug, Clone, Copy)]
struct BodyGravCalc {
    tt: f64,
    r: Vec3,
    v: Vec3,
    a: Vec3,
}

/// `grav_sim_t`.
struct GravSimResult {
    bary: MajorBodies,
    grav: BodyGravCalc,
}

/// `UpdatePosition`.
fn update_position(dt: f64, r: Vec3, v: Vec3, a: Vec3) -> Vec3 {
    [
        r[0] + dt * (v[0] + dt * a[0] / 2.0),
        r[1] + dt * (v[1] + dt * a[1] / 2.0),
        r[2] + dt * (v[2] + dt * a[2] / 2.0),
    ]
}

/// `UpdateVelocity`.
fn update_velocity(dt: f64, v: Vec3, a: Vec3) -> Vec3 {
    [v[0] + dt * a[0], v[1] + dt * a[1], v[2] + dt * a[2]]
}

/// `GravSim`: one step of the gravity simulation, from `calc1` to the time `tt2`.
fn grav_sim(tt2: f64, calc1: &BodyGravCalc) -> GravSimResult {
    let dt = tt2 - calc1.tt;
    // Calculate where the major bodies (Sun, Jupiter...Neptune) will be at tt2.
    let bary2 = MajorBodies::new(tt2);
    // Estimate position of small body as if current acceleration applies across the whole time interval.
    let approx_pos = update_position(dt, calc1.r, calc1.v, calc1.a);
    // Calculate the average acceleration of the endpoints.
    // This becomes our estimate of the mean effective acceleration over the whole interval.
    let mean_acc = tv_mean(bary2.acceleration(approx_pos), calc1.a);
    // Refine the estimates of [pos, vel, acc] at tt2 using the mean acceleration.
    let pos = update_position(dt, calc1.r, calc1.v, mean_acc);
    let vel = tv_add(calc1.v, tv_mul(mean_acc, dt));
    let acc = bary2.acceleration(pos);
    GravSimResult { bary: bary2, grav: BodyGravCalc { tt: tt2, r: pos, v: vel, a: acc } }
}

/// `ClampIndex`.
fn clamp_index(frac: f64, nsteps: usize) -> usize {
    let index = frac.floor();
    if index < 0.0 {
        return 0;
    }
    if index >= nsteps as f64 {
        return nsteps - 1;
    }
    index as usize
}

/// `GravFromState`.
fn grav_from_state(entry: &[f64; 7]) -> GravSimResult {
    let state = body_state_from_table(entry);
    let bary = MajorBodies::new(state.tt);
    let r = tv_add(state.r, bary.sun.r);
    let v = tv_add(state.v, bary.sun.v);
    let a = bary.acceleration(r);
    GravSimResult { bary, grav: BodyGravCalc { tt: state.tt, r, v, a } }
}

/// The work of `GetSegment` for a segment that is not in the cache yet.
fn build_segment(seg_index: usize) -> Vec<BodyGravCalc> {
    // Each endpoint is exact.
    let first = grav_from_state(&data::PLUTO_STATE_TABLE[seg_index]).grav;
    let last = grav_from_state(&data::PLUTO_STATE_TABLE[seg_index + 1]).grav;
    let mut seg = vec![first; PLUTO_NSTEPS];
    seg[PLUTO_NSTEPS - 1] = last;
    // Simulate forwards from the lower time bound.
    let mut step_tt = seg[0].tt;
    for i in 1..PLUTO_NSTEPS - 1 {
        step_tt += PLUTO_DT;
        seg[i] = grav_sim(step_tt, &seg[i - 1]).grav;
    }
    // Simulate backwards from the upper time bound.
    step_tt = seg[PLUTO_NSTEPS - 1].tt;
    let mut reverse = vec![last; PLUTO_NSTEPS];
    for i in (1..PLUTO_NSTEPS - 1).rev() {
        step_tt -= PLUTO_DT;
        reverse[i] = grav_sim(step_tt, &reverse[i + 1]).grav;
    }
    // Fade-mix the two series so that there are no discontinuities.
    for i in (1..PLUTO_NSTEPS - 1).rev() {
        let ramp = i as f64 / (PLUTO_NSTEPS - 1) as f64;
        seg[i].r = tv_add(tv_mul(seg[i].r, 1.0 - ramp), tv_mul(reverse[i].r, ramp));
        seg[i].v = tv_add(tv_mul(seg[i].v, 1.0 - ramp), tv_mul(reverse[i].v, ramp));
        seg[i].a = tv_add(tv_mul(seg[i].a, 1.0 - ramp), tv_mul(reverse[i].a, ramp));
    }
    seg
}

/// `GetSegment`: the 201 simulated states of the table segment that holds
/// `tt`, or `None` when `tt` is outside the table.
fn get_segment(tt: f64) -> Option<Rc<Vec<BodyGravCalc>>> {
    let t0 = data::PLUTO_STATE_TABLE[0][0];
    if tt < t0 || tt > data::PLUTO_STATE_TABLE[PLUTO_NUM_STATES - 1][0] {
        // Don't bother calculating a segment. Let the caller crawl backward/forward to this time.
        return None;
    }
    let seg_index = clamp_index((tt - t0) / PLUTO_TIME_STEP, PLUTO_NUM_STATES - 1);
    let cached = PLUTO_CACHE.with(|c| c.borrow().get(seg_index).cloned().flatten());
    if let Some(seg) = cached {
        return Some(seg);
    }
    let seg = Rc::new(build_segment(seg_index));
    PLUTO_CACHE.with(|c| {
        let mut cache = c.borrow_mut();
        if cache.len() < PLUTO_NUM_STATES - 1 {
            cache.resize(PLUTO_NUM_STATES - 1, None);
        }
        cache[seg_index] = Some(seg.clone());
    });
    Some(seg)
}

/// `CalcPlutoOneWay`.
fn calc_pluto_one_way(entry: &[f64; 7], target_tt: f64, dt: f64) -> GravSimResult {
    let mut sim = grav_from_state(entry);
    let n = ((target_tt - sim.grav.tt) / dt).ceil();
    let mut i = 0.0;
    while i < n {
        let tt2 = if i + 1.0 == n { target_tt } else { sim.grav.tt + dt };
        sim = grav_sim(tt2, &sim.grav);
        i += 1.0;
    }
    sim
}

/// `CalcPluto`: state of Pluto, heliocentric (`helio`) or barycentric.
///
/// Further than `PLUTO_MAX_TT` days from J2000 the result is NaN. astronomy.js
/// integrates there without limit.
fn calc_pluto(time: AstroTime, helio: bool) -> StateVector {
    if time.tt.abs() > PLUTO_MAX_TT {
        return NAN_STATE;
    }
    let mut r;
    let mut v;
    let mut bary = None;
    match get_segment(time.tt) {
        None => {
            // The target time is outside the year range 0000..4000.
            // Calculate it by crawling backward from 0000 or forward from 4000.
            // FIXFIXFIX - This is super slow. Could optimize this with extra caching if needed.
            let sim = if time.tt < data::PLUTO_STATE_TABLE[0][0] {
                calc_pluto_one_way(&data::PLUTO_STATE_TABLE[0], time.tt, -PLUTO_DT)
            } else {
                calc_pluto_one_way(&data::PLUTO_STATE_TABLE[PLUTO_NUM_STATES - 1], time.tt, PLUTO_DT)
            };
            r = sim.grav.r;
            v = sim.grav.v;
            bary = Some(sim.bary);
        }
        Some(seg) => {
            let left = clamp_index((time.tt - seg[0].tt) / PLUTO_DT, PLUTO_NSTEPS - 1);
            let s1 = seg[left];
            let s2 = seg[left + 1];
            // Find mean acceleration vector over the interval.
            let acc = tv_mean(s1.a, s2.a);
            // Use Newtonian mechanics to extrapolate away from t1 in the positive time direction.
            let ra = update_position(time.tt - s1.tt, s1.r, s1.v, acc);
            let va = update_velocity(time.tt - s1.tt, s1.v, acc);
            // Use Newtonian mechanics to extrapolate away from t2 in the negative time direction.
            let rb = update_position(time.tt - s2.tt, s2.r, s2.v, acc);
            let vb = update_velocity(time.tt - s2.tt, s2.v, acc);
            // Use fade in/out idea to blend the two position estimates.
            let ramp = (time.tt - s1.tt) / PLUTO_DT;
            r = tv_add(tv_mul(ra, 1.0 - ramp), tv_mul(rb, ramp));
            v = tv_add(tv_mul(va, 1.0 - ramp), tv_mul(vb, ramp));
        }
    }
    if helio {
        // Convert barycentric vectors to heliocentric vectors.
        let bary = bary.unwrap_or_else(|| MajorBodies::new(time.tt));
        r = tv_sub(r, bary.sun.r);
        v = tv_sub(v, bary.sun.v);
    }
    StateVector { pos: r, vel: v }
}

// --- entry points ------------------------------------------------------------

/// `ExportState`.
fn export_state(terse: BodyState) -> StateVector {
    StateVector { pos: terse.r, vel: terse.v }
}

/// `HelioState`: heliocentric state of a body.
fn helio_state(body: EngineBody, time: AstroTime) -> StateVector {
    let vsop_body = match body {
        // Trivial case: the Sun is the origin of the heliocentric frame.
        EngineBody::Sun => return ZERO_STATE,
        EngineBody::Pluto => return calc_pluto(time, true),
        EngineBody::Moon => {
            let earth = calc_vsop_pos_vel(vsop_model(VsopBody::Earth), time.tt);
            let state = geo_moon_state(time);
            return StateVector {
                pos: [state.pos[0] + earth.r[0], state.pos[1] + earth.r[1], state.pos[2] + earth.r[2]],
                vel: [state.vel[0] + earth.v[0], state.vel[1] + earth.v[1], state.vel[2] + earth.v[2]],
            };
        }
        // Planets included in the VSOP87 model.
        EngineBody::Mercury => VsopBody::Mercury,
        EngineBody::Venus => VsopBody::Venus,
        EngineBody::Earth => VsopBody::Earth,
        EngineBody::Mars => VsopBody::Mars,
        EngineBody::Jupiter => VsopBody::Jupiter,
        EngineBody::Saturn => VsopBody::Saturn,
        EngineBody::Uranus => VsopBody::Uranus,
        EngineBody::Neptune => VsopBody::Neptune,
    };
    export_state(calc_vsop_pos_vel(vsop_model(vsop_body), time.tt))
}

/// `BaryState(Body.Sun)`: the Sun relative to the solar system barycentre.
fn bary_state_sun(time: AstroTime) -> StateVector {
    // Find the barycentric positions and velocities for the 5 major bodies:
    // Sun, Jupiter, Saturn, Uranus, Neptune.
    let bary = MajorBodies::new(time.tt);
    export_state(bary.sun)
}

/// The default engine, a port of Astronomy Engine.
///
/// It is already active. Create one only to switch back after `set_engine`.
/// Sun, Moon and Mercury to Pluto. No asteroids. Valid for about 3,000 years either side of AD 2000.
#[derive(Debug, Clone, Copy, Default)]
pub struct AstronomyEngine;

impl AstronomyEngine {
    pub fn new() -> Self {
        AstronomyEngine
    }
}

impl EphemerisEngine for AstronomyEngine {
    fn name(&self) -> String {
        "astronomy-engine".to_string()
    }

    fn range(&self) -> (f64, f64) {
        (J2000 - 365250.0 * 3.0, J2000 + 365250.0 * 3.0)
    }

    fn heliocentric(&self, body: EngineBody, tt: f64) -> StateVector {
        if body == EngineBody::Sun {
            return ZERO_STATE;
        }
        time_of(tt).map_or(NAN_STATE, |time| helio_state(body, time))
    }

    fn sun_barycentric(&self, tt: f64) -> StateVector {
        time_of(tt).map_or(NAN_STATE, bary_state_sun)
    }

    fn geocentric_moon(&self, tt: f64) -> StateVector {
        time_of(tt).map_or(NAN_STATE, geo_moon_state)
    }
}

/// Geocentric state of an observer on the Earth's surface, ICRF/EQJ, AU and AU/day.
/// `lat`, `lon` in degrees (east positive), `alt` in metres. `tt` is a TT Julian day.
///
/// This is `AE.ObserverState(time, new AE.Observer(lat, lon, alt), false)`.
/// astronomy.js throws when a value is not finite or `lat` is outside -90..90.
/// This function does not check `lat`, `lon` and `alt`. A time that is not a
/// number gives a state of NaN.
pub fn observer_state(tt: f64, lat: f64, lon: f64, alt: f64) -> StateVector {
    time_of(tt).map_or(NAN_STATE, |time| observer_state_at(time, lat, lon, alt))
}
