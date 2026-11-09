/**
 * swe_rise_trans and swe_rise_trans_true_hor: times of rising, setting and
 * meridian transits.
 *
 * Definitions (they follow sweph, checked by observing its results):
 * - Rise and set: the true topocentric altitude of the body's centre equals
 *   the horizon height minus refraction, minus the semi-diameter for the
 *   upper limb (the default) or plus it for the lower limb. Refraction uses
 *   the extended model at the apparent horizon height. The dip of the
 *   horizon only matters when the horizon height is at or below it.
 * - Twilight (Sun only): the centre at -6, -12 or -18 degrees, geometric.
 * - Transits: the topocentric hour angle is 0 (upper) or 180 (lower).
 * - Events are searched in the 26 hours after the start time. If none is
 *   found, the body is circumpolar (flag -2).
 *
 * The root search samples the altitude every half hour and refines each sign
 * change by bisection with secant steps.
 */

import { calcTT, CalcError, F } from './calc.ts';
import { gastDeg, trueObliquity } from './frames.ts';
import { equToHor, extendedRefraction, horizonDip, pressureAtHeight, refracExtended, SE_APP_TO_TRUE } from './horizon.ts';
import { eclToEquDeg } from './horizon-azalt.ts';
import { KM_PER_AU, RAD, degnorm } from './math.ts';
import { activeCatalogue, starCalcTT, type StarRecord } from './stars.ts';
import { utToTt } from './time.ts';
import { state } from '../state.ts';

export const SE_CALC_RISE = 1;
export const SE_CALC_SET = 2;
export const SE_CALC_MTRANSIT = 4;
export const SE_CALC_ITRANSIT = 8;
const BIT_GEOCTR_NO_ECL_LAT = 128;
const BIT_DISC_CENTER = 256;
const BIT_NO_REFRACTION = 512;
const BIT_CIVIL_TWILIGHT = 1024;
const BIT_NAUTIC_TWILIGHT = 2048;
const BIT_ASTRO_TWILIGHT = 4096;
const BIT_DISC_BOTTOM = 8192;
const BIT_FIXED_DISC_SIZE = 16384;
const BIT_FORCE_SLOW_METHOD = 32768;

const EPHMASK = F.JPLEPH | F.SWIEPH | F.MOSEPH;

/** Body radii in km (IAU mean values). Index = sweph body number. */
const RADIUS_KM: Record<number, number> = {
  0: 696000, 1: 1737.4, 2: 2439.7, 3: 6051.8, 4: 3389.5, 5: 69911, 6: 58232, 7: 25362, 8: 24622, 9: 1188.3,
};
/** Distances (km) used for SE_BIT_FIXED_DISC_SIZE: 1 AU for the Sun, mean distance for the Moon. */
const FIXED_DIST_KM: Record<number, number> = { 0: KM_PER_AU, 1: 384400 };

/** Search window after the start time, days. */
const WINDOW = 26 / 24;
const STEP = 1 / 48;

export interface RiseTransResult { flag: number; error: string; data: number }

interface Place { ra: number; dec: number; dist: number }

