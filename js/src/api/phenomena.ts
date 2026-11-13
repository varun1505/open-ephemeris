/**
 * Phenomena: phases and magnitudes, orbital elements, nodes and apsides,
 * longitude crossings, and heliacal events.
 */

import { call } from '../core.ts';
import type {
  Elements17, HeliacalPhenoData, HeliacalResult, NodApsResult, PhenoResult, VisLimitResult,
} from './types.ts';

export type { PhenoResult as Pheno } from './types.ts';
export type { NodApsResult as NodAps } from './types.ts';

// --- pheno -----------------------------------------------------------------

/**
 * Phase, elongation, apparent size and magnitude of a body at a TT Julian day.
 *
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param ipl Body number, e.g. `constants.SE_VENUS`.
 * @param iflag Sum of `SEFLG_*` flags, e.g. `SEFLG_TOPOCTR` (after `set_topo`).
 * @returns `{ flag, error, data }`. `data`: [0] phase angle (degrees), [1] illuminated fraction (0-1),
 *   [2] elongation from the Sun (degrees), [3] apparent diameter (degrees), [4] visual magnitude,
 *   [5] horizontal parallax (degrees; Moon only).
 */
export function pheno(tjd_et: number, ipl: number, iflag: number): PhenoResult {
  return call('pheno', [tjd_et, ipl, iflag]);
}

/**
 * Phase, elongation, apparent size and magnitude of a body at a UT Julian day.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Body number, e.g. `constants.SE_MOON`.
 * @param iflag Sum of `SEFLG_*` flags, e.g. `SEFLG_TOPOCTR` (after `set_topo`).
 * @returns `{ flag, error, data }`. `data`: [0] phase angle (degrees), [1] illuminated fraction (0-1),
 *   [2] elongation from the Sun (degrees), [3] apparent diameter (degrees), [4] visual magnitude,
 *   [5] horizontal parallax (degrees; Moon only).
 */
export function pheno_ut(tjd_ut: number, ipl: number, iflag: number): PhenoResult {
  return call('pheno_ut', [tjd_ut, ipl, iflag]);
}

// --- nodes and apsides -------------------------------------------------------

/**
 * Nodes and apsides (perihelion, aphelion) of a body's orbit at a TT Julian day.
 *
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param ipl Body number, e.g. `constants.SE_MARS` or `SE_MOON`.
 * @param iflag Sum of `SEFLG_*` flags, as for `calc`.
 * @param method `constants.SE_NODBIT_MEAN` (mean elements), `SE_NODBIT_OSCU` (osculating),
 *   `SE_NODBIT_OSCU_BAR` (osculating, barycentric for outer planets). Add `SE_NODBIT_FOPOINT`
 *   to get the second focus instead of the aphelion.
 * @returns `{ flag, error, data: { ascending, descending, perihelion, aphelion } }`.
 *   Each is a six-slot array like `calc` data: longitude, latitude, distance, and speeds.
 *   open-ephemeris: with `SEFLG_J2000`, latitudes can differ from sweph by up to about 100".
 */
export function nod_aps(tjd_et: number, ipl: number, iflag: number, method: number): NodApsResult {
  return call('nod_aps', [tjd_et, ipl, iflag, method]);
}

/**
 * Nodes and apsides (perihelion, aphelion) of a body's orbit at a UT Julian day.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Body number, e.g. `constants.SE_MARS` or `SE_MOON`.
 * @param iflag Sum of `SEFLG_*` flags, as for `calc`.
 * @param method `constants.SE_NODBIT_MEAN`, `SE_NODBIT_OSCU` or `SE_NODBIT_OSCU_BAR`, optionally plus `SE_NODBIT_FOPOINT`.
 * @returns `{ flag, error, data: { ascending, descending, perihelion, aphelion } }`, each six slots like `calc` data.
 */
export function nod_aps_ut(tjd_ut: number, ipl: number, iflag: number, method: number): NodApsResult {
  return call('nod_aps_ut', [tjd_ut, ipl, iflag, method]);
}

// --- orbital elements --------------------------------------------------------

