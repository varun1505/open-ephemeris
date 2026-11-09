/** Houses: cusps, angles, house positions and Gauquelin sectors. */

import { calcSafe, F } from '../core/calc.ts';
import { ayanamsaMean, siderealEpoch } from '../core/ayanamsa.ts';
import { gastDeg, gmstDeg, meanObliquity, nutation, precessionMatrix, trueObliquity, nutationMatrix } from '../core/frames.ts';
import { DEG, RAD, type Vec3, degnorm, mtxv, mxv, rotX } from '../core/math.ts';
import { utToTt } from '../core/time.ts';
import { computeHouses, houseNameOf, housePosition, normaliseSystem, type HouseOutput } from '../core/houses.ts';
import { state } from '../state.ts';
import { fixstar2_ut, rise_trans } from './horizon.ts';
import type { HouseData, HouseExData, HouseSystems } from './types.ts';

const SE_SIDBIT_ECL_T0 = 256;
const SE_SIDBIT_SSY_PLANE = 512;
/** SE_SIDM_J2000, SE_SIDM_J1900, SE_SIDM_B1950. */
const ECL_T0_MODES = new Set([18, 19, 20]);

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

// The core returns plain arrays of 12 or 36 cusps and 8 points; the casts
// give them the tuple types the overloads promise.
type AnyHouses = Houses<12> | Houses<36>;
type AnyHousesEx = HousesEx<12> | HousesEx<36>;

function plain(o: HouseOutput): AnyHouses {
  return { flag: o.flag, data: { houses: o.cusps, points: o.points } as HouseData<12> };
}
function full(o: HouseOutput): AnyHousesEx {
  return {
    flag: o.flag, error: o.error,
    data: { houses: o.cusps, points: o.points, housesSpeed: o.cuspSpeeds, pointsSpeed: o.pointSpeeds } as HouseExData<12>,
  };
}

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
  return plain(computeHouses(hsys, armc, geolat, eps, declArg(decl), false));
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
  return full(computeHouses(hsys, armc, geolat, eps, declArg(decl), true));
}

// ---- date based ----

/** Sun's apparent declination, as the Sunshine systems use it. */
function sunDeclination(tt: number, iflag: number): number {
  const r = calcSafe(tt, 0, F.EQUATORIAL | (iflag & F.NONUT));
  return r.data[1];
}

/**
 * The mean ecliptic of the ayanamsa epoch, seen from the true equator of
 * date: its obliquity, the RA of its ascending node, and that node's
 * longitude on the epoch ecliptic.
 */
function eclipticOfEpoch(tt: number, t0: number, nonut: boolean) {
  const eps0 = meanObliquity(t0);
  // Pole of the epoch ecliptic: ICRS, then equator of date.
  let pole: Vec3 = mtxv(precessionMatrix(t0), mtxv(rotX(eps0), [0, 0, 1]));
  pole = mxv(precessionMatrix(tt), pole);
  if (!nonut) pole = mxv(nutationMatrix(tt), pole);
  const eps = Math.acos(Math.max(-1, Math.min(1, pole[2]))) * RAD;
  // Ascending node = z x pole.
  const node: Vec3 = [-pole[1], pole[0], 0];
  const nodeRa = Math.atan2(node[1], node[0]) * RAD;
  // Node direction back to the epoch ecliptic frame.
  let v: Vec3 = node;
  if (!nonut) v = mtxv(nutationMatrix(tt), v);
  v = mxv(precessionMatrix(t0), mtxv(precessionMatrix(tt), v));
  v = mxv(rotX(eps0), v);
  const nodeLon = Math.atan2(v[1], v[0]) * RAD;
  return { eps, nodeRa, nodeLon };
}

function housesAtDate(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: string, speeds: boolean): HouseOutput {
  const tt = utToTt(tjd_ut);
  const nonut = (iflag & F.NONUT) !== 0;
  const st = nonut ? gmstDeg(tjd_ut, tt) : gastDeg(tjd_ut, tt);
  let armc = degnorm(st + geolon);
  let eps = (nonut ? meanObliquity(tt) : trueObliquity(tt)) * RAD;
  const sid = (iflag & F.SIDEREAL) !== 0;
  const bits = state.sid.bits;
  let offset = 0;
  // The J2000, J1900 and B1950 modes always work on their epoch's ecliptic.
  const eclT0 = (bits & SE_SIDBIT_ECL_T0) !== 0 || ECL_T0_MODES.has(state.sid.mode);
  if (sid && eclT0 && !(bits & SE_SIDBIT_SSY_PLANE)) {
    // Houses measured on the ecliptic of the ayanamsa's epoch.
    const ep = siderealEpoch(tt);
    if (ep) {
      const e = eclipticOfEpoch(tt, ep.t0, nonut);
      armc = degnorm(armc - e.nodeRa);
      eps = e.eps;
      offset = e.nodeLon - ep.ayaT0;
    }
  } else if (sid) {
    let aya = ayanamsaMean(tt);
    if (!nonut) aya += nutation(tt).dpsi * RAD;
    offset = -aya;
  }
  const decl = hsys.charAt(0) === 'I' || hsys.charAt(0) === 'i' ? sunDeclination(tt, iflag) : 0;
  const o = computeHouses(hsys, armc, geolat, eps, decl, speeds);
  if (offset !== 0) {
    o.cusps = o.cusps.map((c, i) => (o.flag < 0 && i >= 12 ? c : degnorm(c + offset)));
    o.points = o.points.map((p, i) => (i === 2 ? p : degnorm(p + offset)));
    // Sign-based systems are laid out again on the sidereal zodiac.
    const sys = normaliseSystem(hsys);
    if (sys === 'W') {
      const base = Math.floor((o.points[0]! + 1e-10) / 30) * 30;
      o.cusps = o.cusps.map((_, i) => degnorm(base + 30 * i));
      // sweph then gives every cusp the ascendant's speed.
      if (o.cuspSpeeds.length) o.cuspSpeeds = o.cuspSpeeds.map(() => o.pointSpeeds[0]!);
    } else if (sys === 'N') {
      o.cusps = o.cusps.map((_, i) => 30 * i);
    }
  }
  if (iflag & F.RADIANS) {
    o.cusps = o.cusps.map((c) => c * DEG);
    o.points = o.points.map((p) => p * DEG);
  }
  // Inside the polar circle sweph's date-based functions fall back to
  // Porphyry and return only 12 cusps for "G" (found by probing). The ARMC
  // functions keep 36. sweph's types still say 36 here; we match its runtime.
  if (hsys.charAt(0) === 'G' && o.flag < 0) {
    o.cusps = o.cusps.slice(0, 12);
    if (o.cuspSpeeds.length) o.cuspSpeeds = o.cuspSpeeds.slice(0, 12);
  }
  return o;
}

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
  return plain(housesAtDate(tjd_ut, 0, geolat, geolon, hsys, false));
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
  return plain(housesAtDate(tjd_ut, iflag, geolat, geolon, hsys, false));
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
  return full(housesAtDate(tjd_ut, iflag, geolat, geolon, hsys, true));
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
  return houseNameOf(hsys);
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
  return housePosition(hsys, armc, geolat, eps, xpin[0], xpin[1]);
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
  return gauquelinSector(tjd_ut, ipl, starname, iflag, imeth, geopos, atpress, attemp);
}

