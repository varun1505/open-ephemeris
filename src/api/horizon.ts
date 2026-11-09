/**
 * Horizon, refraction, rising and setting, and fixed stars.
 */

import { utToTt } from '../core/time.ts';
import { activeCatalogue, setBuiltinStars, starCalcTT, type StarRecord } from '../core/stars.ts';
import { loadBuiltinStars } from '../data/stars.ts';
import { azaltCore, azaltRevCore } from '../core/horizon-azalt.ts';
import { refracExtended, refracSimple } from '../core/horizon.ts';
import { riseTrans } from '../core/horizon-rise.ts';
import { state } from '../state.ts';
import type { Six } from '../core/calc.ts';

setBuiltinStars(loadBuiltinStars);

// --- horizontal coordinates and refraction -------------------------------------------

type Geopos = [longitude: number, latitude: number, elevation: number];

/**
 * Azimuth and altitude of a point given in ecliptic or equatorial coordinates.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param calc_flag `constants.SE_ECL2HOR` (input is ecliptic longitude/latitude of date)
 *   or `constants.SE_EQU2HOR` (input is right ascension/declination of date).
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param atpress Air pressure in hPa (mbar). 0 means: estimate it from the elevation.
 * @param attemp Air temperature in °C.
 * @param xin `[lon or RA, lat or declination, distance]` in degrees. Distance is not used.
 * @returns `[azimuth, true altitude, apparent altitude]` in degrees. Azimuth is measured from south,
 *   clockwise through west (south 0, west 90). Apparent altitude includes refraction.
 */
export function azalt(
  tjd_ut: number, calc_flag: number, geopos: Geopos, atpress: number, attemp: number,
  xin: [lon_or_ra: number, lat_or_dec: number, distance: number],
): [azimuth: number, true_altitude: number, apparent_altitude: number] {
  return azaltCore(tjd_ut, calc_flag, geopos, atpress, attemp, xin);
}

/**
 * Ecliptic or equatorial coordinates of a point given by azimuth and altitude.
 *
 * The reverse of `azalt`. Refraction is not removed: pass the true altitude.
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param calc_flag `constants.SE_HOR2ECL` for ecliptic output or `constants.SE_HOR2EQU` for equatorial output.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param xin `[azimuth, true altitude]` in degrees. Azimuth from south, clockwise through west.
 * @returns `[lon or RA, lat or declination]` in degrees, of date.
 */
export function azalt_rev(
  tjd_ut: number, calc_flag: number, geopos: Geopos, xin: [azimuth: number, true_altitude: number],
): [number, number] {
  return azaltRevCore(tjd_ut, calc_flag, geopos, xin);
}

/**
 * Atmospheric refraction: convert true altitude to apparent, or back.
 *
 * @param inalt Altitude in degrees.
 * @param atpress Air pressure in hPa (mbar).
 * @param attemp Air temperature in °C.
 * @param calc_flag `constants.SE_TRUE_TO_APP` or `constants.SE_APP_TO_TRUE`.
 * @returns The converted altitude in degrees. About 0.5 degrees of lift at the horizon.
 */
export function refrac(inalt: number, atpress: number, attemp: number, calc_flag: number): number {
  return refracSimple(inalt, atpress, attemp, calc_flag);
}

/**
 * Refraction for an observer above sea level, with horizon dip.
 *
 * @param inalt Altitude in degrees.
 * @param geoalt Observer's height above sea level in metres.
 * @param atpress Air pressure in hPa (mbar).
 * @param attemp Air temperature in °C.
 * @param lapse_rate Temperature drop with height, kelvin per metre (0.0065 is typical).
 * @param calc_flag `constants.SE_TRUE_TO_APP` or `constants.SE_APP_TO_TRUE`.
 * @returns `{ data, extended }`. `data` is the converted altitude in degrees.
 *   `extended`: [0] true altitude, [1] apparent altitude, [2] refraction, [3] dip of the horizon, all in degrees.
 */
export function refrac_extended(
  inalt: number, geoalt: number, atpress: number, attemp: number, lapse_rate: number, calc_flag: number,
): { data: number; extended: [number, number, number, number] } {
  return refracExtended(inalt, geoalt, atpress, attemp, lapse_rate, calc_flag);
}

// --- rising, setting, transits ---------------------------------------------------------

/**
 * Result of `rise_trans`. `data` is a UT Julian day. `flag`: 0 found, -2 circumpolar, -1 error.
 */
export interface RiseTrans { flag: number; error: string; data: number }

