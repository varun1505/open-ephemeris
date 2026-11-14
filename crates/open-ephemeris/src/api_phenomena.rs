//! Phenomena: phases and magnitudes, orbital elements, nodes and apsides,
//! longitude crossings, and heliacal events.

use crate::api_calc::get_planet_name;
use crate::calc::f;
use crate::cross::{helio_cross_refused, helio_cross_tt, mooncross_node_tt, mooncross_tt, solcross_tt};
use crate::heliacal;
use crate::orbit::{orbit_max_min_true, orbit_supported, orbital_elements, Elements17, MaxMinTrue};
use crate::orbit_nodes::nod_aps_tt;
use crate::pheno::pheno_tt;
use crate::time::{tt_to_ut, ut_to_tt};
use crate::{ErrorKind, Result};

pub use crate::heliacal::{HeliacalPhenoResult as HeliacalPheno, HeliacalResult, VisLimitResult};
pub use crate::orbit_nodes::NodApsResult as NodAps;
pub use crate::pheno::PhenoResult as Pheno;

// --- pheno -----------------------------------------------------------------

/// Phase, elongation, apparent size and magnitude of a body at a TT Julian day.
///
/// `tjd_et`: Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// `ipl`: body number, e.g. `constants::SE_VENUS`.
///
/// `iflag`: sum of `SEFLG_*` flags, e.g. `SEFLG_TOPOCTR` (after `set_topo`).
///
/// Returns `{ flag, error, data }`. `data`: [0] phase angle (degrees), [1] illuminated fraction (0-1),
/// [2] elongation from the Sun (degrees), [3] apparent diameter (degrees), [4] visual magnitude,
/// [5] horizontal parallax (degrees; Moon only).
pub fn pheno(tjd_et: f64, ipl: i32, iflag: i32) -> Result<Pheno> {
    pheno_tt(tjd_et, ipl, iflag)
}

/// Phase, elongation, apparent size and magnitude of a body at a UT Julian day.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `ipl`: body number, e.g. `constants::SE_MOON`.
///
/// `iflag`: sum of `SEFLG_*` flags, e.g. `SEFLG_TOPOCTR` (after `set_topo`).
///
/// Returns `{ flag, error, data }`. `data`: [0] phase angle (degrees), [1] illuminated fraction (0-1),
/// [2] elongation from the Sun (degrees), [3] apparent diameter (degrees), [4] visual magnitude,
/// [5] horizontal parallax (degrees; Moon only).
pub fn pheno_ut(tjd_ut: f64, ipl: i32, iflag: i32) -> Result<Pheno> {
    pheno_tt(ut_to_tt(tjd_ut), ipl, iflag)
}

// --- nodes and apsides -------------------------------------------------------

/// Nodes and apsides (perihelion, aphelion) of a body's orbit at a TT Julian day.
///
/// `tjd_et`: Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// `ipl`: body number, e.g. `constants::SE_MARS` or `SE_MOON`.
///
/// `iflag`: sum of `SEFLG_*` flags, as for `calc`.
///
/// `method`: `constants::SE_NODBIT_MEAN` (mean elements), `SE_NODBIT_OSCU` (osculating),
/// `SE_NODBIT_OSCU_BAR` (osculating, barycentric for outer planets). Add `SE_NODBIT_FOPOINT`
/// to get the second focus instead of the aphelion.
///
/// Returns `{ flag, error, data: { ascending, descending, perihelion, aphelion } }`.
/// Each is a six-slot array like `calc` data: longitude, latitude, distance, and speeds.
/// open-ephemeris: with `SEFLG_J2000`, latitudes can differ from sweph by up to about 100".
pub fn nod_aps(tjd_et: f64, ipl: i32, iflag: i32, method: i32) -> Result<NodAps> {
    nod_aps_tt(tjd_et, ipl, iflag, method)
}

/// Nodes and apsides (perihelion, aphelion) of a body's orbit at a UT Julian day.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `ipl`: body number, e.g. `constants::SE_MARS` or `SE_MOON`.
///
/// `iflag`: sum of `SEFLG_*` flags, as for `calc`.
///
/// `method`: `constants::SE_NODBIT_MEAN`, `SE_NODBIT_OSCU` or `SE_NODBIT_OSCU_BAR`, optionally plus `SE_NODBIT_FOPOINT`.
///
/// Returns `{ flag, error, data: { ascending, descending, perihelion, aphelion } }`, each six slots like `calc` data.
pub fn nod_aps_ut(tjd_ut: f64, ipl: i32, iflag: i32, method: i32) -> Result<NodAps> {
    nod_aps_tt(ut_to_tt(tjd_ut), ipl, iflag, method)
}

