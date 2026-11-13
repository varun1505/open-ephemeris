//! Houses: cusps, angles, house positions and Gauquelin sectors.

use crate::api_horizon::{fixstar2_ut, rise_trans, Geopos};
use crate::ayanamsa::{ayanamsa_mean, sidereal_epoch};
use crate::calc::{calc_safe, f};
use crate::frames::{
    gast_deg, gmst_deg, mean_obliquity, nutation, nutation_matrix, precession_matrix, true_obliquity,
};
use crate::houses::{compute_houses, house_name_of, house_position, normalise_system, HouseOutput};
use crate::math::{clamp, degnorm, mtxv, mxv, rot_x, Vec3, DEG, RAD};
use crate::state;
use crate::time::ut_to_tt;
use crate::Result;

const SE_SIDBIT_ECL_T0: i32 = 256;
const SE_SIDBIT_SSY_PLANE: i32 = 512;
/// SE_SIDM_J2000, SE_SIDM_J1900, SE_SIDM_B1950.
fn ecl_t0_mode(mode: i32) -> bool {
    matches!(mode, 18 | 19 | 20)
}

/// Cusps and chart points.
#[derive(Debug, Clone, PartialEq)]
pub struct HouseData {
    /// Cusps in degrees, index 0 is cusp 1. 12 entries, or 36 sectors for Gauquelin (hsys "G").
    pub houses: Vec<f64>,
    /// [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
    /// [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
    pub points: [f64; 8],
}

/// Cusps and chart points with their daily speeds.
#[derive(Debug, Clone, PartialEq)]
pub struct HouseExData {
    /// Cusps in degrees, index 0 is cusp 1. 12 entries, or 36 sectors for Gauquelin (hsys "G").
    pub houses: Vec<f64>,
    /// [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
    /// [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
    pub points: [f64; 8],
    /// Speeds of the cusps in degrees per day. Same length as `houses`.
    pub houses_speed: Vec<f64>,
    /// Speeds of the points in degrees per day.
    pub points_speed: [f64; 8],
}

/// Result of `houses`, `houses_ex` and `houses_armc`.
/// `data.houses`: cusps 1-12 (index 0 is cusp 1), or 36 sectors for 'G'. `data.points`: ascendant, MC and others.
/// `flag`: 0, or -1 when the system failed and Porphyry was used.
#[derive(Debug, Clone, PartialEq)]
pub struct Houses {
    pub flag: i32,
    pub data: HouseData,
}

/// Result of `houses_ex2` and `houses_armc_ex2`: cusps and points plus their daily speeds.
#[derive(Debug, Clone, PartialEq)]
pub struct HousesEx {
    pub flag: i32,
    pub error: String,
    pub data: HouseExData,
}

/// Result of `house_pos`. `data` is the house position, e.g. 3.5 is halfway through house 3.
pub type HousePosition = crate::houses::HousePosition;

/// Result of `gauquelin_sector`. `data` is the sector, 1 to 36.999.
#[derive(Debug, Clone, PartialEq)]
pub struct GauquelinSector {
    pub flag: i32,
    pub error: String,
    pub data: f64,
}

/// The binding reads a missing declination as 0.
fn decl_arg(d: Option<f64>) -> f64 {
    d.unwrap_or(0.0)
}

fn plain(o: HouseOutput) -> Houses {
    Houses { flag: o.flag, data: HouseData { houses: o.cusps, points: o.points } }
}

fn full(o: HouseOutput) -> HousesEx {
    // The core fills all 8 point speeds whenever speeds are asked for.
    let mut points_speed = [0.0; 8];
    for (dst, src) in points_speed.iter_mut().zip(&o.point_speeds) {
        *dst = *src;
    }
    HousesEx {
        flag: o.flag,
        error: o.error,
        data: HouseExData { houses: o.cusps, points: o.points, houses_speed: o.cusp_speeds, points_speed },
    }
}

// ---- ARMC based ----

