/**
 * Planetary phenomena: phase angle, phase, elongation, apparent diameter,
 * apparent magnitude and (for the Moon) horizontal parallax.
 *
 * Sources:
 * - Magnitudes of the planets: Mallama & Hilton (2018), "Computing apparent
 *   planetary magnitudes for The Astronomical Almanac", Astronomy and
 *   Computing 25, 10-24.
 * - Moon magnitude: Allen's Astrophysical Quantities, V = 0.23 + 5 log(r d)
 *   + 0.026 a + 4e-9 a^4.
 * - Radii and pole directions: IAU WGCCRE reports (Archinal et al. 2011/2018).
 */

import { BODY, CalcError, F, calcTT } from './calc.ts';
import { DEG, J2000, KM_PER_AU, RAD, Vec3, dot, norm, scale, sub, C_AUDAY } from './math.ts';
import { state } from '../state.ts';

/** Mean radii in km (IAU). Index = body number. */
export const BODY_RADIUS_KM: Record<number, number> = {
  0: 696000, 1: 1737.5, 2: 2439.4, 3: 6051.8, 4: 3389.5, 5: 69911, 6: 58232,
  7: 25362, 8: 24622, 9: 1188.3,
};

/** Earth equatorial radius used for the Moon's horizontal parallax, km. */
const EARTH_RADIUS_KM = 6378.1366;

/** Flag bits pheno reports back; everything else is dropped. */
const KEEP = F.JPLEPH | F.SWIEPH | F.MOSEPH | F.TRUEPOS | F.J2000 | F.NONUT | F.NOGDEFL | F.NOABERR | F.TOPOCTR;
/** Flag bits pheno passes on to the position computation. */
const PASS = F.TRUEPOS | F.J2000 | F.NONUT | F.NOGDEFL | F.NOABERR | F.TOPOCTR;

export type PhenoSix = [number, number, number, number, number, number];
export interface PhenoResult { flag: number; error: string; data: PhenoSix }

const angle = (a: Vec3, b: Vec3) => {
  const c = dot(a, b) / (norm(a) * norm(b));
  return Math.acos(Math.max(-1, Math.min(1, c)));
};

/** Pheno flag as the Swiss Ephemeris reports it: only a few bits survive. */
export function phenoFlag(iflag: number): number {
  let f = iflag & KEEP;
  // No JPL file is ever loaded, so JPL silently becomes the Swiss Ephemeris.
  if (f & F.JPLEPH) f = (f & ~F.JPLEPH) | F.SWIEPH;
  return f;
}

