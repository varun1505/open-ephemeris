/** Global settings, mirroring the process-wide state of the Swiss Ephemeris API. */

export interface SiderealSettings {
  mode: number;
  /** Extra SE_SIDBIT_* option bits passed with the mode. */
  bits: number;
  t0: number;
  ayanT0: number;
}

export const state = {
  sid: { mode: 0, bits: 0, t0: 0, ayanT0: 0 } as SiderealSettings,
  topo: null as null | { lon: number; lat: number; alt: number },
  deltaTUserDef: null as null | number,
  /** Lunar tidal acceleration, arcsec/century^2. Default matches sweph with its ephemeris files. */
  tidAcc: -25.936,
  lapseRate: 0.0065,
  interpolateNut: false,
  ephePath: '',
  jplFile: 'de431.eph',
};

export function resetState(): void {
  state.sid = { mode: 0, bits: 0, t0: 0, ayanT0: 0 };
  state.topo = null;
  state.deltaTUserDef = null;
  state.tidAcc = -25.936;
  state.lapseRate = 0.0065;
  state.interpolateNut = false;
}
