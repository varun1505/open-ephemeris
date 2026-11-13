/**
 * Solar and lunar eclipses, and occultations by the Moon (the swe_sol_eclipse_*,
 * swe_lun_eclipse_* and swe_lun_occult_* family).
 *
 * The geometry follows Meeus ("Astronomical Algorithms", ch. 54-55) and the
 * Besselian-element method of the Explanatory Supplement. Return shapes and
 * flag values follow sweph.
 */

import { call } from '../core.ts';
import type {
  EclipseAttributes, EclipseAttributes2, EclipseCoords, EclipseTimes, EclipseTimes2, EclipseTimes3, EclipseTimes4,
  LunEclipseAttributes, LunEclipseAttributes2,
} from './types.ts';

export type {
  EclipseAttributes, EclipseAttributes2, EclipseCoords, EclipseTimes, EclipseTimes2, EclipseTimes3, EclipseTimes4,
  LunEclipseAttributes, LunEclipseAttributes2,
} from './types.ts';

// ---- result types (same names and tuple lengths as sweph's declarations) ----

/**
 * Result of `sol_eclipse_when_glob` and `lun_occult_when_glob`. Times in `data` are UT Julian days.
 */
export interface EclipseWhenGlob { flag: number; error: string; data: EclipseTimes3 }
/**
 * Result of `sol_eclipse_how`. `data` holds the local circumstances (magnitude, obscuration, saros).
 */
export interface SolEclipseHow { flag: number; error: string; data: EclipseAttributes2 }
/**
 * Result of `sol_eclipse_when_loc`. `data`: contact times (UT). `attributes`: circumstances at maximum.
 */
export interface SolEclipseWhenLoc { flag: number; error: string; data: EclipseTimes4; attributes: EclipseAttributes2 }
/**
 * Result of `sol_eclipse_where`. `data[0]`, `data[1]`: longitude and latitude of the central line.
 */
export interface SolEclipseWhere { flag: number; error: string; data: EclipseCoords; attributes: EclipseAttributes2 }
/**
 * Result of `lun_occult_when_loc`. `data`: contact times (UT). `attributes`: circumstances at maximum.
 */
export interface LunOccultWhenLoc { flag: number; error: string; data: EclipseTimes4; attributes: EclipseAttributes }
/**
 * Result of `lun_occult_where`. `data[0]`, `data[1]`: longitude and latitude of the central line.
 */
export interface LunOccultWhere { flag: number; error: string; data: EclipseCoords; attributes: LunEclipseAttributes2 }
/**
 * Result of `lun_eclipse_when`. Times in `data` are UT Julian days; 0 for phases that do not occur.
 */
export interface LunEclipseWhen { flag: number; error: string; data: EclipseTimes }
/**
 * Result of `lun_eclipse_how`. `data` holds magnitudes and the Moon's position.
 */
export interface LunEclipseHow { flag: number; error: string; data: LunEclipseAttributes }
/**
 * Result of `lun_eclipse_when_loc`. `data`: phase times plus moonrise and moonset (UT).
 */
export interface LunEclipseWhenLoc { flag: number; error: string; data: EclipseTimes2; attributes: LunEclipseAttributes }

type Geopos = [longitude: number, latitude: number, elevation: number];

// --- argument checks, with sweph's TypeError messages ---------------------------------

const JD_UT = 'julian day in universal time', EPH = 'ephemeris flag', ECL_TYPE = 'eclipse type';
const BACK = 'backwards search', IPL = 'target object ID';

function argc(args: IArguments, names: string[]): void {
  if (args.length < names.length) throw new TypeError(`Expecting ${names.length} arguments: ${names.join(', ')}`);
}
function num(v: unknown, pos: number, what: string): void {
  if (typeof v !== 'number') throw new TypeError(`Argument ${pos} should be a number - ${what}`);
}
function bool(v: unknown, pos: number): void {
  if (typeof v !== 'boolean') throw new TypeError(`Argument ${pos} should be a boolean - ${BACK}`);
}
function geo(v: unknown, pos: number): void {
  if (!Array.isArray(v) || v.length < 3 || !v.slice(0, 3).every((x) => typeof x === 'number')) {
    throw new TypeError(`Argument ${pos} should be an array of 3 numbers - geographic coordinates [longitude, latitude, elevation]`);
  }
}
function star(v: unknown, pos: number): void {
  if (v !== null && typeof v !== 'string') throw new TypeError(`Argument ${pos} should be a string or NULL - target star name`);
}

