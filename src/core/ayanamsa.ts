/**
 * Ayanamsas: the offset between the tropical and a sidereal zodiac.
 *
 * Three kinds:
 * - Precession-based: a fixed value at a reference epoch, carried to any date
 *   by IAU 2006 precession, measured in the ecliptic of the reference epoch.
 * - Star-based: a reference star (or the Galactic Center) is pinned to a
 *   fixed sidereal longitude. Uses the star's apparent position (proper
 *   motion, light deflection, annual aberration) on the mean ecliptic of date.
 * - Galactic-equator based: the node of the galactic equator on the ecliptic
 *   is pinned to a fixed sidereal longitude.
 *
 * Star data: SIMBAD (ICRS, J2000 epoch, proper motion in mas/yr with RA
 * motion already multiplied by cos(dec)).
 */

import { aberrate, deflect } from './apparent.ts';
import { meanObliquity, precessionMatrix } from './frames.ts';
import { DEG, J2000, RAD, Vec3, cross, degnorm, equToEcl, fromPolar, mtxv, mxv, sub, toPolar } from './math.ts';
import { getEngine } from '../engine/index.ts';
import { state } from '../state.ts';

const J1900 = 2415020.0;
const B1950 = 2433282.42345905;

interface Star { ra: number; dec: number; pmra: number; pmdec: number }

const hms = (h: number, m: number, s: number) => (h + m / 60 + s / 3600) * 15;
const dms = (sign: 1 | -1, d: number, m: number, s: number) => sign * (d + m / 60 + s / 3600);

const STARS = {
  spica: { ra: hms(13, 25, 11.57937), dec: dms(-1, 11, 9, 40.7501), pmra: -42.35, pmdec: -30.67 },
  revati: { ra: hms(1, 13, 43.88735), dec: dms(1, 7, 34, 31.2745), pmra: 145, pmdec: -55.69 },
  pushya: { ra: hms(8, 44, 41.09921), dec: dms(1, 18, 9, 15.5034), pmra: -17.67, pmdec: -229.26 },
  mula: { ra: hms(17, 33, 36.52012), dec: dms(-1, 37, 6, 13.7648), pmra: -8.53, pmdec: -30.8 },
  galcenter: { ra: hms(17, 45, 40.03599), dec: dms(-1, 29, 0, 28.1699), pmra: -2.755718425, pmdec: -5.547 },
} satisfies Record<string, Star>;

/** North galactic pole, ICRS. */
const GAL_POLE = { ra: 192.85948, dec: 27.12825 };

type Def =
  /** aya2000: value at J2000 TT; t0: the epoch whose ecliptic the precession is measured in. */
  | { kind: 'prec'; t0: number; aya2000: number }
  | { kind: 'star'; star: Star; lon: number }
  | { kind: 'star-ra'; star: Star; lon: number }
  | { kind: 'galequ'; lon: number };

const P = (aya2000: number, t0 = J2000): Def => ({ kind: 'prec', t0, aya2000 });

/**
 * [mode, name, definition]. Precession-based modes give the ayanamsa at J2000
 * TT and the defining epoch of each system (e.g. 1956 for Lahiri, 499 for
 * the Suryasiddhanta, 100 BC for the Babylonian systems).
 */