/// House cusps from sidereal time (ARMC) instead of a date.
///
/// Use it for composite charts or when you already have the ARMC.
///
/// - `armc`: right ascension of the MC in degrees (local sidereal time x 15).
/// - `geolat`: geographic latitude in degrees, north positive.
/// - `eps`: obliquity of the ecliptic in degrees. True obliquity: `calc_ut(jd, SE_ECL_NUT, 0).data[0]`.
/// - `hsys`: house system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
///   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
///   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
/// - `decl`: Sun's declination in degrees. Only used by the Sunshine systems ('I', 'i').
///
/// Returns `{ flag, data: { houses, points } }`. Cusps in degrees, index 0 is cusp 1.
/// `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
/// [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
pub fn houses_armc(armc: f64, geolat: f64, eps: f64, hsys: &str, decl: Option<f64>) -> Houses {
    plain(compute_houses(hsys, armc, geolat, eps, decl_arg(decl), false))
}

/// House cusps and their speeds from sidereal time (ARMC).
///
/// - `armc`: right ascension of the MC in degrees (local sidereal time x 15).
/// - `geolat`: geographic latitude in degrees, north positive.
/// - `eps`: obliquity of the ecliptic in degrees.
/// - `hsys`: house system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
///   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
///   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
/// - `decl`: Sun's declination in degrees. Only used by the Sunshine systems ('I', 'i').
///
/// Returns `{ flag, error, data: { houses, points, houses_speed, points_speed } }`. Speeds in degrees/day.
/// `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
/// [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
pub fn houses_armc_ex2(armc: f64, geolat: f64, eps: f64, hsys: &str, decl: Option<f64>) -> HousesEx {
    full(compute_houses(hsys, armc, geolat, eps, decl_arg(decl), true))
}

// ---- date based ----

/// Sun's apparent declination, as the Sunshine systems use it.
fn sun_declination(tt: f64, iflag: i32) -> Result<f64> {
    let r = calc_safe(tt, 0, f::EQUATORIAL | (iflag & f::NONUT))?;
    Ok(r.data[1])
}

struct EpochEcliptic {
    eps: f64,
    node_ra: f64,
    node_lon: f64,
}

/// The mean ecliptic of the ayanamsa epoch, seen from the true equator of
/// date: its obliquity, the RA of its ascending node, and that node's
/// longitude on the epoch ecliptic.
fn ecliptic_of_epoch(tt: f64, t0: f64, nonut: bool) -> EpochEcliptic {
    let eps0 = mean_obliquity(t0);
    // Pole of the epoch ecliptic: ICRS, then equator of date.
    let mut pole: Vec3 = mtxv(precession_matrix(t0), mtxv(rot_x(eps0), [0.0, 0.0, 1.0]));
    pole = mxv(precession_matrix(tt), pole);
    if !nonut {
        pole = mxv(nutation_matrix(tt), pole);
    }
    let eps = clamp(pole[2], -1.0, 1.0).acos() * RAD;
    // Ascending node = z x pole.
    let node: Vec3 = [-pole[1], pole[0], 0.0];
    let node_ra = node[1].atan2(node[0]) * RAD;
    // Node direction back to the epoch ecliptic frame.
    let mut v: Vec3 = node;
    if !nonut {
        v = mtxv(nutation_matrix(tt), v);
    }
    v = mxv(precession_matrix(t0), mtxv(precession_matrix(tt), v));
    v = mxv(rot_x(eps0), v);
    let node_lon = v[1].atan2(v[0]) * RAD;
    EpochEcliptic { eps, node_ra, node_lon }
}