export function riseTrans(
  ut: number, ipl: number, starname: string | null, epheflag: number, rsmi: number,
  geopos: number[], atpress: number, attemp: number, horhgt: number,
): RiseTransResult {
  const [lon, lat, height] = [geopos[0]!, geopos[1]!, geopos[2] ?? 0];
  let star: StarRecord | null = null;
  if (starname) {
    const r = activeCatalogue().lookupV1(starname);
    if (!r.rec) return { flag: -1, error: r.error, data: 0 };
    star = r.rec;
  }
  // sweph leaves the observer set as the topocentric position.
  state.topo = { lon, lat, alt: height };

  const geoNoLat = (rsmi & BIT_GEOCTR_NO_ECL_LAT) !== 0;
  const eph = epheflag & EPHMASK;

  const place = (t: number): Place => {
    const tt = utToTt(t);
    if (geoNoLat) {
      const x = position(star, ipl, tt, eph);
      const [ra, dec] = eclToEquDeg(x[0], 0, trueObliquity(tt));
      return { ra, dec, dist: x[2] };
    }
    const x = position(star, ipl, tt, eph | F.EQUATORIAL | F.TOPOCTR);
    return { ra: x[0], dec: x[1], dist: x[2] };
  };
  const lst = (t: number) => degnorm(gastDeg(t, utToTt(t)) + lon);

  try {
    // Rise and set bits take priority over transit bits; ITRANSIT wins over
    // MTRANSIT. No event bit means rise.
    if (!(rsmi & (SE_CALC_RISE | SE_CALC_SET)) && (rsmi & (SE_CALC_MTRANSIT | SE_CALC_ITRANSIT))) {
      const target = (rsmi & SE_CALC_ITRANSIT) ? 180 : 0;
      const t = findCrossing((x: number) => {
        let d = degnorm(lst(x) - place(x).ra - target);
        if (d > 180) d -= 360;
        return d;
      }, ut, +1, true);
      // A transit always exists in the window; this is a safety net.
      if (t === null) return { flag: -2, error: `rise or set not found for planet ${ipl}`, data: 0 };
      return { flag: 0, error: '', data: t };
    }
    const setting = (rsmi & SE_CALC_SET) !== 0;

    // Altitude the centre must reach.
    const isSun = !star && ipl === 0;
    let twilight = 0;
    if (isSun) {
      if (rsmi & BIT_ASTRO_TWILIGHT) twilight = -18;
      else if (rsmi & BIT_NAUTIC_TWILIGHT) twilight = -12;
      else if (rsmi & BIT_CIVIL_TWILIGHT) twilight = -6;
    }
    let base: number;
    let limb = 0;
    if (twilight) {
      base = twilight;
    } else {
      const hh = horhgt;
      if (rsmi & BIT_NO_REFRACTION) {
        base = hh;
      } else {
        const press = atpress === 0 ? pressureAtHeight(height) : atpress;
        const dip = horizonDip(height, press, attemp, state.lapseRate);
        if (hh > dip) {
          base = refracExtended(hh, height, press, attemp, state.lapseRate, SE_APP_TO_TRUE).data;
        } else {
          // Horizon at or below the dip: the visible horizon is the dip line.
          base = Math.min(hh, dip - extendedRefraction(dip, press, attemp));
        }
      }
      if (rsmi & BIT_DISC_CENTER) limb = 0;
      else if (rsmi & BIT_DISC_BOTTOM) limb = 1;
      else limb = -1;
    }
    const radius = star ? 0 : RADIUS_KM[ipl] ?? 0;
    const fixedDist = (rsmi & BIT_FIXED_DISC_SIZE) ? FIXED_DIST_KM[ipl] : undefined;
    const semi = (distAu: number) => {
      if (!radius) return 0;
      const d = fixedDist ?? distAu * KM_PER_AU;
      return Math.asin(Math.min(1, radius / d)) * RAD;
    };
    const f = (t: number) => {
      const p = place(t);
      const alt = equToHor(lst(t), lat, p.ra, p.dec)[1];
      return alt - (base + limb * semi(p.dist));
    };
    // With both RISE and SET, sweph's fast method (Sun up to 65 degrees of
    // latitude, other bodies up to 60, not for stars) returns the set; its
    // slow method returns whichever comes first.
    const slow = !!star || (rsmi & BIT_FORCE_SLOW_METHOD) !== 0 || Math.abs(lat) > (isSun ? 65 : 60);
    const both = setting && (rsmi & SE_CALC_RISE) !== 0 && slow;
    const t = findCrossing(f, ut, both ? 0 : setting ? -1 : +1, false);
    if (t === null) return { flag: -2, error: `rise or set not found for planet ${ipl}`, data: 0 };
    return { flag: 0, error: '', data: t };
  } catch (e) {
    if (e instanceof CalcError) return { flag: -1, error: e.message, data: 0 };
    throw e;
  }
}

/** Apparent position [lon/ra, lat/dec, dist] of a planet or star at TT. */
function position(star: StarRecord | null, ipl: number, tt: number, flags: number): number[] {
  if (star) return starCalcTT(star, tt, flags).data;
  const r = calcTT(tt, ipl, flags);
  return r.data;
}

/**
 * First time in (t0, t0 + WINDOW] where f crosses zero in the given
 * direction (+1 rising through zero, -1 falling, 0 either). For wrapped angles,
 * `wrapped` skips the jump at +-180.
 */
function findCrossing(f: (t: number) => number, t0: number, dir: 1 | 0 | -1, wrapped: boolean): number | null {
  const n = Math.ceil(WINDOW / STEP);
  const step = WINDOW / n;
  let ta = t0, fa = f(ta);
  for (let i = 1; i <= n; i++) {
    const tb = t0 + i * step;
    const fb = f(tb);
    const up = fa < 0 && fb >= 0, down = fa > 0 && fb <= 0;
    const crosses = dir > 0 ? up : dir < 0 ? down : up || down;
    if (crosses && !(wrapped && Math.abs(fb - fa) > 90)) {
      const t = refine(f, ta, fa, tb, fb);
      if (t > t0 && t <= t0 + WINDOW) return t;
    }
    ta = tb; fa = fb;
  }
  return null;
}

/** Root of f between a and b (signs differ), Illinois false-position method. */
function refine(f: (t: number) => number, a: number, fa: number, b: number, fb: number): number {
  let side = 0;
  let m = a;
  for (let i = 0; i < 50; i++) {
    const prev = m;
    m = (a * fb - b * fa) / (fb - fa);
    if (!(m >= a && m <= b)) m = (a + b) / 2;
    const fm = f(m);
    if (fm === 0 || Math.abs(m - prev) < 1e-9) return m;
    if ((fm < 0) === (fb < 0)) {
      b = m; fb = fm;
      if (side === -1) fa /= 2;
      side = -1;
    } else {
      a = m; fa = fm;
      if (side === 1) fb /= 2;
      side = 1;
    }
  }
  return m;
}