// --- orbital elements --------------------------------------------------------

fn elements_error(ipl: i32) -> Option<String> {
    if orbit_supported(ipl) {
        return None;
    }
    if (15..=20).contains(&ipl) || ipl >= 10000 {
        return Some(format!("open-ephemeris: body {ipl} (asteroid) needs an engine with asteroid data"));
    }
    Some(format!("error in swe_get_orbital_elements(): object {ipl} not valid\n"))
}

/// Result of `get_orbital_elements`.
#[derive(Debug, Clone, PartialEq)]
pub struct OrbitalElements {
    pub flag: i32,
    pub error: String,
    pub data: Elements17,
}

/// Osculating orbital elements of a body at a TT Julian day.
///
/// Always heliocentric (the Moon: geocentric), on the ecliptic and equinox of J2000.
///
/// `tjd_et`: Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// `ipl`: body number, e.g. `constants::SE_MARS`.
///
/// `_iflag`: flags. Ignored, as in sweph.
///
/// Returns `{ flag, error, data }`. `data` (angles in degrees):
/// [0] semi-major axis (AU), [1] eccentricity, [2] inclination, [3] ascending node, [4] argument of perihelion,
/// [5] longitude of perihelion, [6] mean anomaly, [7] true anomaly, [8] eccentric anomaly, [9] mean longitude,
/// [10] sidereal period (years), [11] mean daily motion (deg/day), [12] tropical period (years),
/// [13] synodic period (days; negative for bodies faster than Earth), [14] time of perihelion (TT Julian day),
/// [15] perihelion distance (AU), [16] aphelion distance (AU).
/// open-ephemeris: asteroids return flag -1. Values inherit the engine's velocity error.
pub fn get_orbital_elements(tjd_et: f64, ipl: i32, _iflag: i32) -> Result<OrbitalElements> {
    if let Some(err) = elements_error(ipl) {
        return Ok(OrbitalElements { flag: -1, error: err, data: [0.0; 17] });
    }
    // sweph ignores every flag here: elements are always heliocentric (the
    // Moon: geocentric), geometric, on the ecliptic and equinox of J2000.
    Ok(OrbitalElements { flag: 0, error: String::new(), data: orbital_elements(tjd_et, ipl)? })
}

/// Result of `orbit_max_min_true_distance`. In `data`, the TypeScript field
/// `true` is `true_dist`.
#[derive(Debug, Clone, PartialEq)]
pub struct OrbitMaxMinTrueDistance {
    pub flag: i32,
    pub error: String,
    pub data: MaxMinTrue,
}

/// Largest, smallest and current distance of a body over its orbit.
///
/// `tjd_et`: Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// `ipl`: body number, e.g. `constants::SE_MARS`. The Sun gives the Earth's orbit distances.
///
/// `iflag`: 0 for distances from the Earth, or `SEFLG_HELCTR` / `SEFLG_BARYCTR` for distances from the Sun.
///
/// Returns `{ flag, error, data: { max, min, true_dist } }` in AU.
pub fn orbit_max_min_true_distance(tjd_et: f64, ipl: i32, iflag: i32) -> Result<OrbitMaxMinTrueDistance> {
    // The Sun is allowed here: its distances are those of the Earth's orbit.
    let err = if ipl == 0 { None } else { elements_error(ipl) };
    if let Some(err) = err {
        return Ok(OrbitMaxMinTrueDistance {
            flag: -1,
            error: err,
            data: MaxMinTrue { max: 0.0, min: 0.0, true_dist: 0.0 },
        });
    }
    let helio = (iflag & (f::HELCTR | f::BARYCTR)) != 0;
    Ok(OrbitMaxMinTrueDistance { flag: 0, error: String::new(), data: orbit_max_min_true(tjd_et, ipl, helio)? })
}

// --- crossings ---------------------------------------------------------------

/// Result of the crossing searches. `date` is a Julian day; on failure it is the start minus 1 and `error` is set.
#[derive(Debug, Clone, PartialEq)]
pub struct Cross {
    pub date: f64,
    pub error: String,
}

/// Result of `mooncross_node*`: the time, plus the Moon's longitude and latitude (degrees) at that time.
#[derive(Debug, Clone, PartialEq)]
pub struct NodeCross {
    pub date: f64,
    pub error: String,
    pub longitude: f64,
    pub latitude: f64,
}

