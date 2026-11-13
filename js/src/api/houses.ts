/** Houses: cusps, angles, house positions and Gauquelin sectors. */

import { call } from '../core.ts';
import type { HouseData, HouseExData, HouseSystems } from './types.ts';

export type { HouseSystems, HousesList, PointsList, HousesSpeeds, PointsSpeeds, GauquelinHousesList, GauquelinHousesSpeeds, HouseData, HouseExData } from './types.ts';

/**
 * Result of `houses`, `houses_ex` and `houses_armc`.
 * `data.houses`: cusps 1-12 (index 0 is cusp 1), or 36 sectors for 'G'. `data.points`: ascendant, MC and others.
 * `flag`: 0, or -1 when the system failed and Porphyry was used.
`T` is the cusp count: 12, or 36 for Gauquelin sectors (hsys "G").
 */
export interface Houses<T = 12> { flag: number; data: HouseData<T> }
/**
 * Result of `houses_ex2` and `houses_armc_ex2`: cusps and points plus their daily speeds.
 */
export interface HousesEx<T = 12> { flag: number; error: string; data: HouseExData<T> }
/**
 * Result of `house_pos`. `data` is the house position, e.g. 3.5 is halfway through house 3.
 */
export interface HousePosition { error: string; data: number }
/**
 * Result of `gauquelin_sector`. `data` is the sector, 1 to 36.999.
 */
export interface GauquelinSector { flag: number; error: string; data: number }

// ---- argument checks, with the binding's messages ----

function need(args: IArguments, n: number, names: string): void {
  if (args.length < n) throw new TypeError(`Expecting ${n} argument${n === 1 ? '' : 's'}: ${names}`);
}
function num(v: unknown, pos: number, what: string): void {
  if (typeof v !== 'number') throw new TypeError(`Argument ${pos} should be a number - ${what}`);
}
function str(v: unknown, pos: number, what: string): void {
  if (typeof v !== 'string') throw new TypeError(`Argument ${pos} should be a string - ${what}`);
}

const LAT = 'geographic latitude in degrees';
const LON = 'geographic longitude in degrees';
const JDUT = 'julian day in universal time';
const HSYS = 'house system ID';
const EPS = 'obliquity of the ecliptic in degrees';

/** The binding reads a non-number declination as 0. */
const declArg = (d: unknown) => (typeof d === 'number' ? d : 0);

// The core returns 12 or 36 cusps and 8 points, as the overloads promise.
type AnyHouses = Houses<12> | Houses<36>;
type AnyHousesEx = HousesEx<12> | HousesEx<36>;

// ---- ARMC based ----

/**
 * House cusps from sidereal time (ARMC) instead of a date.
 *
 * Use it for composite charts or when you already have the ARMC.
 * @param armc Right ascension of the MC in degrees (local sidereal time x 15).
 * @param geolat Geographic latitude in degrees, north positive.
 * @param eps Obliquity of the ecliptic in degrees. True obliquity: `calc_ut(jd, constants.SE_ECL_NUT, 0).data[0]`.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @param decl Sun's declination in degrees. Only used by the Sunshine systems ('I', 'i').
 * @returns `{ flag, data: { houses, points } }`. Cusps in degrees, index 0 is cusp 1.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 */
export function houses_armc(armc: number, geolat: number, eps: number, hsys: 'G', decl?: number): Houses<36>;
/**
 * House cusps from sidereal time (ARMC) instead of a date.
 *
 * Use it for composite charts or when you already have the ARMC.
 * @param armc Right ascension of the MC in degrees (local sidereal time x 15).
 * @param geolat Geographic latitude in degrees, north positive.
 * @param eps Obliquity of the ecliptic in degrees. True obliquity: `calc_ut(jd, constants.SE_ECL_NUT, 0).data[0]`.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @param decl Sun's declination in degrees. Only used by the Sunshine systems ('I', 'i').
 * @returns `{ flag, data: { houses, points } }`. Cusps in degrees, index 0 is cusp 1.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 */
