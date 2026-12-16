/**
 * open-ephemeris: a drop-in, MIT-licensed replacement for the `sweph` package.
 *
 * Every function and constant of sweph is exported with the same name,
 * arguments and return shape. Replace `from 'sweph'` with
 * `from 'open-ephemeris'` and nothing else changes.
 *
 * Time scales: functions ending in `_ut` take a UT Julian day (from `julday`
 * or `utc_to_jd(...).data[1]`). The others take TT (`utc_to_jd(...).data[0]`,
 * or `ut + deltat(ut)`). Angles are degrees; east longitude and north
 * latitude are positive.
 *
 * @example
 * import { julday, calc_ut, constants } from 'open-ephemeris';
 * const jd = julday(2000, 1, 1, 12, constants.SE_GREG_CAL);
 * const sun = calc_ut(jd, constants.SE_SUN, constants.SEFLG_SPEED).data[0];
 *
 * @packageDocumentation
 */

import { constants } from './constants.ts';
import * as calcApi from './api/calc.ts';
import * as timeApi from './api/time.ts';
import * as settingsApi from './api/settings.ts';
import * as ayaApi from './api/ayanamsa.ts';
import * as utilApi from './api/util.ts';
import * as housesApi from './api/houses.ts';
import * as horizonApi from './api/horizon.ts';
import * as eclipsesApi from './api/eclipses.ts';
import * as phenomenaApi from './api/phenomena.ts';

export * from './api/calc.ts';
export * from './api/time.ts';
export {
  close, set_ephe_path, set_jpl_file, set_sid_mode, set_topo, set_delta_t_userdef, set_tid_acc,
  get_tid_acc, set_lapse_rate, set_interpolate_nut, version, get_library_path, get_current_file_data,
} from './api/settings.ts';
export * from './api/ayanamsa.ts';
export {
  degnorm, radnorm, difdegn, difdeg2n, difrad2n, deg_midp, rad_midp, d2l, csnorm, difcsn, difcs2n,
  csroundsec, cs2degstr, cs2lonlatstr, cs2timestr, split_deg, cotrans, cotrans_sp,
} from './api/util.ts';
export * from './api/houses.ts';
export * from './api/horizon.ts';
export * from './api/eclipses.ts';
export * from './api/phenomena.ts';
export { constants };

/** Engine control: not part of the sweph API. */
export { setEngine, getEngine, createAstronomyEngine, createJplEngine } from './engine.ts';
export type { EphemerisEngine, EngineBody, StateVector } from './engine.ts';

const fns = {
  ...calcApi, ...timeApi, ...settingsApi, ...ayaApi, ...utilApi,
  ...housesApi, ...horizonApi, ...eclipsesApi, ...phenomenaApi,
};
// Internal helpers that are not part of the sweph surface.
const { SWEPH_API_VERSION: _v, OPEN_SWEPH_VERSION: _o, SPLIT: _s, ...api } = fns as typeof fns & Record<string, unknown>;

/** Same shape as sweph's default export: all functions, `constants`, and the raw function table. */
export const sweph = { ...api, constants, sweph: api, default: api } as typeof api & {
  constants: typeof constants; sweph: typeof api; default: typeof api;
};
export default sweph;
