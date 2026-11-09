/** Body positions. */

import { calcPctrSafe, calcSafe, type CalcResult } from '../core/calc.ts';
import { utToTt } from '../core/time.ts';

export type { CalcResult as Calc } from '../core/calc.ts';

/**
 * Position and speed of a body at a TT Julian day.
 *
 * Use `calc_ut` if you have a UT time.
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param ipl Body number, e.g. `constants.SE_SUN` to `SE_PLUTO`, `SE_MEAN_NODE`, `SE_TRUE_NODE`,
 *   `SE_MEAN_APOG`, `SE_EARTH`, or fictitious bodies 40-54.
 *   `SE_ECL_NUT` (-1) gives [0] true obliquity, [1] mean obliquity, [2] nutation in longitude, [3] nutation in obliquity.
 * @param iflag Sum of `SEFLG_*` flags. 0 means tropical, geocentric, ecliptic of date, no speeds.
 *   Common: `SEFLG_SPEED`, `SEFLG_SIDEREAL` (see `set_sid_mode`), `SEFLG_EQUATORIAL`,
 *   `SEFLG_HELCTR`, `SEFLG_TOPOCTR` (call `set_topo` first), `SEFLG_RADIANS`.
 * @returns `{ flag, error, data }`. `flag` is the flags used, or -1 on failure (read `error`).
 *   `data`: [0] longitude, [1] latitude (degrees), [2] distance (AU),
 *   [3] longitude speed (deg/day), [4] latitude speed (deg/day), [5] distance speed (AU/day).
 *   With `SEFLG_EQUATORIAL`: right ascension and declination instead.
 *   With `SEFLG_XYZ`: x, y, z and their speeds. Speeds are 0 without `SEFLG_SPEED`.
 * @remarks open-ephemeris: asteroids (Chiron, Pholus, Ceres to Vesta, 10000+) return flag -1
 * with the default engine. Planetary moons (9000+) are not supported.
 */
export function calc(tjd_et: number, ipl: number, iflag: number): CalcResult {
  return calcSafe(tjd_et, ipl, iflag);
}

/**
 * Position and speed of a body at a UT Julian day.
 *
 * Same as `calc`, but converts UT to TT for you. Use this for most work.
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Body number, e.g. `constants.SE_SUN` to `SE_PLUTO`, `SE_MEAN_NODE`, `SE_TRUE_NODE`,
 *   `SE_MEAN_APOG`, `SE_EARTH`, or fictitious bodies 40-54.
 * @param iflag Sum of `SEFLG_*` flags. 0 means tropical, geocentric, ecliptic of date, no speeds.
 *   Common: `SEFLG_SPEED`, `SEFLG_SIDEREAL` (see `set_sid_mode`), `SEFLG_EQUATORIAL`,
 *   `SEFLG_HELCTR`, `SEFLG_TOPOCTR` (call `set_topo` first), `SEFLG_RADIANS`.
 * @returns `{ flag, error, data }`. `flag` is the flags used, or -1 on failure (read `error`).
 *   `data`: [0] longitude, [1] latitude (degrees), [2] distance (AU),
 *   [3] longitude speed (deg/day), [4] latitude speed (deg/day), [5] distance speed (AU/day).
 *   With `SEFLG_EQUATORIAL`: right ascension and declination instead.
 *   With `SEFLG_XYZ`: x, y, z and their speeds. Speeds are 0 without `SEFLG_SPEED`.
 * @remarks open-ephemeris: asteroids (Chiron, Pholus, Ceres to Vesta, 10000+) return flag -1
 * with the default engine. Planetary moons (9000+) are not supported.
 * @example
 * const jd = julday(2000, 1, 1, 12, constants.SE_GREG_CAL);
 * const { data } = calc_ut(jd, constants.SE_MOON, constants.SEFLG_SPEED);
 * // data[0] longitude, data[3] speed in degrees/day
 */
export function calc_ut(tjd_ut: number, ipl: number, iflag: number): CalcResult {
  return calcSafe(utToTt(tjd_ut), ipl, iflag);
}

/**
 * Position of one body as seen from another body (planet-centric).
 *
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param ipl Target body number, e.g. `constants.SE_MARS`.
 * @param iplctr Centre body number: the observer sits here, e.g. `constants.SE_JUPITER`.
 * @param iflag Sum of `SEFLG_*` flags. 0 means tropical, geocentric, ecliptic of date, no speeds.
 *   Common: `SEFLG_SPEED`, `SEFLG_SIDEREAL` (see `set_sid_mode`), `SEFLG_EQUATORIAL`,
 *   `SEFLG_HELCTR`, `SEFLG_TOPOCTR` (call `set_topo` first), `SEFLG_RADIANS`.
 * @returns `{ flag, error, data }`. `flag` is the flags used, or -1 on failure (read `error`).
 *   `data`: [0] longitude, [1] latitude (degrees), [2] distance (AU),
 *   [3] longitude speed (deg/day), [4] latitude speed (deg/day), [5] distance speed (AU/day).
 *   With `SEFLG_EQUATORIAL`: right ascension and declination instead.
 *   With `SEFLG_XYZ`: x, y, z and their speeds. Speeds are 0 without `SEFLG_SPEED`.
 */
export function calc_pctr(tjd_et: number, ipl: number, iplctr: number, iflag: number): CalcResult {
  return calcPctrSafe(tjd_et, ipl, iplctr, iflag);
}

const NAMES: Record<number, string> = {
  0: 'Sun', 1: 'Moon', 2: 'Mercury', 3: 'Venus', 4: 'Mars', 5: 'Jupiter', 6: 'Saturn', 7: 'Uranus',
  8: 'Neptune', 9: 'Pluto', 10: 'mean Node', 11: 'true Node', 12: 'mean Apogee', 13: 'osc. Apogee',
  14: 'Earth', 15: 'Chiron', 16: 'Pholus', 17: 'Ceres', 18: 'Pallas', 19: 'Juno', 20: 'Vesta',
  21: 'intp. Apogee', 22: 'intp. Perigee',
  40: 'Cupido', 41: 'Hades', 42: 'Zeus', 43: 'Kronos', 44: 'Apollon', 45: 'Admetos', 46: 'Vulkanus',
  47: 'Poseidon', 48: 'Isis-Transpluto', 49: 'Nibiru', 50: 'Harrington', 51: 'Leverrier', 52: 'Adams',
  53: 'Lowell', 54: 'Pickering',
};

/**
 * Name of a body number, e.g. 0 gives "Sun".
 *
 * @param ipl Body number, e.g. `constants.SE_MOON`.
 * @returns The name. Unknown numbers give "name not found".
 *   open-ephemeris: asteroid numbers (10000+) give "N: not found (asteroid)", as there is no asteroid data.
 */
export function get_planet_name(ipl: number): string {
  if (NAMES[ipl] !== undefined) return NAMES[ipl]!;
  if (ipl >= 10000) return `${ipl - 10000}: not found (asteroid)`;
  if (ipl < 0) return String(ipl);
  return 'name not found';
}