const MODES: Array<[number, string, Def]> = [
  [0, 'Fagan/Bradley', P(24.740299966181, 2433282.5)],
  [1, 'Lahiri', P(23.857092325455, 2435534.5)],
  [2, 'De Luce', P(27.815752807481, 1721047.5)],
  [3, 'Raman', P(22.410791012073, 2415020.5)],
  [4, 'Usha/Shashi', P(20.057540999554, 2415020.5)],
  [5, 'Krishnamurti', P(23.760240012073, 2415020.5)],
  [6, 'Djwhal Khul', P(28.359678599555, 2415020.5)],
  [7, 'Yukteshwar', P(22.478802999554, 2415020.5)],
  [8, 'J.N. Bhasin', P(22.762136999555, 2415020.5)],
  [9, 'Babylonian/Kugler 1', P(23.53363990047, 1684532.5)],
  [10, 'Babylonian/Kugler 2', P(24.93363990047, 1684532.5)],
  [11, 'Babylonian/Kugler 3', P(25.78363990047, 1684532.5)],
  [12, 'Babylonian/Huber', P(24.73363990047, 1684532.5)],
  [13, 'Babylonian/Eta Piscium', P(24.522527972896, 1673935.5)],
  [14, 'Babylonian/Aldebaran = 15 Tau', P(24.75892392047, 1684532.5)],
  [15, 'Hipparchos', P(20.247788131861, 1674485.5)],
  [16, 'Sassanian', P(19.992959400184, 1927127.5)],
  [17, 'Galact. Center = 0 Sag', { kind: 'star', star: STARS.galcenter, lon: 240 }],
  [18, 'J2000', P(0, J2000)],
  [19, 'J1900', P(1.396580999554, J1900)],
  [20, 'B1950', P(0.698370129142, B1950)],
  [21, 'Suryasiddhanta', P(20.895058854555, 1903342.5)],
  [22, 'Suryasiddhanta, mean Sun', P(20.680424904555, 1903342.5)],
  [23, 'Aryabhata', P(20.895059741112, 1903342.5)],
  [24, 'Aryabhata, mean Sun', P(20.657427361112, 1903342.5)],
  [25, 'SS Revati', P(20.103388394555, 1903342.5)],
  [26, 'SS Citra', P(23.005763294555, 1903342.5)],
  [27, 'True Citra', { kind: 'star', star: STARS.spica, lon: 180 }],
  [28, 'True Revati', { kind: 'star', star: STARS.revati, lon: 359 + 50 / 60 }],
  [29, 'True Pushya (PVRN Rao)', { kind: 'star', star: STARS.pushya, lon: 106 }],
  [30, 'Galactic Center (Gil Brand)', { kind: 'star', star: STARS.galcenter, lon: 244.376947 }],
  [31, 'Galactic Equator (IAU1958)', { kind: 'galequ', lon: 240.000052 }],
  [32, 'Galactic Equator', { kind: 'galequ', lon: 239.947132 }],
  [33, 'Galactic Equator mid-Mula', { kind: 'galequ', lon: 246.613799 }],
  [34, 'Skydram (Mardyks)', P(30.017793876738, 2451074.5)],
  [35, 'True Mula (Chandra Hari)', { kind: 'star', star: STARS.mula, lon: 240 }],
  [36, 'Dhruva/Gal.Center/Mula (Wilhelm)', { kind: 'star-ra', star: STARS.galcenter, lon: 246 + 40 / 60 }],
  [37, 'Aryabhata 522', P(20.575846984989, 1911767.5)],
  [38, 'Babylonian/Britton', P(24.615752807481, 1721047.5)],
  [39, '"Vedic"/Sheoran', { kind: 'star', star: STARS.pushya, lon: 103.492639 }],
  [40, 'Cochrane (Gal.Center = 0 Cap)', { kind: 'star', star: STARS.galcenter, lon: 270 }],
  [41, 'Galactic Equator (Fiorenza)', P(25.000019094099, 2451544.5)],
  [42, 'Vettius Valens', P(22.79560932751, 1775815.5)],
  [43, 'Lahiri 1940', P(23.842323232073, 2415020.5)],
  [44, 'Lahiri VP285', P(23.86348120239, 1825150.5)],
  [45, 'Krishnamurti-Senthilathiban', P(23.780364956663, 1827430.5)],
  [46, 'Lahiri ICRC', P(23.856788988032, 2435534.5)],
];

const BY_MODE = new Map(MODES.map(([m, name, def]) => [m, { name, def }]));
export const SE_SIDM_USER = 255;
export const SE_NSIDM_PREDEF = 47;

export function isValidMode(mode: number): boolean {
  return BY_MODE.has(mode) || mode === SE_SIDM_USER;
}

