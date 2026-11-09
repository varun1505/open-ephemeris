/**
 * Saros series and member numbers.
 *
 * Eclipses one saros (223 mean lunations, 6585.32 days) apart belong to the same
 * series. Given the date of a series' first eclipse, member m falls near
 * first + (m - 1) * saros. Like sweph, a date gets the series whose predicted
 * member lies within two days of it, with no check on the series length, and
 * -99999999 otherwise. sweph knows solar series 0-180 and lunar series 1-180.
 */

import { LUNAR_SAROS_FIRST, LUNAR_SAROS_START, SOLAR_SAROS_FIRST, SOLAR_SAROS_START } from './eclipse-saros-data.ts';

export const NO_SAROS = -99999999;
const SAROS_DAYS = 223 * 29.530588861;
const WINDOW = 2;

function lookup(starts: readonly number[], first: number, jd: number): [number, number] {
  for (let i = 0; i < starts.length; i++) {
    const n = Math.round((jd - starts[i]!) / SAROS_DAYS);
    if (n < 0) continue;
    if (Math.abs(jd - (starts[i]! + n * SAROS_DAYS)) < WINDOW) return [first + i, n + 1];
  }
  return [NO_SAROS, NO_SAROS];
}

/** Saros number and member for a solar eclipse at tjd_ut. */
export function solarSaros(tjd_ut: number): [number, number] {
  return lookup(SOLAR_SAROS_START, SOLAR_SAROS_FIRST, tjd_ut);
}

/** Saros number and member for a lunar eclipse at tjd_ut. */
export function lunarSaros(tjd_ut: number): [number, number] {
  return lookup(LUNAR_SAROS_START, LUNAR_SAROS_FIRST, tjd_ut);
}
