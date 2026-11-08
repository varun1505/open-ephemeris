/** Ayanamsa queries. */

import { ayanamsaMean, ayanamsaName } from '../core/ayanamsa.ts';
import { normaliseFlags } from '../core/calc.ts';
import { nutation } from '../core/frames.ts';
import { degnorm, RAD } from '../core/math.ts';
import { utToTt } from '../core/time.ts';

const SEFLG_NONUT = 64;

export interface Ayanamsa { flag: number; error: string; data: number }

/** Mean ayanamsa (no nutation), TT. */
export function get_ayanamsa(tjd_et: number): number {
  return ayanamsaMean(tjd_et);
}

export function get_ayanamsa_ut(tjd_ut: number): number {
  return ayanamsaMean(utToTt(tjd_ut));
}

/** Ayanamsa including nutation in longitude, unless SEFLG_NONUT is set. */
export function get_ayanamsa_ex(tjd_et: number, ephe_flag: number): Ayanamsa {
  // Only ephemeris and NONUT bits matter here.
  const flag = normaliseFlags(ephe_flag & (7 | SEFLG_NONUT));
  let aya = ayanamsaMean(tjd_et);
  if (!(flag & SEFLG_NONUT)) aya = degnorm(aya + nutation(tjd_et).dpsi * RAD);
  return { flag, error: '', data: aya };
}

export function get_ayanamsa_ex_ut(tjd_ut: number, ephe_flag: number): Ayanamsa {
  return get_ayanamsa_ex(utToTt(tjd_ut), ephe_flag);
}

export function get_ayanamsa_name(aya: number): string {
  const name = ayanamsaName(aya & 0xff);
  if (name === null) throw new TypeError('Invalid ayanamsa');
  return name;
}