export function houses_armc(armc: number, geolat: number, eps: number, hsys: HouseSystems, decl?: number): Houses<12>;
/**
 * House cusps from sidereal time (ARMC) instead of a date.
 *
 * Use it for composite charts or when you already have the ARMC.
 * @param armc Right ascension of the MC in degrees (local sidereal time x 15).
 * @param geolat Geographic latitude in degrees, north positive.
 * @param eps Obliquity of the ecliptic in degrees. True obliquity: `calc_ut(jd, constants.SE_ECL_NUT, 0).data[0]`.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @param decl Sun's declination in degrees. Only used by the Sunshine systems ('I', 'i').
 * @returns `{ flag, data: { houses, points } }`. Cusps in degrees, index 0 is cusp 1.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 */
export function houses_armc(armc: number, geolat: number, eps: number, hsys: string, decl?: number): AnyHouses;
export function houses_armc(armc: number, geolat: number, eps: number, hsys: string, decl?: number): AnyHouses {
  need(arguments, 4, 'armc, geolat, eps, hsys');
  num(armc, 1, 'ARMC'); num(geolat, 2, LAT); num(eps, 3, EPS); str(hsys, 4, HSYS);
  return call('houses_armc', [armc, geolat, eps, hsys, declArg(decl)]);
}

/**
 * House cusps and their speeds from sidereal time (ARMC).
 *
 * @param armc Right ascension of the MC in degrees (local sidereal time x 15).
 * @param geolat Geographic latitude in degrees, north positive.
 * @param eps Obliquity of the ecliptic in degrees.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @param decl Sun's declination in degrees. Only used by the Sunshine systems ('I', 'i').
 * @returns `{ flag, error, data: { houses, points, housesSpeed, pointsSpeed } }`. Speeds in degrees/day.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 */
export function houses_armc_ex2(armc: number, geolat: number, eps: number, hsys: 'G', decl?: number): HousesEx<36>;
/**
 * House cusps and their speeds from sidereal time (ARMC).
 *
 * @param armc Right ascension of the MC in degrees (local sidereal time x 15).
 * @param geolat Geographic latitude in degrees, north positive.
 * @param eps Obliquity of the ecliptic in degrees.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @param decl Sun's declination in degrees. Only used by the Sunshine systems ('I', 'i').
 * @returns `{ flag, error, data: { houses, points, housesSpeed, pointsSpeed } }`. Speeds in degrees/day.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 */
export function houses_armc_ex2(armc: number, geolat: number, eps: number, hsys: HouseSystems, decl?: number): HousesEx<12>;
/**
 * House cusps and their speeds from sidereal time (ARMC).
 *
 * @param armc Right ascension of the MC in degrees (local sidereal time x 15).
 * @param geolat Geographic latitude in degrees, north positive.
 * @param eps Obliquity of the ecliptic in degrees.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @param decl Sun's declination in degrees. Only used by the Sunshine systems ('I', 'i').
 * @returns `{ flag, error, data: { houses, points, housesSpeed, pointsSpeed } }`. Speeds in degrees/day.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 */
export function houses_armc_ex2(armc: number, geolat: number, eps: number, hsys: string, decl?: number): AnyHousesEx;
export function houses_armc_ex2(armc: number, geolat: number, eps: number, hsys: string, decl?: number): AnyHousesEx {
  need(arguments, 4, 'armc, geolat, eps, hsys');
  num(armc, 1, 'ARMC'); num(geolat, 2, LAT); num(eps, 3, EPS); str(hsys, 4, HSYS);
  return call('houses_armc_ex2', [armc, geolat, eps, hsys, declArg(decl)]);
}

// ---- date based ----

function checkDated(args: IArguments, ex: boolean): void {
  if (ex) {
    need(args, 5, 'tjd_ut, iflag, geolat, geolon, hsys');
    num(args[0], 1, JDUT); num(args[1], 2, 'calculation flag'); num(args[2], 3, LAT); num(args[3], 4, LON); str(args[4], 5, HSYS);
  } else {
    need(args, 4, 'tjd_ut, geolat, geolon, hsys');
    num(args[0], 1, JDUT); num(args[1], 2, LAT); num(args[2], 3, LON); str(args[3], 4, HSYS);
  }
}