fn houses_at_date(tjd_ut: f64, iflag: i32, geolat: f64, geolon: f64, hsys: &str, speeds: bool) -> Result<HouseOutput> {
    let tt = ut_to_tt(tjd_ut);
    let nonut = (iflag & f::NONUT) != 0;
    let st = if nonut { gmst_deg(tjd_ut, tt) } else { gast_deg(tjd_ut, tt) };
    let mut armc = degnorm(st + geolon);
    let mut eps = (if nonut { mean_obliquity(tt) } else { true_obliquity(tt) }) * RAD;
    let sid = (iflag & f::SIDEREAL) != 0;
    let sid_state = state::sid();
    let bits = sid_state.bits;
    let mut offset = 0.0;
    // The J2000, J1900 and B1950 modes always work on their epoch's ecliptic.
    let ecl_t0 = (bits & SE_SIDBIT_ECL_T0) != 0 || ecl_t0_mode(sid_state.mode);
    if sid && ecl_t0 && (bits & SE_SIDBIT_SSY_PLANE) == 0 {
        // Houses measured on the ecliptic of the ayanamsa's epoch.
        if let Some(ep) = sidereal_epoch(tt)? {
            let e = ecliptic_of_epoch(tt, ep.t0, nonut);
            armc = degnorm(armc - e.node_ra);
            eps = e.eps;
            offset = e.node_lon - ep.aya_t0;
        }
    } else if sid {
        let mut aya = ayanamsa_mean(tt)?;
        if !nonut {
            aya += nutation(tt).dpsi * RAD;
        }
        offset = -aya;
    }
    let first = hsys.chars().next();
    let decl = if first == Some('I') || first == Some('i') { sun_declination(tt, iflag)? } else { 0.0 };
    let mut o = compute_houses(hsys, armc, geolat, eps, decl, speeds);
    if offset != 0.0 {
        let failed = o.flag < 0;
        for (i, c) in o.cusps.iter_mut().enumerate() {
            if !(failed && i >= 12) {
                *c = degnorm(*c + offset);
            }
        }
        for (i, p) in o.points.iter_mut().enumerate() {
            if i != 2 {
                *p = degnorm(*p + offset);
            }
        }
        // Sign-based systems are laid out again on the sidereal zodiac.
        let sys = normalise_system(hsys);
        if sys == 'W' {
            let base = ((o.points[0] + 1e-10) / 30.0).floor() * 30.0;
            for (i, c) in o.cusps.iter_mut().enumerate() {
                *c = degnorm(base + (30 * i) as f64);
            }
            // sweph then gives every cusp the ascendant's speed.
            if !o.cusp_speeds.is_empty() {
                let asc_speed = o.point_speeds[0];
                for s in o.cusp_speeds.iter_mut() {
                    *s = asc_speed;
                }
            }
        } else if sys == 'N' {
            for (i, c) in o.cusps.iter_mut().enumerate() {
                *c = (30 * i) as f64;
            }
        }
    }
    if iflag & f::RADIANS != 0 {
        for c in o.cusps.iter_mut() {
            *c *= DEG;
        }
        for p in o.points.iter_mut() {
            *p *= DEG;
        }
    }
    // Inside the polar circle sweph's date-based functions fall back to
    // Porphyry and return only 12 cusps for "G" (found by probing). The ARMC
    // functions keep 36.
    if first == Some('G') && o.flag < 0 {
        o.cusps.truncate(12);
        if !o.cusp_speeds.is_empty() {
            o.cusp_speeds.truncate(12);
        }
    }
    Ok(o)
}

/// House cusps, ascendant and MC for a time and place (tropical).
///
/// For sidereal cusps or speeds use `houses_ex` or `houses_ex2`.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `geolat`: geographic latitude in degrees, north positive.
/// - `geolon`: geographic longitude in degrees, east positive.
/// - `hsys`: house system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
///   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
///   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
///
/// Returns `{ flag, data: { houses, points } }`. `houses[0]` is cusp 1, in degrees.
/// `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
/// [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
/// `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
/// and Porphyry cusps were used instead. With 'G' inside the polar circle only 12 cusps come back, as in sweph.
pub fn houses(tjd_ut: f64, geolat: f64, geolon: f64, hsys: &str) -> Result<Houses> {
    Ok(plain(houses_at_date(tjd_ut, 0, geolat, geolon, hsys, false)?))
}

/// House cusps, ascendant and MC, with flags for sidereal or radians.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `iflag`: sum of flags: `SEFLG_SIDEREAL` for sidereal cusps (see `set_sid_mode`), `SEFLG_RADIANS`,
///   `SEFLG_NONUT` (mean equinox). 0 for tropical degrees.
/// - `geolat`: geographic latitude in degrees, north positive.
/// - `geolon`: geographic longitude in degrees, east positive.
/// - `hsys`: house system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
///   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
///   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
///
/// Returns `{ flag, data: { houses, points } }`. `houses[0]` is cusp 1.
/// `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
/// [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
/// `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
/// and Porphyry cusps were used instead. With 'G' inside the polar circle only 12 cusps come back, as in sweph.
pub fn houses_ex(tjd_ut: f64, iflag: i32, geolat: f64, geolon: f64, hsys: &str) -> Result<Houses> {
    Ok(plain(houses_at_date(tjd_ut, iflag, geolat, geolon, hsys, false)?))
}