// --- solar eclipses ------------------------------------------------------------------

/**
 * Next solar eclipse anywhere on Earth, after (or before) a given time.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param ifltype Eclipse types to accept, or 0 for any: `constants.SE_ECL_TOTAL`, `SE_ECL_ANNULAR`, `SE_ECL_PARTIAL`,
 *   `SE_ECL_ANNULAR_TOTAL` (hybrid), optionally combined with `SE_ECL_CENTRAL` / `SE_ECL_NONCENTRAL`.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data }`. `flag` is the eclipse type (`SE_ECL_TOTAL`, `SE_ECL_ANNULAR`, `SE_ECL_PARTIAL`, `SE_ECL_ANNULAR_TOTAL`,
 *   plus `SE_ECL_CENTRAL` or `SE_ECL_NONCENTRAL`), or -1 on error (read `error`).
 *   `data` (UT Julian days, 0 if not applicable): [0] maximum, [1] local noon of the eclipse, [2] start, [3] end,
 *   [4] totality start, [5] totality end, [6] central line start, [7] central line end,
 *   [8] annular becomes total, [9] total becomes annular.
 */
export function sol_eclipse_when_glob(tjd_start: number, ifl: number, ifltype: number, backwards: boolean): EclipseWhenGlob {
  argc(arguments, ['tjd_start', 'ifl', 'ifltype', 'backward']);
  num(tjd_start, 1, JD_UT); num(ifl, 2, EPH); num(ifltype, 3, ECL_TYPE); bool(backwards, 4);
  return call('sol_eclipse_when_glob', [tjd_start, ifl, ifltype, backwards]);
}

/**
 * Where on Earth a solar eclipse is central (or greatest) at a given time.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @returns `{ flag, error, data, attributes }`. `flag` is the eclipse type, or 0 if no eclipse at that time.
 *   `data`: [0] longitude, [1] latitude of the central line (or nearest point), degrees. Slots 2-9 are 0.
 *   `attributes`: [0] fraction of the Sun's diameter covered, [1] Moon/Sun diameter ratio,
 *   [2] fraction of the Sun's disc covered (obscuration), [3] umbra diameter (km), [4] Sun azimuth,
 *   [5] Sun true altitude, [6] Sun apparent altitude, [7] Moon-Sun separation (degrees),
 *   [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
 */
export function sol_eclipse_where(tjd_ut: number, ifl: number): SolEclipseWhere {
  argc(arguments, ['tjd_ut', 'ifl']);
  num(tjd_ut, 1, JD_UT); num(ifl, 2, EPH);
  return call('sol_eclipse_where', [tjd_ut, ifl]);
}

/**
 * Circumstances of a solar eclipse at a given time and place.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @returns `{ flag, error, data }`. `flag` is 0 if no eclipse is visible there, otherwise the type plus `SE_ECL_VISIBLE`.
 *   `data` uses the same 11 slots as `attributes` below.
 *   `attributes`: [0] fraction of the Sun's diameter covered, [1] Moon/Sun diameter ratio,
 *   [2] fraction of the Sun's disc covered (obscuration), [3] umbra diameter (km), [4] Sun azimuth,
 *   [5] Sun true altitude, [6] Sun apparent altitude, [7] Moon-Sun separation (degrees),
 *   [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
 */
export function sol_eclipse_how(tjd_ut: number, ifl: number, geopos: Geopos): SolEclipseHow {
  argc(arguments, ['tjd_ut', 'ifl', 'geopos']);
  num(tjd_ut, 1, JD_UT); num(ifl, 2, EPH); geo(geopos, 3);
  return call('sol_eclipse_how', [tjd_ut, ifl, geopos]);
}

/**
 * Next solar eclipse visible from a given place.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data, attributes }`. `flag` holds the eclipse type plus `SE_ECL_VISIBLE`, `SE_ECL_MAX_VISIBLE` and `SE_ECL_1ST_VISIBLE` ...
 *   `SE_ECL_4TH_VISIBLE` for the parts that can be seen; -1 on error.
 *   `data` (UT Julian days, 0 if none): [0] maximum, [1] first contact, [2] second contact, [3] third contact,
 *   [4] fourth contact, [5] sunrise during the eclipse, [6] sunset during the eclipse.
 *   If the maximum is below the horizon, [0] is the sunrise or sunset instead.
 *   `attributes`: [0] fraction of the Sun's diameter covered, [1] Moon/Sun diameter ratio,
 *   [2] fraction of the Sun's disc covered (obscuration), [3] umbra diameter (km), [4] Sun azimuth,
 *   [5] Sun true altitude, [6] Sun apparent altitude, [7] Moon-Sun separation (degrees),
 *   [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
 * @example
 * const geo: [number, number, number] = [73.86, 18.52, 560];
 * const ecl = sol_eclipse_when_loc(jd, constants.SEFLG_SWIEPH, geo, false);
 * const maxUT = ecl.data[0], magnitude = ecl.attributes[0];
 */
