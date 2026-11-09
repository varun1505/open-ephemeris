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

export function azalt(
  tjd_ut: number, calc_flag: number, geopos: Geopos, atpress: number, attemp: number,
  xin: [lon_or_ra: number, lat_or_dec: number, distance: number],
): [azimuth: number, true_altitude: number, apparent_altitude: number] {
  return azaltCore(tjd_ut, calc_flag, geopos, atpress, attemp, xin);
}

export function azalt_rev(
  tjd_ut: number, calc_flag: number, geopos: Geopos, xin: [azimuth: number, true_altitude: number],
): [number, number] {
  return azaltRevCore(tjd_ut, calc_flag, geopos, xin);
}

export function refrac(inalt: number, atpress: number, attemp: number, calc_flag: number): number {
  return refracSimple(inalt, atpress, attemp, calc_flag);
}

export function refrac_extended(
  inalt: number, geoalt: number, atpress: number, attemp: number, lapse_rate: number, calc_flag: number,
): { data: number; extended: [number, number, number, number] } {
  return refracExtended(inalt, geoalt, atpress, attemp, lapse_rate, calc_flag);
}

// --- rising, setting, transits ---------------------------------------------------------

export interface RiseTrans { flag: number; error: string; data: number }

export function rise_trans(
  tjd_ut: number, ipl: number, starname: string | null, epheflag: number, rsmi: number,
  geopos: Geopos, atpress: number, attemp: number,
): RiseTrans {
  return riseTrans(tjd_ut, ipl, starname, epheflag, rsmi, geopos, atpress, attemp, 0);
}

export function rise_trans_true_hor(
  tjd_ut: number, ipl: number, starname: string | null, epheflag: number, rsmi: number,
  geopos: Geopos, atpress: number, attemp: number, horhgt: number,
): RiseTrans {
  return riseTrans(tjd_ut, ipl, starname, epheflag, rsmi, geopos, atpress, attemp, horhgt);
}

// --- fixed stars -------------------------------------------------------------------------

export interface FixStar { flag: number; error: string; name: string; data: Six }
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

export function fixstar(star: string, tjd_et: number, iflag: number): FixStar {
  return starPos(false, star, tjd_et, iflag);
}

export function fixstar_ut(star: string, tjd_ut: number, iflag: number): FixStar {
  return starPos(false, star, utToTt(tjd_ut), iflag);
}

export function fixstar_mag(star: string): FixStarMag {
  return starMag(false, star);
}

export function fixstar2(star: string, tjd_et: number, iflag: number): FixStar {
  return starPos(true, star, tjd_et, iflag);
}

export function fixstar2_ut(star: string, tjd_ut: number, iflag: number): FixStar {
  return starPos(true, star, utToTt(tjd_ut), iflag);
}

export function fixstar2_mag(star: string): FixStarMag {
  return starMag(true, star);
}