/**
 * House cusps, ascendant and MC for a time and place (tropical).
 *
 * For sidereal cusps or speeds use `houses_ex` or `houses_ex2`.
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param geolat Geographic latitude in degrees, north positive.
 * @param geolon Geographic longitude in degrees, east positive.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @returns `{ flag, data: { houses, points } }`. `houses[0]` is cusp 1, in degrees.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 *   `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
 *   and Porphyry cusps were used instead.
 * @example
 * const { data } = houses(jd, 18.52, 73.86, 'P');
 * const asc = data.points[0], mc = data.points[1];
 */
export function houses(tjd_ut: number, geolat: number, geolon: number, hsys: 'G'): Houses<36>;
/**
 * House cusps, ascendant and MC for a time and place (tropical).
 *
 * For sidereal cusps or speeds use `houses_ex` or `houses_ex2`.
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param geolat Geographic latitude in degrees, north positive.
 * @param geolon Geographic longitude in degrees, east positive.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @returns `{ flag, data: { houses, points } }`. `houses[0]` is cusp 1, in degrees.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 *   `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
 *   and Porphyry cusps were used instead.
 * @example
 * const { data } = houses(jd, 18.52, 73.86, 'P');
 * const asc = data.points[0], mc = data.points[1];
 */
export function houses(tjd_ut: number, geolat: number, geolon: number, hsys: HouseSystems): Houses<12>;
/**
 * House cusps, ascendant and MC for a time and place (tropical).
 *
 * For sidereal cusps or speeds use `houses_ex` or `houses_ex2`.
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param geolat Geographic latitude in degrees, north positive.
 * @param geolon Geographic longitude in degrees, east positive.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @returns `{ flag, data: { houses, points } }`. `houses[0]` is cusp 1, in degrees.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 *   `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
 *   and Porphyry cusps were used instead.
 * @example
 * const { data } = houses(jd, 18.52, 73.86, 'P');
 * const asc = data.points[0], mc = data.points[1];
 */
export function houses(tjd_ut: number, geolat: number, geolon: number, hsys: string): AnyHouses;
export function houses(tjd_ut: number, geolat: number, geolon: number, hsys: string): AnyHouses {
  checkDated(arguments, false);
  return call('houses', [tjd_ut, geolat, geolon, hsys]);
}

/**
 * House cusps, ascendant and MC, with flags for sidereal or radians.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param iflag Sum of flags: `SEFLG_SIDEREAL` for sidereal cusps (see `set_sid_mode`), `SEFLG_RADIANS`,
 *   `SEFLG_NONUT` (mean equinox). 0 for tropical degrees.
 * @param geolat Geographic latitude in degrees, north positive.
 * @param geolon Geographic longitude in degrees, east positive.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @returns `{ flag, data: { houses, points } }`. `houses[0]` is cusp 1.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 *   `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
 *   and Porphyry cusps were used instead.
 */
export function houses_ex(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: 'G'): Houses<36>;
/**
 * House cusps, ascendant and MC, with flags for sidereal or radians.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param iflag Sum of flags: `SEFLG_SIDEREAL` for sidereal cusps (see `set_sid_mode`), `SEFLG_RADIANS`,
 *   `SEFLG_NONUT` (mean equinox). 0 for tropical degrees.
 * @param geolat Geographic latitude in degrees, north positive.
 * @param geolon Geographic longitude in degrees, east positive.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @returns `{ flag, data: { houses, points } }`. `houses[0]` is cusp 1.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 *   `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
 *   and Porphyry cusps were used instead.
 */
export function houses_ex(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: HouseSystems): Houses<12>;
/**
 * House cusps, ascendant and MC, with flags for sidereal or radians.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param iflag Sum of flags: `SEFLG_SIDEREAL` for sidereal cusps (see `set_sid_mode`), `SEFLG_RADIANS`,
 *   `SEFLG_NONUT` (mean equinox). 0 for tropical degrees.
 * @param geolat Geographic latitude in degrees, north positive.
 * @param geolon Geographic longitude in degrees, east positive.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @returns `{ flag, data: { houses, points } }`. `houses[0]` is cusp 1.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 *   `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
 *   and Porphyry cusps were used instead.
 */