/**
 * Next rise, set or meridian transit of a body or star after a given time.
 *
 * @param tjd_ut Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Body number, e.g. `constants.SE_SUN`. Ignored when `starname` is set.
 * @param starname Fixed-star name, or null for a body.
 * @param epheflag Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`.
 * @param rsmi What to find: `constants.SE_CALC_RISE`, `SE_CALC_SET`, `SE_CALC_MTRANSIT` (upper meridian transit)
 *   or `SE_CALC_ITRANSIT` (lower transit). Optionally add `SE_BIT_DISC_CENTER`, `SE_BIT_DISC_BOTTOM`,
 *   `SE_BIT_NO_REFRACTION`, `SE_BIT_CIVIL_TWILIGHT` / `NAUTIC` / `ASTRO` (Sun's centre at -6/-12/-18 degrees),
 *   or `SE_BIT_HINDU_RISING`.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param atpress Air pressure in hPa (mbar). 0 means: estimate it from the elevation.
 * @param attemp Air temperature in °C.
 * @returns `{ flag, error, data }`. `data` is the event time as a UT Julian day.
 *   `flag` is 0 when found, -2 when the body never rises or sets that day (circumpolar), -1 on error.
 * @example
 * const geo: [number, number, number] = [73.86, 18.52, 560]; // Pune
 * const rise = rise_trans(jd, constants.SE_SUN, null, constants.SEFLG_SWIEPH, constants.SE_CALC_RISE, geo, 0, 0);
 * revjul(rise.data, constants.SE_GREG_CAL); // UT date and hour
 */
export function rise_trans(
  tjd_ut: number, ipl: number, starname: string | null, epheflag: number, rsmi: number,
  geopos: Geopos, atpress: number, attemp: number,
): RiseTrans {
  return riseTrans(tjd_ut, ipl, starname, epheflag, rsmi, geopos, atpress, attemp, 0);
}

/**
 * Like `rise_trans`, but against a raised or lowered horizon (hills, sea).
 *
 * @param tjd_ut Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Body number, e.g. `constants.SE_SUN`. Ignored when `starname` is set.
 * @param starname Fixed-star name, or null for a body.
 * @param epheflag Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`.
 * @param rsmi What to find: `constants.SE_CALC_RISE`, `SE_CALC_SET`, `SE_CALC_MTRANSIT` (upper meridian transit)
 *   or `SE_CALC_ITRANSIT` (lower transit). Optionally add `SE_BIT_DISC_CENTER`, `SE_BIT_DISC_BOTTOM`,
 *   `SE_BIT_NO_REFRACTION`, `SE_BIT_CIVIL_TWILIGHT` / `NAUTIC` / `ASTRO` (Sun's centre at -6/-12/-18 degrees),
 *   or `SE_BIT_HINDU_RISING`.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param atpress Air pressure in hPa (mbar). 0 means: estimate it from the elevation.
 * @param attemp Air temperature in °C.
 * @param horhgt Altitude of the local horizon in degrees (positive for hills).
 * @returns `{ flag, error, data }`. `data` is the event time as a UT Julian day.
 *   `flag` is 0 when found, -2 when the body never rises or sets that day (circumpolar), -1 on error.
 */
export function rise_trans_true_hor(
  tjd_ut: number, ipl: number, starname: string | null, epheflag: number, rsmi: number,
  geopos: Geopos, atpress: number, attemp: number, horhgt: number,
): RiseTrans {
  return riseTrans(tjd_ut, ipl, starname, epheflag, rsmi, geopos, atpress, attemp, horhgt);
}

// --- fixed stars -------------------------------------------------------------------------

/**
 * Result of the `fixstar*` position functions. `data` has the six `calc` slots.
 */
export interface FixStar { flag: number; error: string; name: string; data: Six }
/**
 * Result of `fixstar_mag` and `fixstar2_mag`. `data` is the visual magnitude.
 */
export interface FixStarMag { flag: number; error: string; name: string; data: number }

const ZERO6 = (): Six => [0, 0, 0, 0, 0, 0];
const label = (r: StarRecord) => `${r.name},${r.nom}`;

function starPos(v2: boolean, star: string, tt: number, iflag: number): FixStar {
  const cat = activeCatalogue();
  const { rec, error } = v2 ? cat.lookupV2(star) : cat.lookupV1(star);
  if (!rec) return { flag: -1, error, name: star, data: ZERO6() };
  if ((iflag & 32768) && !state.topo) {
    return { flag: -1, error: 'geographic position has not been set', name: star, data: ZERO6() };
  }
  const r = starCalcTT(rec, tt, iflag);
  return { flag: r.flag, error: r.error, name: label(rec), data: r.data };
}