/** Equatorial J2000 unit vector of a pole given by RA/Dec in degrees. */
function poleVector(ra: number, dec: number): Vec3 {
  const a = ra * DEG, d = dec * DEG;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/**
 * Latitude (radians, planetocentric) of the point under a direction, for a
 * planet with the given pole. `dir` points from the planet to the observer.
 */
function subLatitude(pole: Vec3, dir: Vec3): number {
  return Math.asin(Math.max(-1, Math.min(1, dot(pole, dir) / norm(dir))));
}

interface Geometry {
  /** Planet minus Earth and planet minus Sun, equatorial J2000, AU. */
  g: Vec3; h: Vec3;
  tt: number;
}

/** Mallama & Hilton (2018) planetary magnitudes. a = phase angle, degrees. */
function planetMagnitude(ipl: number, r: number, d: number, a: number, geo: Geometry): number {
  const m = 5 * Math.log10(r * d);
  switch (ipl) {
    case BODY.MERCURY:
      return m - 0.613 + a * (6.3280e-02 + a * (-1.6336e-03 + a * (3.3644e-05 + a * (-3.4265e-07 + a * (1.6893e-09 + a * -3.0334e-12)))));
    case BODY.VENUS:
      if (a < 163.7) return m - 4.384 + a * (-1.044e-03 + a * (3.687e-04 + a * (-2.814e-06 + a * 8.938e-09)));
      return m + 236.05828 + a * (-2.81914 + a * 8.39034e-03);
    case BODY.MARS:
      if (a <= 50) return m - 1.601 + a * (2.267e-02 + a * -1.302e-04);
      return m - 0.367 + a * (-0.02573 + a * 3.445e-04);
    case BODY.JUPITER: {
      if (a <= 12) return m - 9.395 + a * (-3.7e-04 + a * 6.16e-04);
      const x = a / 180;
      return m - 9.428 - 2.5 * Math.log10(1 + x * (-1.507 + x * (-0.363 + x * (-0.062 + x * (2.809 + x * -1.876)))));
    }
    case BODY.SATURN: {
      // Globe plus rings. The ring tilt is the mean of the signed sub-Earth
      // and sub-Sun latitudes on the ring plane: when Earth and Sun sit on
      // opposite sides, we see the dark face and the tilt nearly cancels.
      const t = (geo.tt - J2000) / 36525;
      const pole = poleVector(40.589 - 0.036 * t, 83.537 - 0.004 * t);
      const be = subLatitude(pole, scale(geo.g, -1));
      const bs = subLatitude(pole, scale(geo.h, -1));
      const sb = Math.abs(Math.sin((be + bs) / 2));
      if (a <= 6.5 && Math.asin(sb) <= 27 * DEG) {
        return m - 8.914 - 1.825 * sb + 0.026 * a - 0.378 * sb * Math.exp(-2.25 * a);
      }
      // Globe only, for geometries outside the ring formula's range.
      return m - 8.94 + a * (2.446e-4 + a * (2.672e-4 + a * (-1.505e-6 + a * 4.767e-9)));
    }
    case BODY.URANUS:
      // Mallama & Hilton scale the brightness with the sub-Earth and sub-Sun
      // latitudes. sweph uses a fixed latitude term of -0.05 mag instead
      // (as if the mean latitude were always ~59.5 degrees); we copy that.
      return m - 7.110 - 0.05 + a * (6.587e-3 + a * 1.045e-4);
    case BODY.NEPTUNE: {
      // Neptune brightened between 1980 and 2000; no phase term from Earth.
      const year = 2000 + (geo.tt - J2000) / 365.25;
      let v0 = -7.0;
      if (year < 1980) v0 = -6.89;
      else if (year < 2000) v0 = -6.89 - 0.0055 * (year - 1980);
      return m + v0;
    }
    case BODY.PLUTO:
      return m - 1.0;
    default:
      return 0;
  }
}

/**
 * Moon magnitude. Allen's phase law up to a phase angle of about 147 degrees;
 * beyond that the thin crescent fades as (180 - a)^3, which is the law sweph
 * follows (fitted by probing; it joins Allen's curve continuously). The small
 * constant offset (0.00116 mag) was also measured against sweph.
 */
function moonMagnitude(r: number, d: number, a: number): number {
  const m = 0.231158 + 5 * Math.log10(r * d);
  if (a > 147.1386) return m + 17.0756 - 7.5 * Math.log10(180 - a);
  return m + 0.026 * a + 4e-9 * a ** 4;
}

/** swe_pheno on TT. */
export function phenoTT(tt: number, ipl: number, iflag: number): PhenoResult {
  const flag = phenoFlag(iflag);
  const zero: PhenoSix = [0, 0, 0, 0, 0, 0];
  if ((iflag & F.TOPOCTR) && !state.topo) {
    return { flag: -1, error: 'geographic position has not been set', data: zero };
  }
  const base = (iflag & PASS) | F.XYZ | F.EQUATORIAL | F.J2000;
  try {
    if (ipl === BODY.SUN) {
      const d = norm(calcTT(tt, BODY.SUN, base).data.slice(0, 3) as Vec3);
      const diam = 2 * Math.asin(BODY_RADIUS_KM[0]! / (d * KM_PER_AU)) * RAD;
      return { flag, error: '', data: [0, 0, 0, diam, -26.86 + 5 * Math.log10(d), 0] };
    }
    if (ipl === BODY.EARTH) return { flag, error: '', data: [0, 0, 0, 180, 0, 0] };

    const sun = calcTT(tt, BODY.SUN, base).data.slice(0, 3) as Vec3;
    const g = calcTT(tt, ipl, base).data.slice(0, 3) as Vec3;
    const elong = angle(g, sun) * RAD;
    // Nodes and apsides have only an elongation.
    if (ipl >= BODY.MEAN_NODE && ipl <= BODY.OSCU_APOG) return { flag, error: '', data: [0, 0, elong, 0, 0, 0] };

    const d = norm(g);
    // Heliocentric position at the moment the light left the body.
    const lt = (iflag & F.TRUEPOS) ? 0 : d / C_AUDAY;
    const h = calcTT(tt - lt, ipl, (base & ~F.TOPOCTR) | F.HELCTR).data.slice(0, 3) as Vec3;
    const r = norm(h);
    const a = angle(scale(g, -1), scale(h, -1)) * RAD;
    const phase = (1 + Math.cos(a * DEG)) / 2;
    const radius = BODY_RADIUS_KM[ipl];
    const diam = radius ? 2 * Math.asin(Math.min(1, radius / (d * KM_PER_AU))) * RAD : 0;

    let mag: number;
    let parallax = 0;
    if (ipl === BODY.MOON) {
      mag = moonMagnitude(r, d, a);
      if (iflag & F.TOPOCTR) {
        // Angle between the geocentric and topocentric directions.
        const gc = calcTT(tt, BODY.MOON, base & ~F.TOPOCTR).data.slice(0, 3) as Vec3;
        parallax = angle(gc, g) * RAD;
      } else {
        const dt = norm(calcTT(tt, BODY.MOON, base | F.TRUEPOS).data.slice(0, 3) as Vec3);
        parallax = Math.asin(EARTH_RADIUS_KM / (dt * KM_PER_AU)) * RAD;
      }
    } else {
      mag = planetMagnitude(ipl, r, d, a, { g, h, tt });
    }
    return { flag, error: '', data: [a, phase, elong, diam, mag, parallax] };
  } catch (e) {
    if (e instanceof CalcError) return { flag: -1, error: e.message, data: zero };
    throw e;
  }
}
