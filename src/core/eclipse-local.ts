/**
 * Local circumstances of a solar eclipse or an occultation: what an observer
 * at one place sees.
 */

import { norm } from './math.ts';
import {
  R_MOON, SUN_TARGET, azAlt, coreShadow, coveredFraction, localView, shadow, ttToUt, type Target,
} from './eclipse-geom.ts';
import { ECL, penumbraGap, umbraGap } from './eclipse-global.ts';
import { axisHit, umbraR } from './eclipse-geom.ts';
import { crossing, minimize, root } from './eclipse-search.ts';
import { pressureAtHeight, refracExtended, refracSimple } from './horizon.ts';
import { rise_trans } from '../api/horizon.ts';
import { utToTt } from './time.ts';

/** Apparent altitude the way sweph's eclipse functions refract: 10 C, pressure from height. */
export function apparentAlt(trueAlt: number, h: number): number {
  return refracExtended(trueAlt, h, pressureAtHeight(h), 10, 0.0065, 0).data;
}

/** Instantaneous global type at tt: central bit plus total/annular/partial. */
export function instantType(tt: number, tgt: Target): number {
  if (penumbraGap(tt, tgt) >= 0) return 0;
  const sh = shadow(tt, tgt);
  const hit = axisHit(sh);
  if (hit) return (umbraR(sh, hit.s) > 0 ? ECL.TOTAL : ECL.ANNULAR) | ECL.CENTRAL;
  if (umbraGap(tt, tgt) < 0) return (umbraR(sh, sh.x) > 0 ? ECL.TOTAL : ECL.ANNULAR) | ECL.NONCENTRAL;
  return ECL.PARTIAL | ECL.NONCENTRAL;
}

export interface LocalAttr {
  /** Local type: TOTAL, ANNULAR, PARTIAL or 0. */
  type: number;
  visible: boolean;
  /** The 8 basic sweph attributes plus the NASA magnitude. */
  attr: number[];
}

/** sweph's EclipseAttributes at one instant for one observer. */
export function localAttributes(tt: number, geo: readonly number[], tgt: Target): LocalAttr {
  const v = localView(tt, geo, tgt);
  const [az, alt] = azAlt(tt, geo, v.t);
  const app = apparentAlt(alt, geo[2] ?? 0);
  const attr = [0, 0, 0, 0, az, alt, app, v.sep, 0];
  const visible = app > 0;
  if (v.sep >= v.rm + v.rt) return { type: 0, visible, attr };
  let type: number;
  if (v.sep <= Math.abs(v.rm - v.rt)) type = v.rm > v.rt ? ECL.TOTAL : ECL.ANNULAR;
  else type = ECL.PARTIAL;
  const ratio = v.rt > 0 ? v.rm / v.rt : 0;
  attr[0] = v.rt > 0 ? (v.rt + v.rm - v.sep) / (2 * v.rt) : 1;
  attr[1] = ratio;
  // When the Moon covers the whole disc sweph reports the area ratio, not 1.
  if (v.rt === 0) attr[2] = 1;
  else attr[2] = type === ECL.TOTAL ? ratio * ratio : coveredFraction(v.rt, v.rm, v.sep);
  attr[3] = coreShadow(shadow(tt, tgt));
  attr[8] = type === ECL.PARTIAL ? attr[0] : ratio;
  return { type, visible, attr };
}

// --- contacts --------------------------------------------------------------------

export interface LocalEclipse {
  type: number;
  /** TT of local maximum and contacts 1..4 (NaN when absent). */
  tMax: number; c1: number; c2: number; c3: number; c4: number;
}

const sepMinusRadii = (tt: number, geo: readonly number[], tgt: Target) => {
  const v = localView(tt, geo, tgt);
  return v.sep - v.rm - v.rt;
};