/// Result of `helio_cross*`. `flag` is -1 on failure, and `date` is then 0.
#[derive(Debug, Clone, PartialEq)]
pub struct HelioCross {
    pub date: f64,
    pub flag: i32,
    pub error: String,
}

fn crossing(start: f64, found: Result<f64>) -> Result<Cross> {
    match found {
        Ok(date) => Ok(Cross { date, error: String::new() }),
        // sweph reports a failed search as a date one day before the start.
        Err(e) if e.kind == ErrorKind::Cross => Ok(Cross { date: start - 1.0, error: e.message }),
        Err(e) => Err(e),
    }
}

/// Next time the Sun reaches a given longitude, after a TT Julian day.
///
/// `x2cross`: target longitude in degrees, e.g. 0 for the March equinox.
///
/// `jd_et`: start time, Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// `flag`: flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
///
/// Returns `{ date, error }`. `date` is the crossing time in the same time scale as the input.
/// On failure `date` is the start minus 1 day and `error` explains why.
pub fn solcross(x2cross: f64, jd_et: f64, flag: i32) -> Result<Cross> {
    crossing(jd_et, solcross_tt(x2cross, jd_et, flag))
}

/// Next time the Sun reaches a given longitude, after a UT Julian day.
///
/// `x2cross`: target longitude in degrees, e.g. 0 for the March equinox, 90 for the June solstice.
///
/// `jd_ut`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `flag`: flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
///
/// Returns `{ date, error }`. `date` is the crossing time in the same time scale as the input.
/// On failure `date` is the start minus 1 day and `error` explains why.
pub fn solcross_ut(x2cross: f64, jd_ut: f64, flag: i32) -> Result<Cross> {
    crossing(jd_ut, solcross_tt(x2cross, ut_to_tt(jd_ut), flag).map(tt_to_ut))
}

/// Next time the Moon reaches a given longitude, after a TT Julian day.
///
/// `x2cross`: target longitude in degrees.
///
/// `jd_et`: start time, Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// `flag`: flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
///
/// Returns `{ date, error }`. `date` is the crossing time in the same time scale as the input.
/// On failure `date` is the start minus 1 day and `error` explains why.
pub fn mooncross(x2cross: f64, jd_et: f64, flag: i32) -> Result<Cross> {
    crossing(jd_et, mooncross_tt(x2cross, jd_et, flag))
}

/// Next time the Moon reaches a given longitude, after a UT Julian day.
///
/// `x2cross`: target longitude in degrees.
///
/// `jd_ut`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `flag`: flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
///
/// Returns `{ date, error }`. `date` is the crossing time in the same time scale as the input.
/// On failure `date` is the start minus 1 day and `error` explains why.
pub fn mooncross_ut(x2cross: f64, jd_ut: f64, flag: i32) -> Result<Cross> {
    crossing(jd_ut, mooncross_tt(x2cross, ut_to_tt(jd_ut), flag).map(tt_to_ut))
}

fn node_crossing(start: f64, ut: bool, flag: i32) -> Result<NodeCross> {
    let tt = if ut { ut_to_tt(start) } else { start };
    match mooncross_node_tt(tt, flag) {
        Ok(r) => Ok(NodeCross {
            date: if ut { tt_to_ut(r.tt) } else { r.tt },
            error: String::new(),
            longitude: r.lon,
            latitude: r.lat,
        }),
        Err(e) if e.kind == ErrorKind::Cross => {
            Ok(NodeCross { date: start - 1.0, error: e.message, longitude: 0.0, latitude: 0.0 })
        }
        Err(e) => Err(e),
    }
}

/// Next time the Moon crosses the ecliptic (a lunar node), after a TT Julian day.
///
/// `jd_et`: start time, Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// `flag`: flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
///
/// Returns `{ date, error, longitude, latitude }`. `date` is TT; longitude and latitude are the Moon's, in degrees.
pub fn mooncross_node(jd_et: f64, flag: i32) -> Result<NodeCross> {
    node_crossing(jd_et, false, flag)
}

/// Next time the Moon crosses the ecliptic (a lunar node), after a UT Julian day.
///
/// `jd_ut`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `flag`: flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
///
/// Returns `{ date, error, longitude, latitude }`. `date` is UT; longitude and latitude are the Moon's, in degrees.
pub fn mooncross_node_ut(jd_ut: f64, flag: i32) -> Result<NodeCross> {
    node_crossing(jd_ut, true, flag)
}