/// House cusps, ascendant and MC with their daily speeds.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `iflag`: sum of flags: `SEFLG_SIDEREAL` for sidereal cusps (see `set_sid_mode`), `SEFLG_RADIANS`,
///   `SEFLG_NONUT` (mean equinox). 0 for tropical degrees.
/// - `geolat`: geographic latitude in degrees, north positive.
/// - `geolon`: geographic longitude in degrees, east positive.
/// - `hsys`: house system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
///   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
///   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
///
/// Returns `{ flag, error, data: { houses, points, houses_speed, points_speed } }`. Speeds in degrees/day.
/// `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
/// [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
/// `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
/// and Porphyry cusps were used instead. With 'G' inside the polar circle only 12 cusps come back, as in sweph.
pub fn houses_ex2(tjd_ut: f64, iflag: i32, geolat: f64, geolon: f64, hsys: &str) -> Result<HousesEx> {
    Ok(full(houses_at_date(tjd_ut, iflag, geolat, geolon, hsys, true)?))
}

// ---- names and positions ----

/// Full name of a house system, e.g. 'P' gives "Placidus".
///
/// - `hsys`: house system letter.
///
/// Returns the name. Unknown letters give "Placidus", as in sweph.
pub fn house_name(hsys: &str) -> &'static str {
    house_name_of(hsys)
}

/// Which house a point falls in, as a decimal (3.5 = middle of house 3).
///
/// - `armc`: right ascension of the MC in degrees (local sidereal time x 15).
/// - `geolat`: geographic latitude in degrees, north positive.
/// - `eps`: obliquity of the ecliptic in degrees.
/// - `hsys`: house system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
///   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
///   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented.
/// - `xpin`: `[ecliptic longitude, ecliptic latitude]` of the point, tropical, in degrees.
///
/// Returns `{ error, data }`. `data` is from 1 up to (not including) 13, or up to 37 for 'G'.
/// `error` holds a warning or error message, empty if none.
pub fn house_pos(armc: f64, geolat: f64, eps: f64, hsys: &str, xpin: [f64; 2]) -> HousePosition {
    house_position(hsys, armc, geolat, eps, xpin[0], xpin[1])
}

// ---- Gauquelin sectors ----

/// Gauquelin sector (1-36) of a body or star at a time and place.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ipl`: body number, e.g. `SE_MARS`. Ignored when `starname` is set.
/// - `starname`: fixed-star name, or `None`. An empty name also means: use `ipl`.
/// - `iflag`: ephemeris flag, e.g. `SEFLG_SWIEPH`.
/// - `imeth`: method: 0 from ecliptic position with latitude, 1 without latitude,
///   2 from rise/set of the disc centre, 3 same with refraction, 4 from rise/set of the disc edge, 5 same with refraction.
/// - `geopos`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
/// - `atpress`: air pressure in hPa (mbar). 0 means: estimate it from the elevation. Used by methods 3 and 5.
/// - `attemp`: air temperature in °C. Used by methods 3 and 5.
///
/// Returns `{ flag, error, data }`. `data` is the sector, 1 to 36.999. Sectors 1-18 are above the horizon.
/// `flag` is -1 on error, or when methods 2-5 find no rise or set (circumpolar).
#[allow(clippy::too_many_arguments)]
pub fn gauquelin_sector(
    tjd_ut: f64, ipl: i32, starname: Option<&str>, iflag: i32, imeth: i32,
    geopos: Geopos, atpress: f64, attemp: f64,
) -> Result<GauquelinSector> {
    if !(0..=5).contains(&imeth) {
        return Ok(GauquelinSector { flag: -1, error: format!("invalid method: {imeth}"), data: 0.0 });
    }
    let (lon, lat) = (geopos[0], geopos[1]);
    let tt = ut_to_tt(tjd_ut);
    if imeth == 0 || imeth == 1 {
        // House position in the Gauquelin system; method 1 ignores the body's latitude.
        let fl = iflag & !(f::SIDEREAL | f::EQUATORIAL | f::RADIANS | f::XYZ | f::SPEED);
        let (body_flag, body_error, body_data) = match starname {
            Some(name) if !name.is_empty() => {
                let s = fixstar2_ut(name, tjd_ut, fl)?;
                (s.flag, s.error, s.data)
            }
            _ => {
                let c = calc_safe(tt, ipl, fl)?;
                (c.flag, c.error, c.data)
            }
        };
        if body_flag < 0 {
            return Ok(GauquelinSector { flag: -1, error: body_error, data: 0.0 });
        }
        let armc = degnorm(gast_deg(tjd_ut, tt) + lon);
        let eps = true_obliquity(tt) * RAD;
        let blat = if imeth == 1 { 0.0 } else { body_data[1] };
        // sweph drops house_pos warnings (such as the circumpolar note) here.
        let hp = house_position("G", armc, lat, eps, body_data[0], blat);
        return Ok(GauquelinSector { flag: 0, error: String::new(), data: hp.data });
    }
    sector_from_rise_set(tjd_ut, ipl, starname, iflag, imeth, geopos, atpress, attemp)
}