export function sol_eclipse_when_loc(tjd_start: number, ifl: number, geopos: Geopos, backwards: boolean): SolEclipseWhenLoc {
  argc(arguments, ['tjd_start', 'ifl', 'geopos', 'backward']);
  num(tjd_start, 1, JD_UT); num(ifl, 2, EPH); geo(geopos, 3); bool(backwards, 4);
  return call('sol_eclipse_when_loc', [tjd_start, ifl, geopos, backwards]);
}

// --- occultations ------------------------------------------------------------------

/**
 * Next occultation of a planet or star by the Moon, anywhere on Earth.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Occulted body number, e.g. `constants.SE_VENUS`. Ignored when `starname` is set.
 * @param starname Fixed-star name (e.g. "Regulus"), or null to use `ipl`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param ifltype Eclipse types to accept, or 0 for any: `constants.SE_ECL_TOTAL`, `SE_ECL_ANNULAR`, `SE_ECL_PARTIAL`,
 *   `SE_ECL_ANNULAR_TOTAL` (hybrid), optionally combined with `SE_ECL_CENTRAL` / `SE_ECL_NONCENTRAL`.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data }`, with the same slots as `sol_eclipse_when_glob`.
 */
export function lun_occult_when_glob(
  tjd_start: number, ipl: number, starname: string | null, ifl: number, ifltype: number, backwards: boolean,
): EclipseWhenGlob {
  argc(arguments, ['tjd_start', 'ipl', 'starname', 'ifl', 'ifltype', 'backward']);
  num(tjd_start, 1, JD_UT); num(ipl, 2, IPL); star(starname, 3); num(ifl, 4, EPH); num(ifltype, 5, ECL_TYPE); bool(backwards, 6);
  return call('lun_occult_when_glob', [tjd_start, ipl, starname, ifl, ifltype, backwards]);
}

/**
 * Next occultation of a planet or star by the Moon, visible from a given place.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Occulted body number, e.g. `constants.SE_VENUS`. Ignored when `starname` is set.
 * @param starname Fixed-star name (e.g. "Regulus"), or null to use `ipl`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data, attributes }`. `flag` holds the eclipse type plus `SE_ECL_VISIBLE`, `SE_ECL_MAX_VISIBLE` and `SE_ECL_1ST_VISIBLE` ...
 *   `SE_ECL_4TH_VISIBLE` for the parts that can be seen; -1 on error.
 *   `SE_ECL_OCC_BEG_DAYLIGHT` / `SE_ECL_OCC_END_DAYLIGHT` mean the Sun is up at the start / end.
 *   `data` (UT): [0] maximum, [1]-[4] contacts 1-4, [5] rising and [6] setting of the object during the event.
 *   `attributes`: [0] fraction of the object's diameter covered, [1] Moon/object diameter ratio,
 *   [2] fraction of the disc covered, [3] umbra diameter (km), [4] object azimuth, [5] true altitude,
 *   [6] apparent altitude, [7] separation from the Moon (degrees).
 */
export function lun_occult_when_loc(
  tjd_start: number, ipl: number, starname: string | null, ifl: number, geopos: Geopos, backwards: boolean,
): LunOccultWhenLoc {
  argc(arguments, ['tjd_start', 'ipl', 'starname', 'ifl', 'geopos', 'backward']);
  num(tjd_start, 1, JD_UT); num(ipl, 2, IPL); star(starname, 3); num(ifl, 4, EPH); geo(geopos, 5); bool(backwards, 6);
  return call('lun_occult_when_loc', [tjd_start, ipl, starname, ifl, geopos, backwards]);
}

