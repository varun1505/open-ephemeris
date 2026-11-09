/**
 * Solar and lunar eclipses, and occultations by the Moon (the swe_sol_eclipse_*,
 * swe_lun_eclipse_* and swe_lun_occult_* family).
 *
 * The geometry follows Meeus ("Astronomical Algorithms", ch. 54-55) and the
 * Besselian-element method of the Explanatory Supplement. Return shapes and
 * flag values follow sweph.
 */

import { utToTt, ttToUt } from '../core/time.ts';
import {
  PLANET_RADIUS, SUN_TARGET, axisHit, shadow, surfaceLonLat, EARTH_A, type Target,
} from '../core/eclipse-geom.ts';
import { ECL, globalEclipse, type GlobalEclipse } from '../core/eclipse-global.ts';
import {
  instantType, localAttributes, localEclipse, sunRiseSetBetween, sunUp, targetRiseSetBetween, type LocalEclipse,
} from '../core/eclipse-local.ts';
import { nextConjunction } from '../core/eclipse-search.ts';
import { scale } from '../core/math.ts';
import { calcSafe, F } from '../core/calc.ts';
import { solarSaros } from '../core/eclipse-saros.ts';
import {
  lunarHow, lunarLocal, lunarSearch,
} from '../core/eclipse-lunar.ts';
import { starTarget } from '../core/eclipse-star.ts';
import type {
  EclipseAttributes, EclipseAttributes2, EclipseCoords, EclipseTimes, EclipseTimes2, EclipseTimes3, EclipseTimes4,
  LunEclipseAttributes, LunEclipseAttributes2,
} from './types.ts';

export type {
  EclipseAttributes, EclipseAttributes2, EclipseCoords, EclipseTimes, EclipseTimes2, EclipseTimes3, EclipseTimes4,
  LunEclipseAttributes, LunEclipseAttributes2,
} from './types.ts';

// ---- result types (same names and tuple lengths as sweph's declarations) ----

/**
 * Result of `sol_eclipse_when_glob` and `lun_occult_when_glob`. Times in `data` are UT Julian days.
 */
export interface EclipseWhenGlob { flag: number; error: string; data: EclipseTimes3 }
/**
 * Result of `sol_eclipse_how`. `data` holds the local circumstances (magnitude, obscuration, saros).
 */
export interface SolEclipseHow { flag: number; error: string; data: EclipseAttributes2 }
/**
 * Result of `sol_eclipse_when_loc`. `data`: contact times (UT). `attributes`: circumstances at maximum.
 */
export interface SolEclipseWhenLoc { flag: number; error: string; data: EclipseTimes4; attributes: EclipseAttributes2 }
/**
 * Result of `sol_eclipse_where`. `data[0]`, `data[1]`: longitude and latitude of the central line.
 */
export interface SolEclipseWhere { flag: number; error: string; data: EclipseCoords; attributes: EclipseAttributes2 }
/**
 * Result of `lun_occult_when_loc`. `data`: contact times (UT). `attributes`: circumstances at maximum.
 */
export interface LunOccultWhenLoc { flag: number; error: string; data: EclipseTimes4; attributes: EclipseAttributes }
/**
 * Result of `lun_occult_where`. `data[0]`, `data[1]`: longitude and latitude of the central line.
 */
export interface LunOccultWhere { flag: number; error: string; data: EclipseCoords; attributes: LunEclipseAttributes2 }
/**
 * Result of `lun_eclipse_when`. Times in `data` are UT Julian days; 0 for phases that do not occur.
 */
export interface LunEclipseWhen { flag: number; error: string; data: EclipseTimes }
/**
 * Result of `lun_eclipse_how`. `data` holds magnitudes and the Moon's position.
 */
export interface LunEclipseHow { flag: number; error: string; data: LunEclipseAttributes }
/**
 * Result of `lun_eclipse_when_loc`. `data`: phase times plus moonrise and moonset (UT).
 */
export interface LunEclipseWhenLoc { flag: number; error: string; data: EclipseTimes2; attributes: LunEclipseAttributes }

// The helpers below build plain arrays; each public function casts its
// result to the tuple type above. The array lengths match those types.
interface RawWhenGlob { flag: number; error: string; data: number[] }
interface RawWhere { flag: number; error: string; data: number[]; attributes: number[] }
interface RawHow { flag: number; error: string; data: number[] }
interface RawWhenLoc { flag: number; error: string; data: number[]; attributes: number[] }