/// Methods 2 to 5: the sector follows from the rise and set times around
/// tjd_ut. 2: disc centre, no refraction. 3: disc centre with refraction.
/// 4: disc edge, no refraction. 5: disc edge with refraction.
#[allow(clippy::too_many_arguments)]
fn sector_from_rise_set(
    tjd_ut: f64, ipl: i32, starname: Option<&str>, iflag: i32, imeth: i32,
    geopos: Geopos, atpress: f64, attemp: f64,
) -> Result<GauquelinSector> {
    const SE_CALC_RISE: i32 = 1;
    const SE_CALC_SET: i32 = 2;
    const SE_BIT_DISC_CENTER: i32 = 256;
    const SE_BIT_NO_REFRACTION: i32 = 512;
    let mut rsmi = 0;
    if imeth == 2 || imeth == 3 {
        rsmi |= SE_BIT_DISC_CENTER;
    }
    if imeth == 2 || imeth == 4 {
        rsmi |= SE_BIT_NO_REFRACTION;
    }
    let ephe = iflag & 7;
    let call = |t: f64, kind: i32| rise_trans(t, ipl, starname, ephe, kind | rsmi, geopos, atpress, attemp);
    let fail = |flag: i32, error: String| Ok(GauquelinSector { flag, error, data: 0.0 });
    // Find the rise and set that bracket tjd_ut.
    let rise = call(tjd_ut, SE_CALC_RISE)?;
    if rise.flag == -1 {
        return fail(-1, rise.error);
    }
    let set = call(tjd_ut, SE_CALC_SET)?;
    if set.flag == -1 {
        return fail(-1, set.error);
    }
    if rise.flag == -2 || set.flag == -2 {
        // Circumpolar or never rises: no sector by this method.
        return fail(-1, if rise.error.is_empty() { set.error } else { rise.error });
    }
    if rise.data < set.data {
        // Below the horizon: the last set came before tjd_ut.
        let prev_set = call(rise.data - 1.2, SE_CALC_SET)?;
        if prev_set.flag < 0 {
            return fail(prev_set.flag, prev_set.error);
        }
        let mut t = prev_set.data;
        // Step back far enough that this set lies before tjd_ut.
        if t > tjd_ut {
            t = call(t - 1.2, SE_CALC_SET)?.data;
        }
        let frac = (tjd_ut - t) / (rise.data - t);
        return Ok(GauquelinSector { flag: 0, error: String::new(), data: 19.0 + 18.0 * frac });
    }
    // Above the horizon: the last rise came before tjd_ut.
    let mut t = call(set.data - 1.2, SE_CALC_RISE)?.data;
    if t > tjd_ut {
        t = call(t - 1.2, SE_CALC_RISE)?.data;
    }
    let frac = (tjd_ut - t) / (set.data - t);
    Ok(GauquelinSector { flag: 0, error: String::new(), data: 1.0 + 18.0 * frac })
}