fn helio_crossing(ipl: i32, x2cross: f64, start: f64, flag: i32, dir: i32, ut: bool) -> Result<HelioCross> {
    if helio_cross_refused(ipl) {
        return Ok(HelioCross {
            date: 0.0,
            flag: -1,
            error: format!("swe_helio_cross: not possible for object {ipl} = {}", get_planet_name(ipl)),
        });
    }
    let tt = if ut { ut_to_tt(start) } else { start };
    match helio_cross_tt(ipl, x2cross, tt, flag, dir) {
        Ok(r) => Ok(HelioCross { date: if ut { tt_to_ut(r) } else { r }, flag: 0, error: String::new() }),
        Err(e) if e.kind == ErrorKind::Cross => Ok(HelioCross { date: 0.0, flag: -1, error: e.message }),
        Err(e) => Err(e),
    }
}

/// Next or previous time a planet reaches a heliocentric longitude, from a TT Julian day.
///
/// `ipl`: body number, e.g. `constants::SE_MARS`. Not the Sun, Moon, nodes or apogees.
///
/// `x2cross`: target heliocentric longitude in degrees.
///
/// `jd_et`: start time, Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// `flag`: flags as for `calc`. `SEFLG_BARYCTR` measures from the barycentre instead of the Sun.
///
/// `dir`: 0 or positive to search forward, negative to search backward.
///
/// Returns `{ date, flag, error }`. `date` is TT; `flag` is -1 on failure.
/// open-ephemeris: inherits the engine's velocity error, e.g. Neptune can be off by up to 17 hours.
pub fn helio_cross(ipl: i32, x2cross: f64, jd_et: f64, flag: i32, dir: i32) -> Result<HelioCross> {
    helio_crossing(ipl, x2cross, jd_et, flag, dir, false)
}

/// Next or previous time a planet reaches a heliocentric longitude, from a UT Julian day.
///
/// `ipl`: body number, e.g. `constants::SE_MARS`. Not the Sun, Moon, nodes or apogees.
///
/// `x2cross`: target heliocentric longitude in degrees.
///
/// `jd_ut`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `flag`: flags as for `calc`. `SEFLG_BARYCTR` measures from the barycentre instead of the Sun.
///
/// `dir`: 0 or positive to search forward, negative to search backward.
///
/// Returns `{ date, flag, error }`. `date` is UT; `flag` is -1 on failure.
/// open-ephemeris: inherits the engine's velocity error, e.g. Neptune can be off by up to 17 hours.
pub fn helio_cross_ut(ipl: i32, x2cross: f64, jd_ut: f64, flag: i32, dir: i32) -> Result<HelioCross> {
    helio_crossing(ipl, x2cross, jd_ut, flag, dir, true)
}

// --- heliacal events -----------------------------------------------------------

/// `[longitude, latitude, elevation]`.
pub type Geo = [f64; 3];
/// `[pressure, temperature, relative humidity, extinction]`.
pub type Atm = [f64; 4];
/// `[age, Snellen ratio, binocular, magnification, aperture, transmission]`.
pub type Obs = [f64; 6];

/// Next heliacal rising, setting or similar visibility event of a planet or star.
///
/// `tjd_ut`: start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `dgeo`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
///
/// `datm`: `[pressure hPa, temperature °C, relative humidity %, extinction]`. The last value is the
/// extinction coefficient if below 1, or the meteorological range in km if 1 or more. Zeros take defaults.
///
/// `dobs`: `[age years, Snellen ratio, binocular (1) or monocular (0), telescope magnification,
/// aperture mm, optical transmission]`. Only read with `SE_HELFLAG_OPTICAL_PARAMS`; otherwise
/// age and Snellen ratio are used (0 takes defaults).
///
/// `object_name`: planet name (e.g. "venus", "moon") or fixed-star name (e.g. "sirius").
///
/// `event_type`: `constants::SE_HELIACAL_RISING` (morning first), `SE_HELIACAL_SETTING` (evening last),
/// `SE_EVENING_FIRST`, `SE_MORNING_LAST`, `SE_ACRONYCHAL_RISING` or `SE_ACRONYCHAL_SETTING`.
///
/// `hel_flag`: ephemeris flag (`SEFLG_SWIEPH`), plus `SE_HELFLAG_*` options such as `SE_HELFLAG_HIGH_PRECISION`,
/// `SE_HELFLAG_OPTICAL_PARAMS`, `SE_HELFLAG_LONG_SEARCH`.
///
/// Returns `{ flag, error, data }`. `data`: [0] first visible, [1] best visibility, [2] last visible,
/// as UT Julian days. `flag` is -1 on failure.
/// open-ephemeris: `SE_HELFLAG_AV` falls back to the default method.
pub fn heliacal_ut(
    tjd_ut: f64, dgeo: Geo, datm: Atm, dobs: Obs, object_name: &str, event_type: i32, hel_flag: i32,
) -> Result<HeliacalResult> {
    heliacal::heliacal_ut(tjd_ut, dgeo, datm, dobs, object_name, event_type, hel_flag)
}