type Geopos = [longitude: number, latitude: number, elevation: number];

const ERR = -1;
const fmtJd = (t: number) => t.toFixed(6);

// --- argument checks, with sweph's TypeError messages ---------------------------------

const JD_UT = 'julian day in universal time', EPH = 'ephemeris flag', ECL_TYPE = 'eclipse type';
const BACK = 'backwards search', IPL = 'target object ID';

function argc(args: IArguments, names: string[]): void {
  if (args.length < names.length) throw new TypeError(`Expecting ${names.length} arguments: ${names.join(', ')}`);
}
function num(v: unknown, pos: number, what: string): void {
  if (typeof v !== 'number') throw new TypeError(`Argument ${pos} should be a number - ${what}`);
}
function bool(v: unknown, pos: number): void {
  if (typeof v !== 'boolean') throw new TypeError(`Argument ${pos} should be a boolean - ${BACK}`);
}
function geo(v: unknown, pos: number): void {
  if (!Array.isArray(v) || v.length < 3 || !v.slice(0, 3).every((x) => typeof x === 'number')) {
    throw new TypeError(`Argument ${pos} should be an array of 3 numbers - geographic coordinates [longitude, latitude, elevation]`);
  }
}
function star(v: unknown, pos: number): void {
  if (v !== null && typeof v !== 'string') throw new TypeError(`Argument ${pos} should be a string or NULL - target star name`);
}

// --- type filters ------------------------------------------------------------------

/**
 * sweph's ifltype filter for solar eclipses and occultations, worked out by
 * probing: 0 means any. A lone type bit (TOTAL, ANNULAR, PARTIAL or HYBRID)
 * accepts both central and non-central eclipses of that type. Otherwise an
 * eclipse must share a type bit and a centrality bit with the filter, so a
 * filter with several type bits and no centrality bit matches nothing.
 */
function solarFilter(ifltype: number): { accept: (type: number) => boolean; error?: string } {
  let f = ifltype === 0 ? 63 : ifltype & 63;
  if (f === (ECL.PARTIAL | ECL.CENTRAL)) return { accept: () => false, error: 'central partial eclipses do not exist' };
  if (f === (ECL.ANNULAR_TOTAL | ECL.NONCENTRAL)) {
    return { accept: () => false, error: 'non-central hybrid (annular-total) eclipses do not exist' };
  }
  if (f === ECL.TOTAL || f === ECL.ANNULAR || f === ECL.PARTIAL || f === ECL.ANNULAR_TOTAL) f |= 3;
  return { accept: (t) => (t & f & ~3) !== 0 && (t & f & 3) !== 0 };
}

/** Whether any eclipse type can pass the filter at all. */
function filterCanMatch(accept: (t: number) => boolean): boolean {
  const kinds = [5, 6, 9, 10, 18, 33];
  return kinds.some(accept);
}

const NOT_FOUND = 'open-ephemeris: no eclipse of the requested type exists';

// --- targets -----------------------------------------------------------------------

function occultTarget(ipl: number, starname: string | null): Target | string {
  if (starname && starname.length > 0) return starTarget(starname);
  if (ipl === 1) return 'occultation of the Moon by itself is not possible';
  // sweph never returns for the Earth; refuse it.
  if (ipl === 14) return 'occultation of the Earth by the Moon is not possible';
  if (ipl >= 40 && ipl < 10000 && !(ipl in PLANET_RADIUS)) {
    return `error no elements for fictitious body no ${String(ipl - 40).padStart(7)}`;
  }
  // Anything swe_calc can compute (planets, nodes, apogees) can be occulted.
  const probe = calcSafe(2451545, ipl, F.SWIEPH);
  if (probe.flag < 0) return probe.error;
  return { ipl, star: null, radius: PLANET_RADIUS[ipl] ?? 0 };
}

// --- global search -------------------------------------------------------------------

/** Lunations to try before giving up (about 600 years). */
const MAX_LUNATIONS = 7500;
const START_GAP = 1e-4;

