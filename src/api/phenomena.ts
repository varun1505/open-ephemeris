/**
 * Phenomena: phases and magnitudes, orbital elements, nodes and apsides,
 * longitude crossings, and heliacal events.
 */

import { phenoTT, type PhenoResult } from '../core/pheno.ts';
import { orbitalElements, orbitMaxMinTrue, orbitSupported, type Elements17 } from '../core/orbit.ts';
import { nodApsTT, type NodApsResult } from '../core/orbit-nodes.ts';
import {
  CrossError, helioCrossRefused, helioCrossTT, mooncrossNodeTT, mooncrossTT, solcrossTT,
} from '../core/cross.ts';
import { F } from '../core/calc.ts';
import { ttToUt, utToTt } from '../core/time.ts';
import { get_planet_name } from './calc.ts';
import type { HeliacalPhenoData } from './types.ts';
import { heliacalPhenoUt, heliacalUt, visLimitMag, type HeliacalResult, type VisLimitResult } from '../core/heliacal.ts';

export type { PhenoResult as Pheno } from '../core/pheno.ts';
export type { NodApsResult as NodAps } from '../core/orbit-nodes.ts';

// --- pheno -----------------------------------------------------------------

export function pheno(tjd_et: number, ipl: number, iflag: number): PhenoResult {
  return phenoTT(tjd_et, ipl, iflag);
}

export function pheno_ut(tjd_ut: number, ipl: number, iflag: number): PhenoResult {
  return phenoTT(utToTt(tjd_ut), ipl, iflag);
}

// --- nodes and apsides -------------------------------------------------------

export function nod_aps(tjd_et: number, ipl: number, iflag: number, method: number): NodApsResult {
  return nodApsTT(tjd_et, ipl, iflag, method);
}

export function nod_aps_ut(tjd_ut: number, ipl: number, iflag: number, method: number): NodApsResult {
  return nodApsTT(utToTt(tjd_ut), ipl, iflag, method);
}

// --- orbital elements --------------------------------------------------------

function elementsError(ipl: number): string | null {
  if (orbitSupported(ipl)) return null;
  if ((ipl >= 15 && ipl <= 20) || ipl >= 10000) return `open-ephemeris: body ${ipl} (asteroid) needs an engine with asteroid data`;
  return `error in swe_get_orbital_elements(): object ${ipl} not valid\n`;
}

export function get_orbital_elements(
  tjd_et: number, ipl: number, _iflag: number,
): { flag: number; error: string; data: Elements17 } {
  const err = elementsError(ipl);
  if (err) return { flag: -1, error: err, data: new Array(17).fill(0) as Elements17 };
  // sweph ignores every flag here: elements are always heliocentric (the
  // Moon: geocentric), geometric, on the ecliptic and equinox of J2000.
  return { flag: 0, error: '', data: orbitalElements(tjd_et, ipl) };
}

export function orbit_max_min_true_distance(
  tjd_et: number, ipl: number, iflag: number,
): { flag: number; error: string; data: { max: number; min: number; true: number } } {
  // The Sun is allowed here: its distances are those of the Earth's orbit.
  const err = ipl === 0 ? null : elementsError(ipl);
  if (err) return { flag: -1, error: err, data: { max: 0, min: 0, true: 0 } };
  const helio = (iflag & (F.HELCTR | F.BARYCTR)) !== 0;
  return { flag: 0, error: '', data: orbitMaxMinTrue(tjd_et, ipl, helio) };
}

// --- crossings ---------------------------------------------------------------

export interface Cross { date: number; error: string }
export interface NodeCross extends Cross { longitude: number; latitude: number }

function crossing(start: number, f: () => number): Cross {
  try {
    return { date: f(), error: '' };
  } catch (e) {
    // sweph reports a failed search as a date one day before the start.
    if (e instanceof CrossError) return { date: start - 1, error: e.message };
    throw e;
  }
}