function starMag(v2: boolean, star: string): FixStarMag {
  const cat = activeCatalogue();
  const { rec, error } = v2 ? cat.lookupV2(star) : cat.lookupV1(star);
  if (!rec) return { flag: -1, error, name: star, data: 0 };
  return { flag: 0, error: '', name: label(rec), data: rec.mag };
}

/**
 * Position of a fixed star at a TT Julian day.
 *
 * `fixstar2` is the same with faster lookup; prefer it.
 * @param star Star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a catalogue line number. The start of a name is enough: the first match wins.
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param iflag Sum of `SEFLG_*` flags, as for `calc_ut` (e.g. `SEFLG_SPEED`, `SEFLG_SIDEREAL`, `SEFLG_EQUATORIAL`).
 * @returns `{ flag, error, name, data }`. `flag` is the flags used, or -1 if the star is not found.
 *   `name` is "traditional name,Bayer name". `data` has the same six slots as `calc`:
 *   [0] longitude, [1] latitude, [2] distance (AU), [3] to [5] speeds.
 */
export function fixstar(star: string, tjd_et: number, iflag: number): FixStar {
  return starPos(false, star, tjd_et, iflag);
}

/**
 * Position of a fixed star at a UT Julian day.
 *
 * `fixstar2_ut` is the same with faster lookup; prefer it.
 * @param star Star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a catalogue line number. The start of a name is enough: the first match wins.
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param iflag Sum of `SEFLG_*` flags, as for `calc_ut` (e.g. `SEFLG_SPEED`, `SEFLG_SIDEREAL`, `SEFLG_EQUATORIAL`).
 * @returns `{ flag, error, name, data }`. `flag` is the flags used, or -1 if the star is not found.
 *   `name` is "traditional name,Bayer name". `data` has the same six slots as `calc`:
 *   [0] longitude, [1] latitude, [2] distance (AU), [3] to [5] speeds.
 */
export function fixstar_ut(star: string, tjd_ut: number, iflag: number): FixStar {
  return starPos(false, star, utToTt(tjd_ut), iflag);
}

/**
 * Visual magnitude of a fixed star.
 *
 * @param star Star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a catalogue line number. The start of a name is enough: the first match wins.
 * @returns `{ flag, error, name, data }`. `data` is the magnitude; `flag` is -1 if not found.
 */
export function fixstar_mag(star: string): FixStarMag {
  return starMag(false, star);
}

/**
 * Position of a fixed star at a TT Julian day.
 *
 * Uses the built-in catalogue, or `sefstars.txt` from `set_ephe_path` if present.
 * @param star Star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a sorted catalogue number. Names must match exactly (case is ignored).
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param iflag Sum of `SEFLG_*` flags, as for `calc_ut` (e.g. `SEFLG_SPEED`, `SEFLG_SIDEREAL`, `SEFLG_EQUATORIAL`).
 * @returns `{ flag, error, name, data }`. `flag` is the flags used, or -1 if the star is not found.
 *   `name` is "traditional name,Bayer name". `data` has the same six slots as `calc`:
 *   [0] longitude, [1] latitude, [2] distance (AU), [3] to [5] speeds.
 */
export function fixstar2(star: string, tjd_et: number, iflag: number): FixStar {
  return starPos(true, star, tjd_et, iflag);
}

/**
 * Position of a fixed star at a UT Julian day.
 *
 * Uses the built-in catalogue, or `sefstars.txt` from `set_ephe_path` if present.
 * @param star Star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a sorted catalogue number. Names must match exactly (case is ignored).
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param iflag Sum of `SEFLG_*` flags, as for `calc_ut` (e.g. `SEFLG_SPEED`, `SEFLG_SIDEREAL`, `SEFLG_EQUATORIAL`).
 * @returns `{ flag, error, name, data }`. `flag` is the flags used, or -1 if the star is not found.
 *   `name` is "traditional name,Bayer name". `data` has the same six slots as `calc`:
 *   [0] longitude, [1] latitude, [2] distance (AU), [3] to [5] speeds.
 * @example
 * const { name, data } = fixstar2_ut('Spica', jd, constants.SEFLG_SPEED);
 * // name "Spica,alVir", data[0] longitude in degrees
 */
export function fixstar2_ut(star: string, tjd_ut: number, iflag: number): FixStar {
  return starPos(true, star, utToTt(tjd_ut), iflag);
}

/**
 * Visual magnitude of a fixed star.
 *
 * @param star Star name, e.g. "Spica"; ",alVir" for the Bayer designation; or a sorted catalogue number. Names must match exactly (case is ignored).
 * @returns `{ flag, error, name, data }`. `data` is the magnitude; `flag` is -1 if not found.
 */
export function fixstar2_mag(star: string): FixStarMag {
  return starMag(true, star);
}