function searchGlobal(
  startUt: number, tgt: Target, backwards: boolean, accept: (g: GlobalEclipse) => boolean, full = true,
): GlobalEclipse | null {
  const dir = backwards ? -1 : 1;
  let tt = utToTt(startUt) - dir * 2;
  for (let i = 0; i < MAX_LUNATIONS; i++) {
    const tc = nextConjunction(tt, tgt, dir);
    if (!Number.isFinite(tc)) return null;
    tt = tc + dir * 0.5;
    const g = globalEclipse(tc, tgt, full);
    if (!g) continue;
    // sweph skips an eclipse whose maximum is within 0.0001 day of the start.
    const after = backwards ? g.times[0]! < startUt - START_GAP : g.times[0]! > startUt + START_GAP;
    if (after && accept(g)) return g;
  }
  return null;
}

// --- solar eclipses ------------------------------------------------------------------

/**
 * Next solar eclipse anywhere on Earth, after (or before) a given time.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param ifltype Eclipse types to accept, or 0 for any: `constants.SE_ECL_TOTAL`, `SE_ECL_ANNULAR`, `SE_ECL_PARTIAL`,
 *   `SE_ECL_ANNULAR_TOTAL` (hybrid), optionally combined with `SE_ECL_CENTRAL` / `SE_ECL_NONCENTRAL`.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data }`. `flag` is the eclipse type (`SE_ECL_TOTAL`, `SE_ECL_ANNULAR`, `SE_ECL_PARTIAL`, `SE_ECL_ANNULAR_TOTAL`,
 *   plus `SE_ECL_CENTRAL` or `SE_ECL_NONCENTRAL`), or -1 on error (read `error`).
 *   `data` (UT Julian days, 0 if not applicable): [0] maximum, [1] local noon of the eclipse, [2] start, [3] end,
 *   [4] totality start, [5] totality end, [6] central line start, [7] central line end,
 *   [8] annular becomes total, [9] total becomes annular.
 */
export function sol_eclipse_when_glob(tjd_start: number, ifl: number, ifltype: number, backwards: boolean): EclipseWhenGlob {
  argc(arguments, ['tjd_start', 'ifl', 'ifltype', 'backward']);
  num(tjd_start, 1, JD_UT); num(ifl, 2, EPH); num(ifltype, 3, ECL_TYPE); bool(backwards, 4);
  return whenGlob(tjd_start, SUN_TARGET, ifltype, backwards) as EclipseWhenGlob;
}

function whenGlob(tjd_start: number, tgt: Target, ifltype: number, backwards: boolean): RawWhenGlob {
  const zero = new Array(10).fill(0);
  const { accept, error } = solarFilter(ifltype);
  if (error) return { flag: ERR, error, data: zero };
  if (!filterCanMatch(accept)) return { flag: ERR, error: NOT_FOUND, data: zero };
  const g = searchGlobal(tjd_start, tgt, backwards, (e) => accept(e.type));
  if (!g) return { flag: ERR, error: NOT_FOUND, data: zero };
  return { flag: g.type, error: '', data: g.times };
}

/** Central line point (or the point nearest the axis) and its attributes. */
function whereCore(tjd_ut: number, tgt: Target): { type: number; lon: number; lat: number } {
  const tt = utToTt(tjd_ut);
  const sh = shadow(tt, tgt);
  const hit = axisHit(sh);
  const Q = hit ? hit.Q : scale(sh.P, EARTH_A / sh.rho);
  const [lon, lat] = surfaceLonLat(tt, Q);
  return { type: instantType(tt, tgt), lon, lat };
}

/**
 * Where on Earth a solar eclipse is central (or greatest) at a given time.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @returns `{ flag, error, data, attributes }`. `flag` is the eclipse type, or 0 if no eclipse at that time.
 *   `data`: [0] longitude, [1] latitude of the central line (or nearest point), degrees. Slots 2-9 are 0.
 *   `attributes`: [0] fraction of the Sun's diameter covered, [1] Moon/Sun diameter ratio,
 *   [2] fraction of the Sun's disc covered (obscuration), [3] umbra diameter (km), [4] Sun azimuth,
 *   [5] Sun true altitude, [6] Sun apparent altitude, [7] Moon-Sun separation (degrees),
 *   [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
 */