export function houses_ex(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: string): AnyHouses;
export function houses_ex(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: string): AnyHouses {
  checkDated(arguments, true);
  return call('houses_ex', [tjd_ut, iflag, geolat, geolon, hsys]);
}

/**
 * House cusps, ascendant and MC with their daily speeds.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param iflag Sum of flags: `SEFLG_SIDEREAL` for sidereal cusps (see `set_sid_mode`), `SEFLG_RADIANS`,
 *   `SEFLG_NONUT` (mean equinox). 0 for tropical degrees.
 * @param geolat Geographic latitude in degrees, north positive.
 * @param geolon Geographic longitude in degrees, east positive.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @returns `{ flag, error, data: { houses, points, housesSpeed, pointsSpeed } }`. Speeds in degrees/day.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 *   `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
 *   and Porphyry cusps were used instead. With 'G' inside the polar circle only 12 cusps come back, as in sweph.
 * @example
 * set_sid_mode(constants.SE_SIDM_LAHIRI, 0, 0);
 * const { data } = houses_ex2(jd, constants.SEFLG_SIDEREAL, 18.52, 73.86, 'W');
 * // data.houses: sidereal whole-sign cusps; data.pointsSpeed[0]: ascendant speed
 */
export function houses_ex2(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: 'G'): HousesEx<36>;
/**
 * House cusps, ascendant and MC with their daily speeds.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param iflag Sum of flags: `SEFLG_SIDEREAL` for sidereal cusps (see `set_sid_mode`), `SEFLG_RADIANS`,
 *   `SEFLG_NONUT` (mean equinox). 0 for tropical degrees.
 * @param geolat Geographic latitude in degrees, north positive.
 * @param geolon Geographic longitude in degrees, east positive.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @returns `{ flag, error, data: { houses, points, housesSpeed, pointsSpeed } }`. Speeds in degrees/day.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 *   `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
 *   and Porphyry cusps were used instead. With 'G' inside the polar circle only 12 cusps come back, as in sweph.
 * @example
 * set_sid_mode(constants.SE_SIDM_LAHIRI, 0, 0);
 * const { data } = houses_ex2(jd, constants.SEFLG_SIDEREAL, 18.52, 73.86, 'W');
 * // data.houses: sidereal whole-sign cusps; data.pointsSpeed[0]: ascendant speed
 */
export function houses_ex2(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: HouseSystems): HousesEx<12>;
/**
 * House cusps, ascendant and MC with their daily speeds.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param iflag Sum of flags: `SEFLG_SIDEREAL` for sidereal cusps (see `set_sid_mode`), `SEFLG_RADIANS`,
 *   `SEFLG_NONUT` (mean equinox). 0 for tropical degrees.
 * @param geolat Geographic latitude in degrees, north positive.
 * @param geolon Geographic longitude in degrees, east positive.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @returns `{ flag, error, data: { houses, points, housesSpeed, pointsSpeed } }`. Speeds in degrees/day.
 *   `points`: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 *   [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 *   `flag` is 0, or -1 when the system fails (Placidus, Koch and similar inside the polar circle)
 *   and Porphyry cusps were used instead. With 'G' inside the polar circle only 12 cusps come back, as in sweph.
 * @example
 * set_sid_mode(constants.SE_SIDM_LAHIRI, 0, 0);
 * const { data } = houses_ex2(jd, constants.SEFLG_SIDEREAL, 18.52, 73.86, 'W');
 * // data.houses: sidereal whole-sign cusps; data.pointsSpeed[0]: ascendant speed
 */
export function houses_ex2(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: string): AnyHousesEx;
export function houses_ex2(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: string): AnyHousesEx {
  checkDated(arguments, true);
  return call('houses_ex2', [tjd_ut, iflag, geolat, geolon, hsys]);
}

// ---- names and positions ----

