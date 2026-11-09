/** swe_azalt and swe_azalt_rev: equatorial or ecliptic coordinates to and from the horizon. */

import { gastDeg, trueObliquity } from './frames.ts';
import { DEG, RAD, degnorm, eclToEqu, equToEcl, fromPolar, toPolar } from './math.ts';
import { utToTt } from './time.ts';
import { equToHor, horToEqu, pressureAtHeight, refracExtended, SE_TRUE_TO_APP } from './horizon.ts';
import { state } from '../state.ts';

export const SE_ECL2HOR = 0;
export const SE_EQU2HOR = 1;
export const SE_HOR2ECL = 0;
export const SE_HOR2EQU = 1;

/** Ecliptic of date (true obliquity) to equatorial [ra, dec], degrees. */
export function eclToEquDeg(lon: number, lat: number, eps: number): [number, number] {
  const v = toPolar(eclToEqu(fromPolar(lon * DEG, lat * DEG, 1), eps));
  return [v[0] * RAD, v[1] * RAD];
}

export function equToEclDeg(ra: number, dec: number, eps: number): [number, number] {
  const v = toPolar(equToEcl(fromPolar(ra * DEG, dec * DEG, 1), eps));
  return [v[0] * RAD, v[1] * RAD];
}

/** Local apparent sidereal time in degrees. */
export function localSiderealDeg(ut: number, tt: number, lon: number): number {
  return degnorm(gastDeg(ut, tt) + lon);
}

export function azaltCore(
  ut: number, flag: number, geopos: number[], atpress: number, attemp: number, xin: number[],
): [number, number, number] {
  const tt = utToTt(ut);
  let [ra, dec] = [xin[0]!, xin[1]!];
  if (flag === SE_ECL2HOR) [ra, dec] = eclToEquDeg(ra, dec, trueObliquity(tt));
  const [lon, lat, height] = [geopos[0]!, geopos[1]!, geopos[2] ?? 0];
  const [az, alt] = equToHor(localSiderealDeg(ut, tt, lon), lat, ra, dec);
  // A pressure of zero means: estimate it from the observer's height.
  const press = atpress === 0 ? pressureAtHeight(height) : atpress;
  const app = refracExtended(alt, height, press, attemp, state.lapseRate, SE_TRUE_TO_APP).data;
  return [az, alt, app];
}

export function azaltRevCore(ut: number, flag: number, geopos: number[], xin: number[]): [number, number] {
  const tt = utToTt(ut);
  const [ra, dec] = horToEqu(localSiderealDeg(ut, tt, geopos[0]!), geopos[1]!, xin[0]!, xin[1]!);
  if (flag === SE_HOR2EQU) return [ra, dec];
  return equToEclDeg(ra, dec, trueObliquity(tt));
}