export function sol_eclipse_where(tjd_ut: number, ifl: number): SolEclipseWhere {
  argc(arguments, ['tjd_ut', 'ifl']);
  num(tjd_ut, 1, JD_UT); num(ifl, 2, EPH);
  const w = whereCore(tjd_ut, SUN_TARGET);
  const data = new Array(10).fill(0);
  data[0] = w.lon; data[1] = w.lat;
  const attributes = solarAttributes(tjd_ut, [w.lon, w.lat, 0], SUN_TARGET);
  const r: RawWhere = w.type
    ? { flag: w.type, error: '', data, attributes }
    : { flag: 0, error: `no solar eclipse at tjd = ${fmtJd(tjd_ut)}`, data, attributes };
  return r as SolEclipseWhere;
}

/** Attributes as sweph returns them: 11 for the Sun (with saros), 8 for occultations. */
function solarAttributes(tjd_ut: number, geo: readonly number[], tgt: Target): number[] {
  const a = localAttributes(utToTt(tjd_ut), geo, tgt).attr;
  if (tgt !== SUN_TARGET) return a.slice(0, 8);
  a.push(...solarSaros(tjd_ut));
  return a;
}

/**
 * Circumstances of a solar eclipse at a given time and place.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @returns `{ flag, error, data }`. `flag` is 0 if no eclipse is visible there, otherwise the type plus `SE_ECL_VISIBLE`.
 *   `data` uses the same 11 slots as `attributes` below.
 *   `attributes`: [0] fraction of the Sun's diameter covered, [1] Moon/Sun diameter ratio,
 *   [2] fraction of the Sun's disc covered (obscuration), [3] umbra diameter (km), [4] Sun azimuth,
 *   [5] Sun true altitude, [6] Sun apparent altitude, [7] Moon-Sun separation (degrees),
 *   [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
 */
export function sol_eclipse_how(tjd_ut: number, ifl: number, geopos: Geopos): SolEclipseHow {
  argc(arguments, ['tjd_ut', 'ifl', 'geopos']);
  num(tjd_ut, 1, JD_UT); num(ifl, 2, EPH); geo(geopos, 3);
  return howCore(tjd_ut, geopos, SUN_TARGET) as SolEclipseHow;
}

function howCore(tjd_ut: number, geopos: readonly number[], tgt: Target): RawHow {
  const tt = utToTt(tjd_ut);
  const la = localAttributes(tt, geopos, tgt);
  const isSun = tgt === SUN_TARGET;
  if (!la.type || !la.visible) {
    const data = [0, 0, 0, 0, la.attr[4]!, la.attr[5]!, la.attr[6]!, la.attr[7]!, 0];
    if (isSun) data.push(0, 0);
    return { flag: 0, error: '', data };
  }
  const data = la.attr;
  if (isSun) data.push(...solarSaros(tjd_ut));
  return { flag: ECL.VISIBLE | la.type | (instantType(tt, tgt) & 3), error: '', data };
}

/** Local search shared by sol_eclipse_when_loc and lun_occult_when_loc. */
function whenLoc(tjd_start: number, geopos: readonly number[], tgt: Target, backwards: boolean): RawWhenLoc | null {
  const dir = backwards ? -1 : 1;
  // The local maximum can come hours after the global one, so start early
  // and test the local time below.
  let startUt = tjd_start - dir * 0.5;
  for (let i = 0; i < MAX_LUNATIONS; i++) {
    const g = searchGlobal(startUt, tgt, backwards, () => true, false);
    if (!g) return null;
    startUt = g.times[0]! + dir * 1e-3;
    const loc = localEclipse(g.ttMax, geopos, tgt);
    if (!loc) continue;
    const r = localResult(loc, geopos, tgt);
    if (!r) continue;
    const t0 = r.data[0]!;
    if (backwards ? t0 >= tjd_start - START_GAP : t0 <= tjd_start + START_GAP) continue;
    return r;
  }
  return null;
}

