//! Horizon, refraction, rising and setting, and fixed stars.

use crate::calc::Six;
use crate::horizon::{refrac_extended as refrac_extended_core, refrac_simple, RefracExtendedResult};
use crate::horizon_azalt::{azalt_core, azalt_rev_core};
use crate::horizon_rise::{rise_trans as rise_trans_core, RiseTransResult};
use crate::stars::{active_catalogue, star_calc_tt, StarRecord};
use crate::state;
use crate::time::ut_to_tt;
use crate::Result;

// --- horizontal coordinates and refraction -------------------------------------------

/// `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
pub type Geopos = [f64; 3];

/// Azimuth and altitude of a point given in ecliptic or equatorial coordinates.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `calc_flag`: `SE_ECL2HOR` (input is ecliptic longitude/latitude of date)
///   or `SE_EQU2HOR` (input is right ascension/declination of date).
/// - `geopos`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
/// - `atpress`: air pressure in hPa (mbar). 0 means: estimate it from the elevation.
/// - `attemp`: air temperature in °C.
/// - `xin`: `[lon or RA, lat or declination, distance]` in degrees. Distance is not used.
///
/// Returns `[azimuth, true altitude, apparent altitude]` in degrees. Azimuth is measured from south,
/// clockwise through west (south 0, west 90). Apparent altitude includes refraction.
pub fn azalt(tjd_ut: f64, calc_flag: i32, geopos: Geopos, atpress: f64, attemp: f64, xin: [f64; 3]) -> [f64; 3] {
    azalt_core(tjd_ut, calc_flag, geopos, atpress, attemp, [xin[0], xin[1]])
}

/// Ecliptic or equatorial coordinates of a point given by azimuth and altitude.
///
/// The reverse of `azalt`. Refraction is not removed: pass the true altitude.
///
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `calc_flag`: `SE_HOR2ECL` for ecliptic output or `SE_HOR2EQU` for equatorial output.
/// - `geopos`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
/// - `xin`: `[azimuth, true altitude]` in degrees. Azimuth from south, clockwise through west.
///
/// Returns `[lon or RA, lat or declination]` in degrees, of date.
pub fn azalt_rev(tjd_ut: f64, calc_flag: i32, geopos: Geopos, xin: [f64; 2]) -> [f64; 2] {
    azalt_rev_core(tjd_ut, calc_flag, geopos, xin)
}

/// Atmospheric refraction: convert true altitude to apparent, or back.
///
/// - `inalt`: altitude in degrees.
/// - `atpress`: air pressure in hPa (mbar).
/// - `attemp`: air temperature in °C.
/// - `calc_flag`: `SE_TRUE_TO_APP` or `SE_APP_TO_TRUE`.
///
/// Returns the converted altitude in degrees. About 0.5 degrees of lift at the horizon.
pub fn refrac(inalt: f64, atpress: f64, attemp: f64, calc_flag: i32) -> f64 {
    refrac_simple(inalt, atpress, attemp, calc_flag)
}

/// Refraction for an observer above sea level, with horizon dip.
///
/// - `inalt`: altitude in degrees.
/// - `geoalt`: observer's height above sea level in metres.
/// - `atpress`: air pressure in hPa (mbar).
/// - `attemp`: air temperature in °C.
/// - `lapse_rate`: temperature drop with height, kelvin per metre (0.0065 is typical).
/// - `calc_flag`: `SE_TRUE_TO_APP` or `SE_APP_TO_TRUE`.
///
/// Returns `{ data, extended }`. `data` is the converted altitude in degrees.
/// `extended`: [0] true altitude, [1] apparent altitude, [2] refraction, [3] dip of the horizon, all in degrees.
pub fn refrac_extended(
    inalt: f64, geoalt: f64, atpress: f64, attemp: f64, lapse_rate: f64, calc_flag: i32,
) -> RefracExtendedResult {
    refrac_extended_core(inalt, geoalt, atpress, attemp, lapse_rate, calc_flag)
}

// --- rising, setting, transits ---------------------------------------------------------

/// Result of `rise_trans`. `data` is a UT Julian day. `flag`: 0 found, -2 circumpolar, -1 error.
pub type RiseTrans = RiseTransResult;