/**
 * Full name of a house system, e.g. 'P' gives "Placidus".
 *
 * @param hsys House system letter.
 * @returns The name. Unknown letters give "Placidus", as in sweph.
 */
export function house_name(hsys: string): string {
  need(arguments, 1, 'hsys');
  str(hsys, 1, HSYS);
  return call('house_name', [hsys]);
}

/**
 * Which house a point falls in, as a decimal (3.5 = middle of house 3).
 *
 * @param armc Right ascension of the MC in degrees (local sidereal time x 15).
 * @param geolat Geographic latitude in degrees, north positive.
 * @param eps Obliquity of the ecliptic in degrees.
 * @param hsys House system letter: 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'O' Porphyry,
 *   'R' Regiomontanus, 'C' Campanus, 'B' Alcabitius, 'M' Morinus, 'G' Gauquelin (36 sectors), and more.
 *   `house_name` gives the full name. open-ephemeris: 'J' (Savard-A) is not implemented: flag -1, Porphyry cusps.
 * @param xpin `[ecliptic longitude, ecliptic latitude]` of the point, tropical, in degrees.
 * @returns `{ error, data }`. `data` is from 1 up to (not including) 13, or up to 37 for 'G'.
 *   `error` holds a warning or error message, empty if none.
 */
export function house_pos(armc: number, geolat: number, eps: number, hsys: string, xpin: [number, number]): HousePosition {
  need(arguments, 5, 'armc, geolat, eps, hsys, xpin');
  num(armc, 1, 'ARMC'); num(geolat, 2, LAT); num(eps, 3, EPS); str(hsys, 4, HSYS);
  if (!Array.isArray(xpin) || xpin.length < 2 || typeof xpin[0] !== 'number' || typeof xpin[1] !== 'number') {
    throw new TypeError('Argument 5 should be an array of 2 numbers - ecliptic coordinates of the target [longitude, latitude]');
  }
  return call('house_pos', [armc, geolat, eps, hsys, xpin]);
}

// ---- Gauquelin sectors ----

/**
 * Gauquelin sector (1-36) of a body or star at a time and place.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Body number, e.g. `constants.SE_MARS`. Ignored when `starname` is set.
 * @param starname Fixed-star name, or null.
 * @param iflag Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`.
 * @param imeth Method: 0 from ecliptic position with latitude, 1 without latitude,
 *   2 from rise/set of the disc centre, 3 same with refraction, 4 from rise/set of the disc edge, 5 same with refraction.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param atpress Air pressure in hPa (mbar). 0 means: estimate it from the elevation. Used by methods 3 and 5.
 * @param attemp Air temperature in °C. Used by methods 3 and 5.
 * @returns `{ flag, error, data }`. `data` is the sector, 1 to 36.999. Sectors 1-18 are above the horizon.
 *   `flag` is -1 on error, or when methods 2-5 find no rise or set (circumpolar).
 */
export function gauquelin_sector(
  tjd_ut: number, ipl: number, starname: string | null, iflag: number, imeth: number,
  geopos: [number, number, number], atpress: number, attemp: number,
): GauquelinSector {
  need(arguments, 8, 'tjd_ut, ipl, starname, iflag, imeth, geopos, atpress, attemp');
  num(tjd_ut, 1, JDUT); num(ipl, 2, 'planet ID');
  if (starname !== null && typeof starname !== 'string') throw new TypeError('Argument 3 should be a string or null - star ID if any');
  num(iflag, 4, 'calculation flag'); num(imeth, 5, 'calculation method');
  if (!Array.isArray(geopos) || geopos.length < 3 || geopos.slice(0, 3).some((x) => typeof x !== 'number')) {
    throw new TypeError('Argument 6 should be an array of 3 numbers - geographic coordinates [longitude, latitude, elevation]');
  }
  num(atpress, 7, 'atmospheric pressure in mbar/hpa'); num(attemp, 8, 'atmospheric temperature in celsius');
  return call('gauquelin_sector', [tjd_ut, ipl, starname, iflag, imeth, geopos, atpress, attemp]);
}