function localResult(loc: LocalEclipse, geo: readonly number[], tgt: Target): RawWhenLoc | null {
  const vis = (t: number) => Number.isFinite(t) && localAttributes(t, geo, tgt).visible;
  const contacts = [loc.c1, loc.c2, loc.c3, loc.c4];
  const begin = loc.c1, end = loc.c4;
  // For occultations sweph reports the rising and setting of the occulted body.
  const isSun = tgt === SUN_TARGET;
  const rise = isSun ? sunRiseSetBetween(begin, end, geo, true) : targetRiseSetBetween(begin, end, geo, tgt, true);
  const set = isSun ? sunRiseSetBetween(begin, end, geo, false) : targetRiseSetBetween(begin, end, geo, tgt, false);
  let flag = loc.type;
  if (vis(loc.tMax)) flag |= ECL.MAX_VISIBLE;
  const bits = [ECL.C1, ECL.C2, ECL.C3, ECL.C4];
  contacts.forEach((c, i) => { if (vis(c)) flag |= bits[i]!; });
  const anyVisible = (flag & (ECL.MAX_VISIBLE | ECL.C1 | ECL.C2 | ECL.C3 | ECL.C4)) !== 0
    || Number.isFinite(rise) || Number.isFinite(set);
  if (!anyVisible) return null;
  flag |= ECL.VISIBLE;
  if (!isSun) {
    // Occultation in daylight: the Sun is up at first or last contact.
    if (sunUp(loc.c1, geo)) flag |= ECL.PENUMBBEG;
    if (sunUp(loc.c4, geo)) flag |= ECL.PENUMBEND;
  }
  // When the maximum is below the horizon sweph reports sunrise or sunset
  // instead. It does not do this for occultations.
  let tMax = loc.tMax;
  if (isSun && !(flag & ECL.MAX_VISIBLE)) {
    if (Number.isFinite(rise) && rise > tMax) tMax = rise;
    else if (Number.isFinite(set) && set < tMax) tMax = set;
  }
  // sweph flags the eclipse non-central when the shadow axis misses the Earth at that moment.
  if (instantType(tMax, tgt) & ECL.NONCENTRAL) flag |= ECL.NONCENTRAL;
  const ut = (t: number) => (Number.isFinite(t) ? ttToUt(t) : 0);
  const data = [ut(tMax), ut(loc.c1), ut(loc.c2), ut(loc.c3), ut(loc.c4), ut(rise), ut(set)];
  const attributes = solarAttributes(ttToUt(tMax), geo, tgt);
  return { flag, error: '', data, attributes };
}

/**
 * Next solar eclipse visible from a given place.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data, attributes }`. `flag` holds the eclipse type plus `SE_ECL_VISIBLE`, `SE_ECL_MAX_VISIBLE` and `SE_ECL_1ST_VISIBLE` ...
 *   `SE_ECL_4TH_VISIBLE` for the parts that can be seen; -1 on error.
 *   `data` (UT Julian days, 0 if none): [0] maximum, [1] first contact, [2] second contact, [3] third contact,
 *   [4] fourth contact, [5] sunrise during the eclipse, [6] sunset during the eclipse.
 *   If the maximum is below the horizon, [0] is the sunrise or sunset instead.
 *   `attributes`: [0] fraction of the Sun's diameter covered, [1] Moon/Sun diameter ratio,
 *   [2] fraction of the Sun's disc covered (obscuration), [3] umbra diameter (km), [4] Sun azimuth,
 *   [5] Sun true altitude, [6] Sun apparent altitude, [7] Moon-Sun separation (degrees),
 *   [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
 * @example
 * const geo: [number, number, number] = [73.86, 18.52, 560];
 * const ecl = sol_eclipse_when_loc(jd, constants.SEFLG_SWIEPH, geo, false);
 * const maxUT = ecl.data[0], magnitude = ecl.attributes[0];
 */
export function sol_eclipse_when_loc(tjd_start: number, ifl: number, geopos: Geopos, backwards: boolean): SolEclipseWhenLoc {
  argc(arguments, ['tjd_start', 'ifl', 'geopos', 'backward']);
  num(tjd_start, 1, JD_UT); num(ifl, 2, EPH); geo(geopos, 3); bool(backwards, 4);
  const r = whenLoc(tjd_start, geopos, SUN_TARGET, backwards);
  const out: RawWhenLoc = r ?? { flag: ERR, error: NOT_FOUND, data: new Array(7).fill(0), attributes: new Array(11).fill(0) };
  return out as SolEclipseWhenLoc;
}

// --- occultations ------------------------------------------------------------------

/**
 * Next occultation of a planet or star by the Moon, anywhere on Earth.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Occulted body number, e.g. `constants.SE_VENUS`. Ignored when `starname` is set.
 * @param starname Fixed-star name (e.g. "Regulus"), or null to use `ipl`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param ifltype Eclipse types to accept, or 0 for any: `constants.SE_ECL_TOTAL`, `SE_ECL_ANNULAR`, `SE_ECL_PARTIAL`,
 *   `SE_ECL_ANNULAR_TOTAL` (hybrid), optionally combined with `SE_ECL_CENTRAL` / `SE_ECL_NONCENTRAL`.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data }`, with the same slots as `sol_eclipse_when_glob`.
 */