/**
 * Osculating orbital elements of a body at a TT Julian day.
 *
 * Always heliocentric (the Moon: geocentric), on the ecliptic and equinox of J2000.
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param ipl Body number, e.g. `constants.SE_MARS`.
 * @param _iflag Flags. Ignored, as in sweph.
 * @returns `{ flag, error, data }`. `data` (angles in degrees):
 *   [0] semi-major axis (AU), [1] eccentricity, [2] inclination, [3] ascending node, [4] argument of perihelion,
 *   [5] longitude of perihelion, [6] mean anomaly, [7] true anomaly, [8] eccentric anomaly, [9] mean longitude,
 *   [10] sidereal period (years), [11] mean daily motion (deg/day), [12] tropical period (years),
 *   [13] synodic period (days; negative for bodies faster than Earth), [14] time of perihelion (TT Julian day),
 *   [15] perihelion distance (AU), [16] aphelion distance (AU).
 *   open-ephemeris: asteroids return flag -1. Values inherit the engine's velocity error.
 */
export function get_orbital_elements(
  tjd_et: number, ipl: number, _iflag: number,
): { flag: number; error: string; data: Elements17 } {
  return call('get_orbital_elements', [tjd_et, ipl, _iflag]);
}

/**
 * Largest, smallest and current distance of a body over its orbit.
 *
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param ipl Body number, e.g. `constants.SE_MARS`. The Sun gives the Earth's orbit distances.
 * @param iflag 0 for distances from the Earth, or `SEFLG_HELCTR` / `SEFLG_BARYCTR` for distances from the Sun.
 * @returns `{ flag, error, data: { max, min, true } }` in AU.
 */
export function orbit_max_min_true_distance(
  tjd_et: number, ipl: number, iflag: number,
): { flag: number; error: string; data: { max: number; min: number; true: number } } {
  return call('orbit_max_min_true_distance', [tjd_et, ipl, iflag]);
}

// --- crossings ---------------------------------------------------------------

/**
 * Result of the crossing searches. `date` is a Julian day; on failure it is the start minus 1 and `error` is set.
 */
export interface Cross { date: number; error: string }
/**
 * Result of `mooncross_node*`: the time, plus the Moon's longitude and latitude (degrees) at that time.
 */
export interface NodeCross extends Cross { longitude: number; latitude: number }

/**
 * Next time the Sun reaches a given longitude, after a TT Julian day.
 *
 * @param x2cross Target longitude in degrees, e.g. 0 for the March equinox.
 * @param jd_et Start time, Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param flag Flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
 * @returns `{ date, error }`. `date` is the crossing time in the same time scale as the input.
 *   On failure `date` is the start minus 1 day and `error` explains why.
 */
export function solcross(x2cross: number, jd_et: number, flag: number): Cross {
  return call('solcross', [x2cross, jd_et, flag]);
}

/**
 * Next time the Sun reaches a given longitude, after a UT Julian day.
 *
 * @param x2cross Target longitude in degrees, e.g. 0 for the March equinox, 90 for the June solstice.
 * @param jd_ut Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param flag Flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
 * @returns `{ date, error }`. `date` is the crossing time in the same time scale as the input.
 *   On failure `date` is the start minus 1 day and `error` explains why.
 * @example
 * const { date } = solcross_ut(0, julday(2024, 1, 1, 0, constants.SE_GREG_CAL), 0);
 * revjul(date, constants.SE_GREG_CAL); // 2024 March equinox, UT
 */
export function solcross_ut(x2cross: number, jd_ut: number, flag: number): Cross {
  return call('solcross_ut', [x2cross, jd_ut, flag]);
}

/**
 * Next time the Moon reaches a given longitude, after a TT Julian day.
 *
 * @param x2cross Target longitude in degrees.
 * @param jd_et Start time, Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param flag Flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
 * @returns `{ date, error }`. `date` is the crossing time in the same time scale as the input.
 *   On failure `date` is the start minus 1 day and `error` explains why.
 */
export function mooncross(x2cross: number, jd_et: number, flag: number): Cross {
  return call('mooncross', [x2cross, jd_et, flag]);
}

/**
 * Next time the Moon reaches a given longitude, after a UT Julian day.
 *
 * @param x2cross Target longitude in degrees.
 * @param jd_ut Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param flag Flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
 * @returns `{ date, error }`. `date` is the crossing time in the same time scale as the input.
 *   On failure `date` is the start minus 1 day and `error` explains why.
 * @example
 * const sun = calc_ut(jd, constants.SE_SUN, 0).data[0];
 * const newMoon = mooncross_ut(sun, jd, 0).date; // rough: the Sun moves meanwhile
 */
export function mooncross_ut(x2cross: number, jd_ut: number, flag: number): Cross {
  return call('mooncross_ut', [x2cross, jd_ut, flag]);
}