/** Name of a predefined mode; null for anything else (sweph throws then). */
export function ayanamsaName(mode: number): string | null {
  return BY_MODE.get(mode)?.name ?? null;
}

/**
 * Longitude, on the mean ecliptic of t0, of the mean equinox of date tt.
 * Negative for tt after t0: the equinox moves backwards along the ecliptic.
 */
export function equinoxLongitudeInEclipticOf(tt: number, t0: number): number {
  const icrs = mtxv(precessionMatrix(tt), [1, 0, 0]);
  const v = equToEcl(mxv(precessionMatrix(t0), icrs), meanObliquity(t0));
  let l = Math.atan2(v[1], v[0]) * RAD;
  if (l > 180) l -= 360;
  return l;
}

/** Apparent direction of a star, mean equator of date (no nutation). */
function starEquatorOfDate(star: Star, tt: number): Vec3 {
  const years = (tt - J2000) / 365.25;
  const dec = star.dec + (star.pmdec / 3.6e6) * years;
  const ra = star.ra + (star.pmra / 3.6e6) * years / Math.cos(star.dec * DEG);
  let p = fromPolar(ra * DEG, dec * DEG, 1);
  const engine = getEngine();
  const earth = engine.barycentric('Earth', tt);
  const sun = engine.barycentric('Sun', tt);
  p = deflect(p, p, sub(earth.pos, sun.pos));
  p = aberrate(p, earth.vel);
  return mxv(precessionMatrix(tt), p);
}

function computeDef(def: Def, tt: number): number {
  switch (def.kind) {
    case 'prec': {
      const ayaT0 = def.aya2000 + equinoxLongitudeInEclipticOf(J2000, def.t0);
      return ayaT0 - equinoxLongitudeInEclipticOf(tt, def.t0);
    }
    case 'star': {
      const e = equToEcl(starEquatorOfDate(def.star, tt), meanObliquity(tt));
      return toPolar(e)[0] * RAD - def.lon;
    }
    case 'star-ra': {
      // The ecliptic point on the star's meridian (same right ascension).
      const q = starEquatorOfDate(def.star, tt);
      const ra = Math.atan2(q[1], q[0]);
      const lon = Math.atan2(Math.sin(ra), Math.cos(ra) * Math.cos(meanObliquity(tt))) * RAD;
      return lon - def.lon;
    }
    case 'galequ': {
      const pole = equToEcl(mxv(precessionMatrix(tt), fromPolar(GAL_POLE.ra * DEG, GAL_POLE.dec * DEG, 1)), meanObliquity(tt));
      const node = cross([0, 0, 1], pole);
      return toPolar(node)[0] * RAD - def.lon;
    }
  }
}

/**
 * Mean ayanamsa (no nutation) in degrees for the current sidereal mode, at a
 * TT Julian day. `utForUser` supplies UT when SE_SIDBIT_USER_UT is set.
 */
export function ayanamsaMean(tt: number): number {
  const { mode, t0, ayanT0 } = state.sid;
  if (mode === SE_SIDM_USER) {
    return degnorm(ayanT0 - equinoxLongitudeInEclipticOf(tt, t0));
  }
  const entry = BY_MODE.get(mode);
  if (!entry) throw new TypeError('Invalid ayanamsa');
  return degnorm(computeDef(entry.def, tt));
}

/**
 * Reference epoch and ayanamsa at that epoch, for SE_SIDBIT_ECL_T0. Star and
 * galactic modes have no fixed epoch; they use the date itself.
 */
export function siderealEpoch(tt: number): { t0: number; ayaT0: number } | null {
  const { mode, t0, ayanT0 } = state.sid;
  if (mode === SE_SIDM_USER) return { t0, ayaT0: ayanT0 };
  const entry = BY_MODE.get(mode);
  if (!entry) return null;
  if (entry.def.kind === 'prec') {
    const def = entry.def;
    return { t0: def.t0, ayaT0: def.aya2000 + equinoxLongitudeInEclipticOf(J2000, def.t0) };
  }
  return { t0: tt, ayaT0: ayanamsaMean(tt) };
}