export function lun_occult_when_glob(
  tjd_start: number, ipl: number, starname: string | null, ifl: number, ifltype: number, backwards: boolean,
): EclipseWhenGlob {
  argc(arguments, ['tjd_start', 'ipl', 'starname', 'ifl', 'ifltype', 'backward']);
  num(tjd_start, 1, JD_UT); num(ipl, 2, IPL); star(starname, 3); num(ifl, 4, EPH); num(ifltype, 5, ECL_TYPE); bool(backwards, 6);
  const tgt = occultTarget(ipl, starname);
  const r: RawWhenGlob = typeof tgt === 'string'
    ? { flag: ERR, error: tgt, data: new Array(10).fill(0) }
    : whenGlob(tjd_start, tgt, ifltype, backwards);
  return r as EclipseWhenGlob;
}

/**
 * Next occultation of a planet or star by the Moon, visible from a given place.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Occulted body number, e.g. `constants.SE_VENUS`. Ignored when `starname` is set.
 * @param starname Fixed-star name (e.g. "Regulus"), or null to use `ipl`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data, attributes }`. `flag` holds the eclipse type plus `SE_ECL_VISIBLE`, `SE_ECL_MAX_VISIBLE` and `SE_ECL_1ST_VISIBLE` ...
 *   `SE_ECL_4TH_VISIBLE` for the parts that can be seen; -1 on error.
 *   `SE_ECL_OCC_BEG_DAYLIGHT` / `SE_ECL_OCC_END_DAYLIGHT` mean the Sun is up at the start / end.
 *   `data` (UT): [0] maximum, [1]-[4] contacts 1-4, [5] rising and [6] setting of the object during the event.
 *   `attributes`: [0] fraction of the object's diameter covered, [1] Moon/object diameter ratio,
 *   [2] fraction of the disc covered, [3] umbra diameter (km), [4] object azimuth, [5] true altitude,
 *   [6] apparent altitude, [7] separation from the Moon (degrees).
 */
export function lun_occult_when_loc(
  tjd_start: number, ipl: number, starname: string | null, ifl: number, geopos: Geopos, backwards: boolean,
): LunOccultWhenLoc {
  argc(arguments, ['tjd_start', 'ipl', 'starname', 'ifl', 'geopos', 'backward']);
  num(tjd_start, 1, JD_UT); num(ipl, 2, IPL); star(starname, 3); num(ifl, 4, EPH); geo(geopos, 5); bool(backwards, 6);
  const tgt = occultTarget(ipl, starname);
  const fail = (error: string): RawWhenLoc => ({ flag: ERR, error, data: new Array(7).fill(0), attributes: new Array(8).fill(0) });
  const r = typeof tgt === 'string' ? fail(tgt) : (whenLoc(tjd_start, geopos, tgt, backwards) ?? fail(NOT_FOUND));
  return r as LunOccultWhenLoc;
}

/**
 * Where on Earth an occultation by the Moon is central at a given time.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ipl Occulted body number, e.g. `constants.SE_VENUS`. Ignored when `starname` is set.
 * @param starname Fixed-star name (e.g. "Regulus"), or null to use `ipl`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @returns `{ flag, error, data, attributes }`. `flag` is the type, 0 if none at that time, -1 on error.
 *   `data`: [0] longitude, [1] latitude of the central line, degrees. Slots 2-9 are 0.
 *   `attributes`: [0] fraction of the object's diameter covered, [1] Moon/object diameter ratio,
 *   [2] fraction of the disc covered, [3] umbra diameter (km), [4] object azimuth, [5] true altitude,
 *   [6] apparent altitude, [7] separation from the Moon (degrees).
 */