/**
 * Next time the Moon crosses the ecliptic (a lunar node), after a TT Julian day.
 *
 * @param jd_et Start time, Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param flag Flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
 * @returns `{ date, error, longitude, latitude }`. `date` is TT; longitude and latitude are the Moon's, in degrees.
 */
export function mooncross_node(jd_et: number, flag: number): NodeCross {
  return call('mooncross_node', [jd_et, flag]);
}

/**
 * Next time the Moon crosses the ecliptic (a lunar node), after a UT Julian day.
 *
 * @param jd_ut Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param flag Flags as for `calc`: e.g. `SEFLG_SIDEREAL` for a sidereal longitude, `SEFLG_EQUATORIAL` for right ascension.
 * @returns `{ date, error, longitude, latitude }`. `date` is UT; longitude and latitude are the Moon's, in degrees.
 */
export function mooncross_node_ut(jd_ut: number, flag: number): NodeCross {
  return call('mooncross_node_ut', [jd_ut, flag]);
}

/**
 * Next or previous time a planet reaches a heliocentric longitude, from a TT Julian day.
 *
 * @param ipl Body number, e.g. `constants.SE_MARS`. Not the Sun, Moon, nodes or apogees.
 * @param x2cross Target heliocentric longitude in degrees.
 * @param jd_et Start time, Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param flag Flags as for `calc`. `SEFLG_BARYCTR` measures from the barycentre instead of the Sun.
 * @param dir 0 or positive to search forward, negative to search backward.
 * @returns `{ date, flag, error }`. `date` is TT; `flag` is -1 on failure.
 *   open-ephemeris: inherits the engine's velocity error, e.g. Neptune can be off by up to 17 hours.
 */
export function helio_cross(ipl: number, x2cross: number, jd_et: number, flag: number, dir: number): Cross & { flag: number } {
  return call('helio_cross', [ipl, x2cross, jd_et, flag, dir]);
}

/**
 * Next or previous time a planet reaches a heliocentric longitude, from a UT Julian day.
 *
 * @param ipl Body number, e.g. `constants.SE_MARS`. Not the Sun, Moon, nodes or apogees.
 * @param x2cross Target heliocentric longitude in degrees.
 * @param jd_ut Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param flag Flags as for `calc`. `SEFLG_BARYCTR` measures from the barycentre instead of the Sun.
 * @param dir 0 or positive to search forward, negative to search backward.
 * @returns `{ date, flag, error }`. `date` is UT; `flag` is -1 on failure.
 *   open-ephemeris: inherits the engine's velocity error, e.g. Neptune can be off by up to 17 hours.
 */
export function helio_cross_ut(ipl: number, x2cross: number, jd_ut: number, flag: number, dir: number): Cross & { flag: number } {
  return call('helio_cross_ut', [ipl, x2cross, jd_ut, flag, dir]);
}

// --- heliacal events -----------------------------------------------------------

export type { HeliacalPhenoData } from './types.ts';
/**
 * Result of `heliacal_pheno_ut`. `data` holds 30 visibility values; see `HeliacalPhenoData`.
 */
export interface HeliacalPheno { flag: number; error: string; data: HeliacalPhenoData }

type Geo = [number, number, number];
type Atm = [number, number, number, number];
type Obs = [number, number, number, number, number, number];

/**
 * Next heliacal rising, setting or similar visibility event of a planet or star.
 *
 * @param tjd_ut Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param dgeo `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param datm `[pressure hPa, temperature °C, relative humidity %, extinction]`. The last value is the
 *   extinction coefficient if below 1, or the meteorological range in km if 1 or more. Zeros take defaults.
 * @param dobs `[age years, Snellen ratio, binocular (1) or monocular (0), telescope magnification,
 *   aperture mm, optical transmission]`. Only read with `SE_HELFLAG_OPTICAL_PARAMS`; otherwise
 *   age and Snellen ratio are used (0 takes defaults).
 * @param object_name Planet name (e.g. "venus", "moon") or fixed-star name (e.g. "sirius").
 * @param event_type `constants.SE_HELIACAL_RISING` (morning first), `SE_HELIACAL_SETTING` (evening last),
 *   `SE_EVENING_FIRST`, `SE_MORNING_LAST`, `SE_ACRONYCHAL_RISING` or `SE_ACRONYCHAL_SETTING`.
 * @param hel_flag Ephemeris flag (`SEFLG_SWIEPH`), plus `SE_HELFLAG_*` options such as `SE_HELFLAG_HIGH_PRECISION`,
 *   `SE_HELFLAG_OPTICAL_PARAMS`, `SE_HELFLAG_LONG_SEARCH`.
 * @returns `{ flag, error, data }`. `data`: [0] first visible, [1] best visibility, [2] last visible,
 *   as UT Julian days. `flag` is -1 on failure.
 *   open-ephemeris: `SE_HELFLAG_AV` falls back to the default method.
 */
