/** Ayanamsa queries. */

import { ayanamsaMean, ayanamsaName } from '../core/ayanamsa.ts';
import { normaliseFlags } from '../core/calc.ts';
import { nutation } from '../core/frames.ts';
import { degnorm, RAD } from '../core/math.ts';
import { utToTt } from '../core/time.ts';

const SEFLG_NONUT = 64;

/**
 * Result of `get_ayanamsa_ex` and `get_ayanamsa_ex_ut`.
 * `flag`: ephemeris flags used. `error`: message, empty on success. `data`: ayanamsa in degrees.
 */
export interface Ayanamsa { flag: number; error: string; data: number }

/**
 * Mean ayanamsa (no nutation) at a TT Julian day, in degrees.
 *
 * Uses the mode set by `set_sid_mode` (default Fagan/Bradley).
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @returns Ayanamsa in degrees. Sidereal longitude = tropical longitude - ayanamsa.
 */
export function get_ayanamsa(tjd_et: number): number {
  return ayanamsaMean(tjd_et);
}

/**
 * Mean ayanamsa (no nutation) at a UT Julian day, in degrees.
 *
 * Uses the mode set by `set_sid_mode` (default Fagan/Bradley). For the value with nutation, use `get_ayanamsa_ex_ut`.
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @returns Ayanamsa in degrees.
 * @example
 * set_sid_mode(constants.SE_SIDM_LAHIRI, 0, 0);
 * const aya = get_ayanamsa_ut(jd); // about 23.85 in 2000
 */
export function get_ayanamsa_ut(tjd_ut: number): number {
  return ayanamsaMean(utToTt(tjd_ut));
}

/**
 * Ayanamsa at a TT Julian day, with nutation unless `SEFLG_NONUT` is set.
 *
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param ephe_flag Ephemeris flag (`SEFLG_SWIEPH` or `SEFLG_MOSEPH`), plus `SEFLG_NONUT` to drop nutation. Other bits are ignored.
 * @returns `{ flag, error, data }`. `data` is the ayanamsa in degrees.
 */
export function get_ayanamsa_ex(tjd_et: number, ephe_flag: number): Ayanamsa {
  // Only ephemeris and NONUT bits matter here.
  const flag = normaliseFlags(ephe_flag & (7 | SEFLG_NONUT));
  let aya = ayanamsaMean(tjd_et);
  if (!(flag & SEFLG_NONUT)) aya = degnorm(aya + nutation(tjd_et).dpsi * RAD);
  return { flag, error: '', data: aya };
}

/**
 * Ayanamsa at a UT Julian day, with nutation unless `SEFLG_NONUT` is set.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ephe_flag Ephemeris flag (`SEFLG_SWIEPH` or `SEFLG_MOSEPH`), plus `SEFLG_NONUT` to drop nutation. Other bits are ignored.
 * @returns `{ flag, error, data }`. `data` is the ayanamsa in degrees.
 */
export function get_ayanamsa_ex_ut(tjd_ut: number, ephe_flag: number): Ayanamsa {
  return get_ayanamsa_ex(utToTt(tjd_ut), ephe_flag);
}

/**
 * Name of an ayanamsa mode, e.g. `constants.SE_SIDM_LAHIRI` gives "Lahiri".
 *
 * @param aya Mode number, `SE_SIDM_*`. Only the low 8 bits are read, so `SE_SIDBIT_*` bits are ignored.
 * @returns The name.
 * @throws TypeError for an unknown mode.
 */
export function get_ayanamsa_name(aya: number): string {
  const name = ayanamsaName(aya & 0xff);
  if (name === null) throw new TypeError('Invalid ayanamsa');
  return name;
}