export function lun_occult_where(tjd_ut: number, ipl: number, starname: string | null, ifl: number): LunOccultWhere {
  argc(arguments, ['tjd_ut', 'ipl', 'starname', 'ifl']);
  num(tjd_ut, 1, JD_UT); num(ipl, 2, IPL); star(starname, 3); num(ifl, 4, EPH);
  const tgt = occultTarget(ipl, starname);
  if (typeof tgt === 'string') {
    const r: RawWhere = { flag: ERR, error: tgt, data: new Array(10).fill(0), attributes: new Array(8).fill(0) };
    return r as LunOccultWhere;
  }
  const w = whereCore(tjd_ut, tgt);
  const data = new Array(10).fill(0);
  data[0] = w.lon; data[1] = w.lat;
  const attributes = solarAttributes(tjd_ut, [w.lon, w.lat, 0], tgt);
  // sweph reuses the solar message here.
  const r: RawWhere = w.type
    ? { flag: w.type, error: '', data, attributes }
    : { flag: 0, error: `no solar eclipse at tjd = ${fmtJd(tjd_ut)}`, data, attributes };
  return r as LunOccultWhere;
}

// --- lunar eclipses ------------------------------------------------------------------

/**
 * Next lunar eclipse after (or before) a given time.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param ifltype Eclipse types to accept, or 0 for any: `constants.SE_ECL_TOTAL`, `SE_ECL_PARTIAL`, `SE_ECL_PENUMBRAL`
 *   (or their sum).
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data }`. `flag` is `SE_ECL_TOTAL`, `SE_ECL_PARTIAL` or `SE_ECL_PENUMBRAL`, or -1 on error.
 *   `data` (UT Julian days, 0 if the phase does not occur): [0] maximum, [1] unused, [2] partial start,
 *   [3] partial end, [4] totality start, [5] totality end, [6] penumbral start, [7] penumbral end.
 * @example
 * const ecl = lun_eclipse_when(jd, constants.SEFLG_SWIEPH, 0, false);
 * const isTotal = (ecl.flag & constants.SE_ECL_TOTAL) !== 0;
 */
export function lun_eclipse_when(tjd_start: number, ifl: number, ifltype: number, backwards: boolean): LunEclipseWhen {
  argc(arguments, ['tjd_start', 'ifl', 'ifltype', 'backward']);
  num(tjd_start, 1, JD_UT); num(ifl, 2, EPH); num(ifltype, 3, ECL_TYPE); bool(backwards, 4);
  return lunarSearch(tjd_start, ifltype, backwards) as LunEclipseWhen;
}

/**
 * Circumstances of a lunar eclipse at a given time, as seen from a place.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @returns `{ flag, error, data }`. `flag` is the eclipse type, or 0 if there is no eclipse at that time.
 *   `data`: [0] umbral magnitude, [1] penumbral magnitude, [2] and [3] unused, [4] Moon azimuth,
 *   [5] Moon true altitude, [6] Moon apparent altitude, [7] Moon's distance from opposition (degrees),
 *   [8] umbral magnitude, [9] saros series, [10] member number in that series.
 */
export function lun_eclipse_how(tjd_ut: number, ifl: number, geopos: Geopos): LunEclipseHow {
  argc(arguments, ['tjd_ut', 'ifl', 'geopos']);
  num(tjd_ut, 1, JD_UT); num(ifl, 2, EPH); geo(geopos, 3);
  return lunarHow(tjd_ut, geopos) as LunEclipseHow;
}

/**
 * Next lunar eclipse visible from a given place.
 *
 * @param tjd_start Start time, Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param ifl Ephemeris flag, e.g. `constants.SEFLG_SWIEPH`. Other bits have no effect.
 * @param geopos `[longitude, latitude, elevation]`: degrees (east and north positive) and metres above sea level.
 * @param backwards true to search backward in time.
 * @returns `{ flag, error, data, attributes }`. `flag` is the type plus visibility bits, or -1 on error.
 *   `data` (UT Julian days, 0 if none): the 8 slots of `lun_eclipse_when`, then [8] moonrise, [9] moonset.
 *   `attributes`: [0] umbral magnitude, [1] penumbral magnitude, [2] and [3] unused, [4] Moon azimuth,
 *   [5] Moon true altitude, [6] Moon apparent altitude, [7] Moon's distance from opposition (degrees),
 *   [8] umbral magnitude, [9] saros series, [10] member number in that series.
 */
export function lun_eclipse_when_loc(tjd_start: number, ifl: number, geopos: Geopos, backwards: boolean): LunEclipseWhenLoc {
  argc(arguments, ['tjd_start', 'ifl', 'geopos', 'backward']);
  num(tjd_start, 1, JD_UT); num(ifl, 2, EPH); geo(geopos, 3); bool(backwards, 4);
  return lunarLocal(tjd_start, geopos, backwards) as LunEclipseWhenLoc;
}