export function heliacal_ut(
  tjd_ut: number, dgeo: Geo, datm: Atm, dobs: Obs, object_name: string, event_type: number, hel_flag: number,
): HeliacalResult {
  return call('heliacal_ut', [tjd_ut, dgeo, datm, dobs, object_name, event_type, hel_flag]);
}

/**
 * Detailed visibility values for a heliacal event at a given time.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param dgeo `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param datm `[pressure hPa, temperature °C, relative humidity %, extinction]`. The last value is the
 *   extinction coefficient if below 1, or the meteorological range in km if 1 or more. Zeros take defaults.
 * @param dobs `[age years, Snellen ratio, binocular (1) or monocular (0), telescope magnification,
 *   aperture mm, optical transmission]`. Only read with `SE_HELFLAG_OPTICAL_PARAMS`; otherwise
 *   age and Snellen ratio are used (0 takes defaults).
 * @param object_name Planet name (e.g. "venus", "moon") or fixed-star name (e.g. "sirius").
 * @param event_type `constants.SE_HELIACAL_RISING`, `SE_HELIACAL_SETTING`, `SE_EVENING_FIRST`, `SE_MORNING_LAST`, ...
 * @param hel_flag Ephemeris flag (`SEFLG_SWIEPH`), plus `SE_HELFLAG_*` options such as `SE_HELFLAG_HIGH_PRECISION`,
 *   `SE_HELFLAG_OPTICAL_PARAMS`, `SE_HELFLAG_LONG_SEARCH`.
 * @returns `{ flag, error, data }`. `data` has 30 slots, labelled in `HeliacalPhenoData`
 *   (altitudes, azimuths, arcus visionis, rise times, and so on).
 *   open-ephemeris: the Yallop crescent slots and `minTAV` are not filled.
 */
export function heliacal_pheno_ut(
  tjd_ut: number, dgeo: Geo, datm: Atm, dobs: Obs, object_name: string, event_type: number, hel_flag: number,
): HeliacalPheno {
  return call('heliacal_pheno_ut', [tjd_ut, dgeo, datm, dobs, object_name, event_type, hel_flag]);
}

/**
 * Faintest magnitude visible at a time and place, and whether an object is visible.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param dgeo `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param datm `[pressure hPa, temperature °C, relative humidity %, extinction]`. The last value is the
 *   extinction coefficient if below 1, or the meteorological range in km if 1 or more. Zeros take defaults.
 * @param dobs `[age years, Snellen ratio, binocular (1) or monocular (0), telescope magnification,
 *   aperture mm, optical transmission]`. Only read with `SE_HELFLAG_OPTICAL_PARAMS`; otherwise
 *   age and Snellen ratio are used (0 takes defaults).
 * @param objectname Planet name (e.g. "venus", "moon") or fixed-star name (e.g. "sirius").
 * @param helflag Ephemeris flag (`SEFLG_SWIEPH`), plus `SE_HELFLAG_*` options such as `SE_HELFLAG_HIGH_PRECISION`,
 *   `SE_HELFLAG_OPTICAL_PARAMS`, `SE_HELFLAG_LONG_SEARCH`. Add `SE_HELFLAG_VISLIM_DARK` / `VISLIM_NOMOON` to ignore the Sun / Moon.
 * @returns `{ flag, error, data }`. `data`: [0] limiting magnitude, [1] object altitude, [2] object azimuth,
 *   [3] Sun altitude, [4] Sun azimuth, [5] Moon altitude, [6] Moon azimuth, [7] object's magnitude.
 *   Angles in degrees. `flag` is -1 on error, -2 if the object is below the horizon.
 */
export function vis_limit_mag(
  tjd_ut: number, dgeo: Geo, datm: Atm, dobs: Obs, objectname: string, helflag: number,
): VisLimitResult {
  return call('vis_limit_mag', [tjd_ut, dgeo, datm, dobs, objectname, helflag]);
}
