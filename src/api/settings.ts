/** Global setters and library information. */

import { state } from '../state.ts';
import { isValidMode } from '../core/ayanamsa.ts';
import { deltat } from '../core/time.ts';
import { getEngine } from '../engine/index.ts';

/** API level this library mirrors, plus our own version. */
export const SWEPH_API_VERSION = '2.10.03';
export const OPEN_SWEPH_VERSION = '0.1.0';

const SE_SIDBIT_USER_UT = 1024;
/** Passing this to set_delta_t_userdef restores automatic Delta T. */
const SE_DELTAT_AUTOMATIC = -1e-10;

export function close(): void {
  state.ephePath = '';
}

export function set_ephe_path(path: string): void {
  state.ephePath = path ?? '';
}

export function set_jpl_file(file: string): void {
  state.jplFile = file;
}

export function set_sid_mode(sid_mode: number, t0: number, ayan_t0: number): void {
  let mode = sid_mode & 0xff;
  const bits = sid_mode & ~0xff;
  // Like sweph, an unknown mode silently falls back to Fagan/Bradley.
  if (!isValidMode(mode)) mode = 0;
  let tt0 = t0;
  if (mode === 255 && (bits & SE_SIDBIT_USER_UT)) tt0 = t0 + deltat(t0);
  state.sid = { mode, bits, t0: tt0, ayanT0: ayan_t0 };
}

export function set_topo(geolon: number, geolat: number, elevation: number): void {
  state.topo = { lon: geolon, lat: geolat, alt: elevation };
}

export function set_delta_t_userdef(t_acc: number): void {
  state.deltaTUserDef = t_acc === SE_DELTAT_AUTOMATIC ? null : t_acc;
}

export function set_tid_acc(t_acc: number): void {
  state.tidAcc = t_acc;
}

export function get_tid_acc(): number {
  return state.tidAcc;
}

export function set_lapse_rate(lapse_rate: number): void {
  state.lapseRate = lapse_rate;
}

export function set_interpolate_nut(do_interpolate: boolean): void {
  state.interpolateNut = !!do_interpolate;
}

export function version(): string {
  return `${SWEPH_API_VERSION}-open-ephemeris.${OPEN_SWEPH_VERSION}`;
}

export function get_library_path(): string {
  return 'open-ephemeris';
}

export interface GetCurrentFileData { path: string; start: number; end: number; denum: number }

/** There are no ephemeris files; report the engine's name and valid range instead. */
export function get_current_file_data(_ifno: number): GetCurrentFileData {
  const e = getEngine();
  return { path: e.name, start: e.range[0], end: e.range[1], denum: 0 };
}