/// Next rise, set or meridian transit of a body or star after a given time.
///
/// - `tjd_ut`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `ipl`: body number, e.g. `SE_SUN`. Ignored when `starname` is set.
/// - `starname`: fixed-star name, or None (or an empty name) for a body.
/// - `epheflag`: ephemeris flag, e.g. `SEFLG_SWIEPH`.
/// - `rsmi`: what to find: `SE_CALC_RISE`, `SE_CALC_SET`, `SE_CALC_MTRANSIT` (upper meridian transit)
///   or `SE_CALC_ITRANSIT` (lower transit). Optionally add `SE_BIT_DISC_CENTER`, `SE_BIT_DISC_BOTTOM`,
///   `SE_BIT_NO_REFRACTION`, `SE_BIT_CIVIL_TWILIGHT` / `NAUTIC` / `ASTRO` (Sun's centre at -6/-12/-18 degrees),
///   or `SE_BIT_HINDU_RISING`.
/// - `geopos`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
/// - `atpress`: air pressure in hPa (mbar). 0 means: estimate it from the elevation.
/// - `attemp`: air temperature in °C.
///
/// Returns `{ flag, error, data }`. `data` is the event time as a UT Julian day.
/// `flag` is 0 when found, -2 when the body never rises or sets that day (circumpolar), -1 on error.
/// The observer place is left set to `geopos`, as after `set_topo`.
#[allow(clippy::too_many_arguments)]
pub fn rise_trans(
    tjd_ut: f64, ipl: i32, starname: Option<&str>, epheflag: i32, rsmi: i32,
    geopos: Geopos, atpress: f64, attemp: f64,
) -> Result<RiseTrans> {
    rise_trans_core(tjd_ut, ipl, starname, epheflag, rsmi, geopos, atpress, attemp, 0.0)
}

/// Like `rise_trans`, but against a raised or lowered horizon (hills, sea).
///
/// The arguments are those of `rise_trans`, plus:
/// - `horhgt`: altitude of the local horizon in degrees (positive for hills).
///
/// Returns `{ flag, error, data }`. `data` is the event time as a UT Julian day.
/// `flag` is 0 when found, -2 when the body never rises or sets that day (circumpolar), -1 on error.
#[allow(clippy::too_many_arguments)]
pub fn rise_trans_true_hor(
    tjd_ut: f64, ipl: i32, starname: Option<&str>, epheflag: i32, rsmi: i32,
    geopos: Geopos, atpress: f64, attemp: f64, horhgt: f64,
) -> Result<RiseTrans> {
    rise_trans_core(tjd_ut, ipl, starname, epheflag, rsmi, geopos, atpress, attemp, horhgt)
}

// --- fixed stars -------------------------------------------------------------------------

/// Result of the `fixstar*` position functions. `data` has the six `calc` slots.
#[derive(Debug, Clone, PartialEq)]
pub struct FixStar {
    pub flag: i32,
    pub error: String,
    pub name: String,
    pub data: Six,
}

/// Result of `fixstar_mag` and `fixstar2_mag`. `data` is the visual magnitude.
#[derive(Debug, Clone, PartialEq)]
pub struct FixStarMag {
    pub flag: i32,
    pub error: String,
    pub name: String,
    pub data: f64,
}

const ZERO6: Six = [0.0; 6];

fn label(r: &StarRecord) -> String {
    format!("{},{}", r.name, r.nom)
}

fn star_pos(v2: bool, star: &str, tt: f64, iflag: i32) -> Result<FixStar> {
    let cat = active_catalogue();
    let found = if v2 { cat.lookup_v2(star) } else { cat.lookup_v1(star) };
    let Some(rec) = found.rec else {
        return Ok(FixStar { flag: -1, error: found.error, name: star.to_string(), data: ZERO6 });
    };
    if (iflag & 32768) != 0 && state::topo().is_none() {
        return Ok(FixStar {
            flag: -1,
            error: "geographic position has not been set".to_string(),
            name: star.to_string(),
            data: ZERO6,
        });
    }
    let r = star_calc_tt(&rec, tt, iflag)?;
    Ok(FixStar { flag: r.flag, error: r.error, name: label(&rec), data: r.data })
}

fn star_mag(v2: bool, star: &str) -> FixStarMag {
    let cat = active_catalogue();
    let found = if v2 { cat.lookup_v2(star) } else { cat.lookup_v1(star) };
    let Some(rec) = found.rec else {
        return FixStarMag { flag: -1, error: found.error, name: star.to_string(), data: 0.0 };
    };
    FixStarMag { flag: 0, error: String::new(), name: label(&rec), data: rec.mag }
}