export function solcross(x2cross: number, jd_et: number, flag: number): Cross {
  return crossing(jd_et, () => solcrossTT(x2cross, jd_et, flag));
}

export function solcross_ut(x2cross: number, jd_ut: number, flag: number): Cross {
  return crossing(jd_ut, () => ttToUt(solcrossTT(x2cross, utToTt(jd_ut), flag)));
}

export function mooncross(x2cross: number, jd_et: number, flag: number): Cross {
  return crossing(jd_et, () => mooncrossTT(x2cross, jd_et, flag));
}

export function mooncross_ut(x2cross: number, jd_ut: number, flag: number): Cross {
  return crossing(jd_ut, () => ttToUt(mooncrossTT(x2cross, utToTt(jd_ut), flag)));
}

function nodeCrossing(start: number, toTT: (t: number) => number, fromTT: (t: number) => number, flag: number): NodeCross {
  try {
    const r = mooncrossNodeTT(toTT(start), flag);
    return { date: fromTT(r.tt), error: '', longitude: r.lon, latitude: r.lat };
  } catch (e) {
    if (e instanceof CrossError) return { date: start - 1, error: e.message, longitude: 0, latitude: 0 };
    throw e;
  }
}

export function mooncross_node(jd_et: number, flag: number): NodeCross {
  return nodeCrossing(jd_et, (t) => t, (t) => t, flag);
}

export function mooncross_node_ut(jd_ut: number, flag: number): NodeCross {
  return nodeCrossing(jd_ut, utToTt, ttToUt, flag);
}

function helioCrossing(
  ipl: number, x2cross: number, start: number, flag: number, dir: number, ut: boolean,
): Cross & { flag: number } {
  if (helioCrossRefused(ipl)) {
    return { date: 0, flag: -1, error: `swe_helio_cross: not possible for object ${ipl} = ${get_planet_name(ipl)}` };
  }
  try {
    const tt = ut ? utToTt(start) : start;
    const r = helioCrossTT(ipl, x2cross, tt, flag, dir);
    return { date: ut ? ttToUt(r) : r, flag: 0, error: '' };
  } catch (e) {
    if (e instanceof CrossError) return { date: 0, flag: -1, error: e.message };
    throw e;
  }
}

export function helio_cross(ipl: number, x2cross: number, jd_et: number, flag: number, dir: number): Cross & { flag: number } {
  return helioCrossing(ipl, x2cross, jd_et, flag, dir, false);
}

export function helio_cross_ut(ipl: number, x2cross: number, jd_ut: number, flag: number, dir: number): Cross & { flag: number } {
  return helioCrossing(ipl, x2cross, jd_ut, flag, dir, true);
}

// --- heliacal events -----------------------------------------------------------

export type { HeliacalPhenoData } from './types.ts';
export interface HeliacalPheno { flag: number; error: string; data: HeliacalPhenoData }

type Geo = [number, number, number];
type Atm = [number, number, number, number];
type Obs = [number, number, number, number, number, number];

export function heliacal_ut(
  tjd_ut: number, dgeo: Geo, datm: Atm, dobs: Obs, object_name: string, event_type: number, hel_flag: number,
): HeliacalResult {
  return heliacalUt(tjd_ut, dgeo, datm, dobs, object_name, event_type, hel_flag);
}

export function heliacal_pheno_ut(
  tjd_ut: number, dgeo: Geo, datm: Atm, dobs: Obs, object_name: string, event_type: number, hel_flag: number,
): HeliacalPheno {
  // The core always fills exactly 30 slots.
  return heliacalPhenoUt(tjd_ut, dgeo, datm, dobs, object_name, event_type, hel_flag) as HeliacalPheno;
}

export function vis_limit_mag(
  tjd_ut: number, dgeo: Geo, datm: Atm, dobs: Obs, objectname: string, helflag: number,
): VisLimitResult {
  return visLimitMag(tjd_ut, dgeo, datm, dobs, objectname, helflag);
}