function gauquelinSector(
  tjd_ut: number, ipl: number, starname: string | null, iflag: number, imeth: number,
  geopos: [number, number, number], atpress: number, attemp: number,
): GauquelinSector {
  if (imeth < 0 || imeth > 5) return { flag: -1, error: `invalid method: ${imeth}`, data: 0 };
  const [lon, lat] = geopos;
  const tt = utToTt(tjd_ut);
  if (imeth === 0 || imeth === 1) {
    // House position in the Gauquelin system; method 1 ignores the body's latitude.
    const fl = iflag & ~(F.SIDEREAL | F.EQUATORIAL | F.RADIANS | F.XYZ | F.SPEED);
    const body = starname ? fixstar2_ut(starname, tjd_ut, fl) : calcSafe(tt, ipl, fl);
    if (body.flag < 0) return { flag: -1, error: body.error, data: 0 };
    const armc = degnorm(gastDeg(tjd_ut, tt) + lon);
    const eps = trueObliquity(tt) * RAD;
    const blat = imeth === 1 ? 0 : body.data[1];
    // sweph drops house_pos warnings (such as the circumpolar note) here.
    const hp = housePosition('G', armc, lat, eps, body.data[0], blat);
    return { flag: 0, error: '', data: hp.data };
  }
  return sectorFromRiseSet(tjd_ut, ipl, starname, iflag, imeth, geopos, atpress, attemp);
}

/**
 * Methods 2 to 5: the sector follows from the rise and set times around
 * tjd_ut. 2: disc centre, no refraction. 3: disc centre with refraction.
 * 4: disc edge, no refraction. 5: disc edge with refraction.
 */
function sectorFromRiseSet(
  tjd_ut: number, ipl: number, starname: string | null, iflag: number, imeth: number,
  geopos: [number, number, number], atpress: number, attemp: number,
): GauquelinSector {
  const SE_CALC_RISE = 1, SE_CALC_SET = 2, SE_BIT_DISC_CENTER = 256, SE_BIT_NO_REFRACTION = 512;
  let rsmi = 0;
  if (imeth === 2 || imeth === 3) rsmi |= SE_BIT_DISC_CENTER;
  if (imeth === 2 || imeth === 4) rsmi |= SE_BIT_NO_REFRACTION;
  const ephe = iflag & 7;
  const call = (t: number, kind: number) =>
    rise_trans(t, ipl, starname, ephe, kind | rsmi, geopos, atpress, attemp) as { flag: number; error: string; data: number };
  // Find the rise and set that bracket tjd_ut.
  const rise = call(tjd_ut, SE_CALC_RISE);
  if (rise.flag === -1) return { flag: -1, error: rise.error, data: 0 };
  const set = call(tjd_ut, SE_CALC_SET);
  if (set.flag === -1) return { flag: -1, error: set.error, data: 0 };
  if (rise.flag === -2 || set.flag === -2) {
    // Circumpolar or never rises: no sector by this method.
    return { flag: -1, error: rise.error || set.error, data: 0 };
  }
  if (rise.data < set.data) {
    // Below the horizon: the last set came before tjd_ut.
    const prevSet = call(rise.data - 1.2, SE_CALC_SET);
    if (prevSet.flag < 0) return { flag: prevSet.flag, error: prevSet.error, data: 0 };
    let t = prevSet.data;
    // Step back far enough that this set lies before tjd_ut.
    if (t > tjd_ut) t = call(t - 1.2, SE_CALC_SET).data;
    const frac = (tjd_ut - t) / (rise.data - t);
    return { flag: 0, error: '', data: 19 + 18 * frac };
  }
  // Above the horizon: the last rise came before tjd_ut.
  let t = call(set.data - 1.2, SE_CALC_RISE).data;
  if (t > tjd_ut) t = call(t - 1.2, SE_CALC_RISE).data;
  const frac = (tjd_ut - t) / (set.data - t);
  return { flag: 0, error: '', data: 1 + 18 * frac };
}
