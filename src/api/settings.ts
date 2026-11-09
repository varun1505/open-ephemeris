/** Global setters and library information. */

import { state } from '../state.ts';
import { isValidMode } from '../core/ayanamsa.ts';
import { TIDAL_DEFAULT, deltat } from '../core/time.ts';
import { getEngine } from '../engine/index.ts';

/** API level this library mirrors, plus our own version. */
export const SWEPH_API_VERSION = '2.10.03';
export const OPEN_SWEPH_VERSION = '0.1.0';

const SE_SIDBIT_USER_UT = 1024;
/** Passing this to set_delta_t_userdef restores automatic Delta T. */
const SE_DELTAT_AUTOMATIC = -1e-10;

/**
 * Reset the library, as sweph does when it closes its files.
 *
 * Clears the ephemeris path, the sidereal mode (back to Fagan/Bradley), the topocentric
 * position and the tidal acceleration. A user-defined Delta T is kept, as in sweph.
 */
export function close(): void {
  state.ephePath = '';
  state.sid = { mode: 0, bits: 0, t0: 0, ayanT0: 0 };
  state.topo = null;
  state.tidAcc = TIDAL_DEFAULT;
}

/**
 * Set the folder(s) to look in for a `sefstars.txt` star catalogue.
 *
 * Planet positions do not use data files. Without a path, the built-in star catalogue is used.
 * @param path One or more folders, separated by ':' (or ';' on Windows). Empty string clears it.
 */
export function set_ephe_path(path: string): void {
  state.ephePath = path ?? '';
}

/**
 * Store a JPL file name. Kept for sweph compatibility; open-ephemeris does not read JPL files.
 *
 * @param file File name, e.g. "de431.eph".
 */
export function set_jpl_file(file: string): void {
  state.jplFile = file;
}

/**
 * Choose the ayanamsa for sidereal calculations.
 *
 * Affects `get_ayanamsa*` and every call made with `SEFLG_SIDEREAL`.
 * @param sid_mode Mode `SE_SIDM_*`, e.g. `constants.SE_SIDM_LAHIRI`. Add `SE_SIDBIT_*` option bits if needed.
 *   An unknown mode falls back to Fagan/Bradley (0), as in sweph.
 *   open-ephemeris: `SE_SIDBIT_SSY_PLANE` is not supported. `SE_SIDBIT_ECL_DATE` and `SE_SIDBIT_NO_PREC_OFFSET` act like the default.
 * @param t0 Only for `SE_SIDM_USER`: reference Julian day (TT; UT if `SE_SIDBIT_USER_UT` is set). Pass 0 otherwise.
 * @param ayan_t0 Only for `SE_SIDM_USER`: ayanamsa in degrees at `t0`. Pass 0 otherwise.
 * @example
 * set_sid_mode(constants.SE_SIDM_LAHIRI, 0, 0);
 * calc_ut(jd, constants.SE_SUN, constants.SEFLG_SIDEREAL);
 */
export function set_sid_mode(sid_mode: number, t0: number, ayan_t0: number): void {
  let mode = sid_mode & 0xff;
  const bits = sid_mode & ~0xff;
  // Like sweph, an unknown mode silently falls back to Fagan/Bradley.
  if (!isValidMode(mode)) mode = 0;
  let tt0 = t0;
  if (mode === 255 && (bits & SE_SIDBIT_USER_UT)) tt0 = t0 + deltat(t0);
  state.sid = { mode, bits, t0: tt0, ayanT0: ayan_t0 };
}

/**
 * Set the observer's place for topocentric positions (`SEFLG_TOPOCTR`).
 *
 * @param geolon Longitude in degrees, east positive.
 * @param geolat Latitude in degrees, north positive.
 * @param elevation Height above sea level in metres.
 */
export function set_topo(geolon: number, geolat: number, elevation: number): void {
  state.topo = { lon: geolon, lat: geolat, alt: elevation };
}

/**
 * Force a fixed Delta T for all later calculations.
 *
 * @param t_acc Delta T in days (seconds / 86400). Pass `constants.SE_DELTAT_AUTOMATIC` to go back to the built-in model.
 */
export function set_delta_t_userdef(t_acc: number): void {
  state.deltaTUserDef = t_acc === SE_DELTAT_AUTOMATIC ? null : t_acc;
}

/**
 * Store the lunar tidal acceleration. Read it back with `get_tid_acc`.
 *
 * It changes Delta T before 1955, as in sweph. `constants.SE_TIDAL_AUTOMATIC` restores the default (-25.936).
 * @param t_acc Tidal acceleration in arcsec/century^2, e.g. `constants.SE_TIDAL_DE431`.
 */
export function set_tid_acc(t_acc: number): void {
  state.tidAcc = t_acc === 999999 ? TIDAL_DEFAULT : t_acc;
}

/**
 * The lunar tidal acceleration last set with `set_tid_acc`.
 *
 * @returns Arcsec/century^2. Default -25.936, as sweph reports with its ephemeris files.
 */
export function get_tid_acc(): number {
  return state.tidAcc;
}

/**
 * Set the atmospheric lapse rate used for refraction and horizon dip.
 *
 * @param lapse_rate Temperature drop with height, in kelvin per metre. Default 0.0065.
 */
export function set_lapse_rate(lapse_rate: number): void {
  state.lapseRate = lapse_rate;
}

/**
 * Store the nutation interpolation switch. Kept for sweph compatibility; it has no effect.
 *
 * @param do_interpolate true to interpolate nutation (ignored).
 */
export function set_interpolate_nut(do_interpolate: boolean): void {
  state.interpolateNut = !!do_interpolate;
}

/**
 * Library version string.
 *
 * @returns "2.10.03-open-ephemeris.<version>". The first part is the sweph API level this library matches.
 */
export function version(): string {
  return `${SWEPH_API_VERSION}-open-ephemeris.${OPEN_SWEPH_VERSION}`;
}

/**
 * Path of the loaded library. Always "open-ephemeris": there is no native library.
 */
export function get_library_path(): string {
  return 'open-ephemeris';
}

/**
 * Result of `get_current_file_data`.
 * `path`: engine name. `start`, `end`: valid TT Julian day range. `denum`: always 0.
 */
export interface GetCurrentFileData { path: string; start: number; end: number; denum: number }

/**
 * Name and date range of the position source.
 *
 * There are no ephemeris files, so this reports the engine instead.
 * @param _ifno File number in sweph (0 planets, 1 Moon, ...). Ignored.
 * @returns `{ path, start, end, denum }`: engine name, first and last valid TT Julian day, and 0.
 */
export function get_current_file_data(_ifno: number): GetCurrentFileData {
  const e = getEngine();
  return { path: e.name, start: e.range[0], end: e.range[1], denum: 0 };
}
