/**
 * Global circumstances of a solar eclipse or a lunar occultation: when and
 * of what type it is anywhere on Earth.
 */

import { DEG, cross, dot, norm, scale, type Vec3 } from './math.ts';
import {
  EARTH_A, R_MOON, axisHit, bodies, penumbraR, shadow, ttToUt, umbraR, type Shadow, type Target,
} from './eclipse-geom.ts';
import { crossing, geoSep, minimize } from './eclipse-search.ts';

export const ECL = {
  CENTRAL: 1, NONCENTRAL: 2, TOTAL: 4, ANNULAR: 8, PARTIAL: 16, ANNULAR_TOTAL: 32, PENUMBRAL: 64,
  VISIBLE: 128, MAX_VISIBLE: 256, C1: 512, C2: 1024, C3: 2048, C4: 4096,
  PENUMBBEG: 8192, PENUMBEND: 16384,
} as const;

/** Half-angle cosines of the penumbral and umbral cones. */
function coneCos(sh: Shadow): { cp: number; cu: number } {
  const sp = (sh.rT + R_MOON) / sh.D, su = (sh.rT - R_MOON) / sh.D;
  return { cp: Math.sqrt(1 - sp * sp), cu: Math.sqrt(1 - su * su) };
}

/** Signed distance of the Earth from the penumbral cone; negative while the penumbra touches it. */
export function penumbraGap(tt: number, tgt: Target): number {
  const sh = shadow(tt, tgt);
  return sh.rho - penumbraR(sh, sh.x) - EARTH_A / coneCos(sh).cp;
}

/** Same for the umbral (or antumbral) cone. */
export function umbraGap(tt: number, tgt: Target): number {
  const sh = shadow(tt, tgt);
  return sh.rho - Math.abs(umbraR(sh, sh.x)) - EARTH_A / coneCos(sh).cu;
}

export const centerGap = (tt: number, tgt: Target) => shadow(tt, tgt).rho - EARTH_A;

/** Signed core size at the central point (positive: umbra / total). */
export function coreSign(tt: number, tgt: Target): number {
  const sh = shadow(tt, tgt);
  const hit = axisHit(sh);
  return umbraR(sh, hit ? hit.s : sh.x);
}

/**
 * East-west Besselian coordinate of the axis. It is zero when the axis lies
 * in the meridian plane of the target, i.e. at local apparent noon on the
 * central line.
 */
function besselX(tt: number, tgt: Target): number {
  const sh = shadow(tt, tgt);
  const k: Vec3 = [0, 0, 1];
  const ex = cross(k, sh.u);
  return dot(sh.P, scale(ex, 1 / norm(ex)));
}

export interface GlobalEclipse {
  type: number;
  /** TT of greatest eclipse. */
  ttMax: number;
  /** The ten sweph time slots, in UT. */
  times: number[];
}

/**
 * Time (TT) of greatest eclipse near tt. sweph's times match the minimum of
 * the geocentric separation less both angular radii (to about a second),
 * not the closest approach of the shadow axis.
 */
export function greatestEclipse(tt: number, tgt: Target, span = 0.3): number {
  const f = (t: number) => {
    const { M, T } = bodies(t, tgt);
    const rm = Math.asin(R_MOON / norm(M));
    const rt = tgt.radius > 0 ? Math.asin(Math.min(1, tgt.radius / norm(T))) : 0;
    return geoSep(t, tgt) * DEG - rm - rt;
  };
  return minimize(f, tt - span, tt + span, 1e-9);
}

/** Global eclipse/occultation around the conjunction at tc (TT), or null if none. */
export function globalEclipse(tc: number, tgt: Target, full = true): GlobalEclipse | null {
  // Quick rejection: penumbra plus Earth never reach this far (about 1.6 deg).
  if (geoSep(tc, tgt) > 1.9) return null;
  const ttMax = greatestEclipse(tc, tgt);
  if (penumbraGap(ttMax, tgt) >= 0) return null;
  if (!full) return { type: 0, ttMax, times: [ttToUt(ttMax)] };
  const sh = shadow(ttMax, tgt);
  const central = sh.rho < EARTH_A;
  const ut = (t: number) => (Number.isFinite(t) ? ttToUt(t) : 0);
  const out = (f: (t: number) => number, dir: number) => crossing(f, ttMax, dir, 0.02, 0.6);

  const times = new Array(10).fill(0);
  times[0] = ttToUt(ttMax);
  times[2] = ut(out((t) => penumbraGap(t, tgt), -1));
  times[3] = ut(out((t) => penumbraGap(t, tgt), 1));

  let type: number;
  const sgn = coreSign(ttMax, tgt);
  if (central) {
    const c0 = out((t) => centerGap(t, tgt), -1), c1 = out((t) => centerGap(t, tgt), 1);
    times[6] = ut(c0); times[7] = ut(c1);
    const s0 = coreSign(c0, tgt), s1 = coreSign(c1, tgt);
    if ((s0 > 0) !== (sgn > 0) || (s1 > 0) !== (sgn > 0)) type = ECL.ANNULAR_TOTAL;
    else type = sgn > 0 ? ECL.TOTAL : ECL.ANNULAR;
    type |= ECL.CENTRAL;
  } else if (umbraGap(ttMax, tgt) < 0) {
    type = (sgn > 0 ? ECL.TOTAL : ECL.ANNULAR) | ECL.NONCENTRAL;
  } else {
    type = ECL.PARTIAL | ECL.NONCENTRAL;
  }
  if (!(type & ECL.PARTIAL)) {
    times[4] = ut(out((t) => umbraGap(t, tgt), -1));
    times[5] = ut(out((t) => umbraGap(t, tgt), 1));
  }
  // Local apparent noon on the central line (or nearest limb point).
  const b0 = besselX(ttMax, tgt);
  const h = (t: number) => (b0 < 0 ? besselX(t, tgt) : -besselX(t, tgt));
  let tn = crossing(h, ttMax, 1, 0.02, 0.6);
  if (!Number.isFinite(tn)) tn = crossing(h, ttMax, -1, 0.02, 0.6);
  // sweph leaves local noon at 0 when it falls outside the eclipse.
  times[1] = times[2] && times[3] && ut(tn) >= times[2] && ut(tn) <= times[3] ? ut(tn) : 0;
  return { type, ttMax, times };
}