/// Detailed visibility values for a heliacal event at a given time.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `dgeo`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
///
/// `datm`: `[pressure hPa, temperature °C, relative humidity %, extinction]`. The last value is the
/// extinction coefficient if below 1, or the meteorological range in km if 1 or more. Zeros take defaults.
///
/// `dobs`: `[age years, Snellen ratio, binocular (1) or monocular (0), telescope magnification,
/// aperture mm, optical transmission]`. Only read with `SE_HELFLAG_OPTICAL_PARAMS`; otherwise
/// age and Snellen ratio are used (0 takes defaults).
///
/// `object_name`: planet name (e.g. "venus", "moon") or fixed-star name (e.g. "sirius").
///
/// `event_type`: `constants::SE_HELIACAL_RISING`, `SE_HELIACAL_SETTING`, `SE_EVENING_FIRST`, `SE_MORNING_LAST`, ...
///
/// `hel_flag`: ephemeris flag (`SEFLG_SWIEPH`), plus `SE_HELFLAG_*` options such as `SE_HELFLAG_HIGH_PRECISION`,
/// `SE_HELFLAG_OPTICAL_PARAMS`, `SE_HELFLAG_LONG_SEARCH`.
///
/// Returns `{ flag, error, data }`. `data` has 30 slots
/// (altitudes, azimuths, arcus visionis, rise times, and so on).
/// open-ephemeris: the Yallop crescent slots and `minTAV` are not filled.
pub fn heliacal_pheno_ut(
    tjd_ut: f64, dgeo: Geo, datm: Atm, dobs: Obs, object_name: &str, event_type: i32, hel_flag: i32,
) -> Result<HeliacalPheno> {
    // The core always fills exactly 30 slots.
    heliacal::heliacal_pheno_ut(tjd_ut, dgeo, datm, dobs, object_name, event_type, hel_flag)
}

/// Faintest magnitude visible at a time and place, and whether an object is visible.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `dgeo`: `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
///
/// `datm`: `[pressure hPa, temperature °C, relative humidity %, extinction]`. The last value is the
/// extinction coefficient if below 1, or the meteorological range in km if 1 or more. Zeros take defaults.
///
/// `dobs`: `[age years, Snellen ratio, binocular (1) or monocular (0), telescope magnification,
/// aperture mm, optical transmission]`. Only read with `SE_HELFLAG_OPTICAL_PARAMS`; otherwise
/// age and Snellen ratio are used (0 takes defaults).
///
/// `objectname`: planet name (e.g. "venus", "moon") or fixed-star name (e.g. "sirius").
///
/// `helflag`: ephemeris flag (`SEFLG_SWIEPH`), plus `SE_HELFLAG_*` options such as `SE_HELFLAG_HIGH_PRECISION`,
/// `SE_HELFLAG_OPTICAL_PARAMS`, `SE_HELFLAG_LONG_SEARCH`. Add `SE_HELFLAG_VISLIM_DARK` / `VISLIM_NOMOON` to ignore the Sun / Moon.
///
/// Returns `{ flag, error, data }`. `data`: [0] limiting magnitude, [1] object altitude, [2] object azimuth,
/// [3] Sun altitude, [4] Sun azimuth, [5] Moon altitude, [6] Moon azimuth, [7] object's magnitude.
/// Angles in degrees. `flag` is -1 on error, -2 if the object is below the horizon.
pub fn vis_limit_mag(
    tjd_ut: f64, dgeo: Geo, datm: Atm, dobs: Obs, objectname: &str, helflag: i32,
) -> Result<VisLimitResult> {
    heliacal::vis_limit_mag(tjd_ut, dgeo, datm, dobs, objectname, helflag)
}