/** Local eclipse around the global maximum ttGlobal, or null if none here. */
export function localEclipse(ttGlobal: number, geo: readonly number[], tgt: Target): LocalEclipse | null {
  const f = (t: number) => {
    const v = localView(t, geo, tgt);
    return v.sep - v.rm;
  };
  const tMax = minimize(f, ttGlobal - 0.25, ttGlobal + 0.25, 1e-9);
  const v = localView(tMax, geo, tgt);
  if (v.sep >= v.rm + v.rt) return null;
  const outer = (t: number) => sepMinusRadii(t, geo, tgt);
  const c1 = crossing(outer, tMax, -1, 0.01, 0.3);
  const c4 = crossing(outer, tMax, 1, 0.01, 0.3);
  let c2 = NaN, c3 = NaN;
  let type: number = ECL.PARTIAL;
  if (v.sep < Math.abs(v.rm - v.rt)) {
    type = v.rm > v.rt ? ECL.TOTAL : ECL.ANNULAR;
    const inner = (t: number) => {
      const w = localView(t, geo, tgt);
      return w.sep - Math.abs(w.rm - w.rt);
    };
    c2 = crossing(inner, tMax, -1, 0.002, 0.3);
    c3 = crossing(inner, tMax, 1, 0.002, 0.3);
  }
  return { type, tMax, c1, c2, c3, c4 };
}

// --- rising and setting --------------------------------------------------------

/**
 * Apparent altitude of the lower limb of the target: our own stand-in for
 * sweph's rise_trans with SE_BIT_DISC_BOTTOM, atpress 0, attemp 0.
 */
function lowerLimbAlt(tt: number, geo: readonly number[], tgt: Target): number {
  const v = localView(tt, geo, tgt);
  const [, alt] = azAlt(tt, geo, v.t);
  return refracSimple(alt - v.rt, pressureAtHeight(geo[2] ?? 0), 0, 0);
}

const SE_CALC_RISE = 1, SE_CALC_SET = 2, SE_BIT_DISC_BOTTOM = 8192;

/**
 * Rising or setting (TT) of a body between t0 and t1 (TT), or NaN. sweph uses
 * rise_trans with SE_BIT_DISC_BOTTOM and atpress = attemp = 0; we call the
 * horizon module's rise_trans when it is available and otherwise solve for
 * the lower-limb altitude ourselves (`limbAlt`).
 */
export function riseSetBetween(
  t0: number, t1: number, geo: readonly number[], ipl: number, star: string | null,
  rising: boolean, limbAlt: (tt: number) => number,
): number {
  if (!(t1 > t0)) return NaN;
  try {
    const flag = (rising ? SE_CALC_RISE : SE_CALC_SET) | SE_BIT_DISC_BOTTOM;
    const r = rise_trans(ttToUt(t0), ipl, star, 2, flag, geo as [number, number, number], 0, 0);
    if (r.flag >= 0) {
      const t = utToTt(r.data);
      return t > t0 && t < t1 ? t : NaN;
    }
  } catch {
    // Fall through to our own solver.
  }
  const step = 0.01;
  let a = t0, ga = limbAlt(a);
  for (let b = Math.min(t0 + step, t1); ; b = Math.min(b + step, t1)) {
    const gb = limbAlt(b);
    if (rising ? ga < 0 && gb >= 0 : ga >= 0 && gb < 0) return root(limbAlt, a, b, 1e-9);
    if (b >= t1) break;
    a = b; ga = gb;
  }
  return NaN;
}

/** Sunrise or sunset between t0 and t1 (TT), or NaN. */
export function sunRiseSetBetween(t0: number, t1: number, geo: readonly number[], rising: boolean): number {
  return riseSetBetween(t0, t1, geo, 0, null, rising, (t) => lowerLimbAlt(t, geo, SUN_TARGET));
}

/** Rising or setting of an occulted planet or star between t0 and t1 (TT), or NaN. */
export function targetRiseSetBetween(t0: number, t1: number, geo: readonly number[], tgt: Target, rising: boolean): number {
  return riseSetBetween(t0, t1, geo, tgt.star ? 0 : tgt.ipl, tgt.star, rising, (t) => lowerLimbAlt(t, geo, tgt));
}

/** Whether the Sun's centre is above the horizon (apparent altitude > 0) at tt. */
export function sunUp(tt: number, geo: readonly number[]): boolean {
  if (!Number.isFinite(tt)) return false;
  return localAttributes(tt, geo, SUN_TARGET).visible;
}

export { ttToUt, R_MOON, norm };