/**
 * Where on Earth an occultation by the Moon is central at a given time.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Occulted body number, e.g. `constants.SE_VENUS`. Ignored when `starname` is set.
 * @param starname Fixed-star name (e.g. "Regulus"), or null to use `ipl`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @returns `{ flag, error, data, attributes }`. `flag` is the type, 0 if none at that time, -1 on error.
 *   `data`: [0] longitude, [1] latitude of the central line, degrees. Slots 2-9 are 0.
 *   `attributes`: [0] fraction of the object's diameter covered, [1] Moon/object diameter ratio,
 *   [2] fraction of the disc covered, [3] umbra diameter (km), [4] object azimuth, [5] true altitude,
 *   [6] apparent altitude, [7] separation from the Moon (degrees).
 */
export function lun_occult_where(tjd_ut: number, ipl: number, starname: string | null, ifl: number): LunOccultWhere {
  argc(arguments, ['tjd_ut', 'ipl', 'starname', 'ifl']);
  num(tjd_ut, 1, JD_UT); num(ipl, 2, IPL); star(starname, 3); num(ifl, 4, EPH);
  return call('lun_occult_where', [tjd_ut, ipl, starname, ifl]);
}

// --- lunar eclipses ------------------------------------------------------------------

/**
 * Next lunar eclipse after (or before) a given time.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param ifltype Eclipse types to accept, or 0 for any: `constants.SE_ECL_TOTAL`, `SE_ECL_PARTIAL`, `SE_ECL_PENUMBRAL`
 *   (or their sum).
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data }`. `flag` is `SE_ECL_TOTAL`, `SE_ECL_PARTIAL` or `SE_ECL_PENUMBRAL`, or -1 on error.
 *   `data` (UT Julian days, 0 if the phase does not occur): [0] maximum, [1] unused, [2] partial start,
 *   [3] partial end, [4] totality start, [5] totality end, [6] penumbral start, [7] penumbral end.
 * @example
 * const ecl = lun_eclipse_when(jd, constants.SEFLG_SWIEPH, 0, false);
 * const isTotal = (ecl.flag & constants.SE_ECL_TOTAL) !== 0;
 */
export function lun_eclipse_when(tjd_start: number, ifl: number, ifltype: number, backwards: boolean): LunEclipseWhen {
  argc(arguments, ['tjd_start', 'ifl', 'ifltype', 'backward']);
  num(tjd_start, 1, JD_UT); num(ifl, 2, EPH); num(ifltype, 3, ECL_TYPE); bool(backwards, 4);
  return call('lun_eclipse_when', [tjd_start, ifl, ifltype, backwards]);
}

/**
 * Circumstances of a lunar eclipse at a given time, as seen from a place.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @returns `{ flag, error, data }`. `flag` is the eclipse type, or 0 if there is no eclipse at that time.
 *   `data`: [0] umbral magnitude, [1] penumbral magnitude, [2] and [3] unused, [4] Moon azimuth,
 *   [5] Moon true altitude, [6] Moon apparent altitude, [7] Moon's distance from opposition (degrees),
 *   [8] umbral magnitude, [9] saros series, [10] member number in that series.
 */
export function lun_eclipse_how(tjd_ut: number, ifl: number, geopos: Geopos): LunEclipseHow {
  argc(arguments, ['tjd_ut', 'ifl', 'geopos']);
  num(tjd_ut, 1, JD_UT); num(ifl, 2, EPH); geo(geopos, 3);
  return call('lun_eclipse_how', [tjd_ut, ifl, geopos]);
}

/**
 * Next lunar eclipse visible from a given place.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data, attributes }`. `flag` is the type plus visibility bits, or -1 on error.
 *   `data` (UT Julian days, 0 if none): the 8 slots of `lun_eclipse_when`, then [8] moonrise, [9] moonset.
 *   `attributes`: [0] umbral magnitude, [1] penumbral magnitude, [2] and [3] unused, [4] Moon azimuth,
 *   [5] Moon true altitude, [6] Moon apparent altitude, [7] Moon's distance from opposition (degrees),
 *   [8] umbral magnitude, [9] saros series, [10] member number in that series.
 */
export function lun_eclipse_when_loc(tjd_start: number, ifl: number, geopos: Geopos, backwards: boolean): LunEclipseWhenLoc {
  argc(arguments, ['tjd_start', 'ifl', 'geopos', 'backward']);
  num(tjd_start, 1, JD_UT); num(ifl, 2, EPH); geo(geopos, 3); bool(backwards, 4);
  return call('lun_eclipse_when_loc', [tjd_start, ifl, geopos, backwards]);
}