/// Position of a fixed star at a TT Julian day.
///
/// `fixstar2` is the same with faster lookup; prefer it.
///
/// - `star`: star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a catalogue line number.
///   The start of a name is enough: the first match wins.
/// - `tjd_et`: Julian day in TT (Terrestrial Time). Get it from `utc_to_jd`, or `ut + deltat(ut)`.
/// - `iflag`: sum of `SEFLG_*` flags, as for `calc_ut` (e.g. `SEFLG_SPEED`, `SEFLG_SIDEREAL`, `SEFLG_EQUATORIAL`).
///
/// Returns `{ flag, error, name, data }`. `flag` is the flags used, or -1 if the star is not found.
/// `name` is "traditional name,Bayer name". `data` has the same six slots as `calc`:
/// [0] longitude, [1] latitude, [2] distance (AU), [3] to [5] speeds.
pub fn fixstar(star: &str, tjd_et: f64, iflag: i32) -> Result<FixStar> {
    star_pos(false, star, tjd_et, iflag)
}

/// Position of a fixed star at a UT Julian day.
///
/// `fixstar2_ut` is the same with faster lookup; prefer it.
///
/// - `star`: star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a catalogue line number.
///   The start of a name is enough: the first match wins.
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `iflag`: sum of `SEFLG_*` flags, as for `calc_ut` (e.g. `SEFLG_SPEED`, `SEFLG_SIDEREAL`, `SEFLG_EQUATORIAL`).
///
/// Returns `{ flag, error, name, data }`. `flag` is the flags used, or -1 if the star is not found.
/// `name` is "traditional name,Bayer name". `data` has the same six slots as `calc`:
/// [0] longitude, [1] latitude, [2] distance (AU), [3] to [5] speeds.
pub fn fixstar_ut(star: &str, tjd_ut: f64, iflag: i32) -> Result<FixStar> {
    star_pos(false, star, ut_to_tt(tjd_ut), iflag)
}

/// Visual magnitude of a fixed star.
///
/// - `star`: star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a catalogue line number.
///   The start of a name is enough: the first match wins.
///
/// Returns `{ flag, error, name, data }`. `data` is the magnitude; `flag` is -1 if not found.
pub fn fixstar_mag(star: &str) -> FixStarMag {
    star_mag(false, star)
}

/// Position of a fixed star at a TT Julian day.
///
/// Uses the built-in catalogue, or `sefstars.txt` from `set_ephe_path` if present.
///
/// - `star`: star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a sorted catalogue number.
///   Names must match exactly (case is ignored).
/// - `tjd_et`: Julian day in TT (Terrestrial Time). Get it from `utc_to_jd`, or `ut + deltat(ut)`.
/// - `iflag`: sum of `SEFLG_*` flags, as for `calc_ut` (e.g. `SEFLG_SPEED`, `SEFLG_SIDEREAL`, `SEFLG_EQUATORIAL`).
///
/// Returns `{ flag, error, name, data }`. `flag` is the flags used, or -1 if the star is not found.
/// `name` is "traditional name,Bayer name". `data` has the same six slots as `calc`:
/// [0] longitude, [1] latitude, [2] distance (AU), [3] to [5] speeds.
pub fn fixstar2(star: &str, tjd_et: f64, iflag: i32) -> Result<FixStar> {
    star_pos(true, star, tjd_et, iflag)
}

/// Position of a fixed star at a UT Julian day.
///
/// Uses the built-in catalogue, or `sefstars.txt` from `set_ephe_path` if present.
///
/// - `star`: star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a sorted catalogue number.
///   Names must match exactly (case is ignored).
/// - `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd`.
/// - `iflag`: sum of `SEFLG_*` flags, as for `calc_ut` (e.g. `SEFLG_SPEED`, `SEFLG_SIDEREAL`, `SEFLG_EQUATORIAL`).
///
/// Returns `{ flag, error, name, data }`. `flag` is the flags used, or -1 if the star is not found.
/// `name` is "traditional name,Bayer name". `data` has the same six slots as `calc`:
/// [0] longitude, [1] latitude, [2] distance (AU), [3] to [5] speeds.
pub fn fixstar2_ut(star: &str, tjd_ut: f64, iflag: i32) -> Result<FixStar> {
    star_pos(true, star, ut_to_tt(tjd_ut), iflag)
}

/// Visual magnitude of a fixed star.
///
/// - `star`: star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a sorted catalogue number.
///   Names must match exactly (case is ignored).
///
/// Returns `{ flag, error, name, data }`. `data` is the magnitude; `flag` is -1 if not found.
pub fn fixstar2_mag(star: &str) -> FixStarMag {
    star_mag(true, star)
}
