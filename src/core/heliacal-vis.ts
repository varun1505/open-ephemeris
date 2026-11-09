/**
 * Visibility of a point source in the sky: extinction, sky brightness and
 * the eye's threshold. This is B. E. Schaefer's model as published in
 * "Astronomy and the limits of vision", Vistas in Astronomy 36 (1993) 311,
 * equations 2-6, 10, 12, 14, 15, 31-34.
 *
 * Some constants are not stated in the paper or differ in sweph's variant of
 * the model. Those were fitted against sweph's outputs, and are marked
 * "(fitted)". Comments explain each step.
 */

const DEG = Math.PI / 180;

/** Atmosphere: pressure (hPa), temperature (C), relative humidity (%), ktot or range. */
export interface Atmosphere { press: number; temp: number; rh: number; vr: number }
/** Observer: age (years), Snellen ratio, binocular, magnification, aperture (mm), transmission. */
export interface Observer { age: number; snellen: number; binocular: boolean; mag: number; aperture: number; trans: number }

/** Wavelengths (microns) of photopic and scotopic vision. */
const LAMBDA_DAY = 0.55;
const LAMBDA_NIGHT = 0.51;

/** Components of the extinction coefficient (magnitudes per air mass). */
export interface Extinction { r: number; a: number; o: number; w: number; total: number }

/**
 * Season angle: Schaefer uses the Sun's right ascension. sweph uses a
 * calendar proxy (month and day, 30-day months, shifted ~0.7 month) which
 * makes the result change once per day. Coefficients (fitted).
 */
export function seasonAngle(month: number, day: number): number {
  return 2 * Math.PI * (month + (day - 1.0343) / 30 - 3 - 0.69855) / 12;
}

/**
 * Extinction at the observer, Schaefer eqs. 4-6 plus a water-vapour term.
 * Rayleigh and aerosol scale heights and the night ozone factor are fitted.
 */
export function extinction(
  heightM: number, latDeg: number, month: number, day: number, atm: Atmosphere, scotopic: boolean,
): Extinction {
  const x = (scotopic ? LAMBDA_NIGHT : LAMBDA_DAY) / 0.55;
  const ra = seasonAngle(month, day);
  const lat = latDeg * DEG;
  const rh = Math.min(Math.max(atm.rh, 0.0001), 99.9999);
  const r = 0.1066 * Math.exp(-heightM / 8523.65) * x ** -4;
  const humid = (1 - 0.32 / Math.log(rh / 100)) ** 1.33;
  const a = 0.1 * Math.exp(-heightM / 3745) * x ** -1.3 * humid * (1 + 0.33 * Math.sign(lat) * Math.sin(ra));
  const o = 0.031 * (scotopic ? 0.30146 : 1) * (3 + 0.4 * (lat * Math.cos(ra) - Math.cos(3 * lat))) / 3;
  const w = 0.031 * 0.94 * (rh / 100) * Math.exp(atm.temp / 15) * Math.exp(-heightM / 3000);
  return { r, a, o, w, total: r + a + o + w };
}

/** Air mass, Rozenberg's formula (Schaefer eq. 2b). z = zenith distance in degrees. */
export function airmass(zDeg: number): number {
  const c = Math.cos(Math.min(zDeg, 90) * DEG);
  return 1 / (c + PARAMS.amA * Math.exp(-PARAMS.amB * c));
}

/** Scattering phase function, Schaefer eq. 14 (rho in degrees). */
function phase(rho: number): number {
  const p = Math.max(rho, 0.25);
  return 10 ** 5.36 * (1.06 + Math.cos(p * DEG) ** 2) + 10 ** (6.15 - p / 40) + 6.2e7 * p ** -2;
}

export interface SkyInput {
  /** Object altitude, degrees. */
  altO: number;
  altS: number; altM: number;
  /** Angular distances object-Sun and object-Moon, degrees. */
  rhoS: number; rhoM: number;
  /** Moon phase angle, degrees. */
  moonPhase: number;
  k: number;
  year: number;
  dark: boolean; noMoon: boolean;
}

/**
 * Tuning constants (fitted against sweph's vis_limit_mag over ~1000 sky
 * conditions; RMS 0.29 mag overall, 0.1-0.2 mag in twilight):
 * b0       dark-sky zenith brightness (nL)
 * dayExt   scale of the Sun's extinction in the daylight term
 * feS/feP  extinction factor exponent, scotopic/photopic (Schaefer: 0.48/0.4)
 * cS/cP    constant offsets of the limit, scotopic/photopic (mag)
 * nightExt scale of extinction applied to night-sky light
 * twA..twD twilight brightness 10^(twA + twB*hSun) * max(1, 10^(twC - rho/twD))
 *          (Schaefer: 8.45, 0.4, 1.1, 90)
 * amA/amB  Rozenberg air mass constants (Schaefer: 0.025, 11)
 */
export const PARAMS = {
  b0: 94.285,
  dayExt: 0.19301,
  feS: 0.46291,
  feP: 0.40766,
  cS: 0.02723,
  cP: 0.07051,
  nightExt: 0.90289,
  twA: 8.41608,
  twB: 0.40774,
  twC: 1.40082,
  twD: 51.4503,
  amA: 0.028933,
  amB: 11,
};

/** Sky brightness behind the object in nanolamberts, Schaefer eq. 15. */
export function skyBrightness(s: SkyInput): number {
  const z = 90 - s.altO;
  const xo = airmass(z);
  const tr = 1 - 10 ** (-0.4 * s.k * xo);
  const night = PARAMS.b0 * (0.4 + 0.6 / Math.sqrt(1 - 0.96 * Math.sin(z * DEG) ** 2)) * 10 ** (-0.4 * s.k * xo * PARAMS.nightExt);
  let moon = 0;
  if (!s.noMoon && s.altM > 0) {
    const mm = -12.73 + 0.026 * Math.abs(s.moonPhase) + 4e-9 * s.moonPhase ** 4;
    moon = phase(s.rhoM) * 10 ** (-0.4 * (mm + 16.57 + s.k * airmass(90 - s.altM))) * tr;
  }
  let sun = 0;
  if (!s.dark) {
    // The printed eq. 15c has dex[(rho/90) - 1.1]; the sky is brighter near
    // the Sun, so the sign must be dex[1.1 - rho/90] (this also matches sweph).
    const twi = Math.max(1, 10 ** (PARAMS.twC - s.rhoS / PARAMS.twD)) * 10 ** (PARAMS.twA + PARAMS.twB * s.altS) * tr;
    const day = 11700 * phase(s.rhoS) * 10 ** (-0.4 * s.k * PARAMS.dayExt * airmass(90 - Math.max(s.altS, 0))) * tr;
    // The daylight formula needs the Sun above the horizon.
    sun = Math.min(twi, day);
  }
  return night + moon + sun;
}

/** Pupil diameter in cm, Schaefer eq. 32 (no glare). */
function pupil(age: number, b: number): number {
  return Math.max(0.2, 0.7 * Math.exp(-0.5 * (age / 100) ** 2 - 0.16 * (b * 1e-6) ** 0.4));
}

/** Pupil of the standard 25-year-old observer, eq. 33. */
function pupilStd(b: number): number {
  return Math.max(0.2, 0.68 * Math.exp(-0.16 * (b * 1e-6) ** 0.4));
}

export interface LimitResult { mag: number; scotopic: boolean }

/**
 * Limiting magnitude (above the atmosphere) for a point source seen against
 * a background of brightness b (nL), through extinction k at air mass x.
 */
export function limitingMagnitude(b: number, k: number, x: number, obs: Observer, colorBV: number): LimitResult {
  const scotopic = Math.log10(b) < 3.17;
  const p = pupil(obs.age, b), pst = pupilStd(b);
  const fb = obs.binocular ? 1 : Math.SQRT2;
  const fp = Math.max(1, (pst / p) ** 2);
  const fr = 1 / (obs.snellen * obs.snellen);
  const fe = 10 ** ((scotopic ? PARAMS.feS : PARAMS.feP) * k * x);
  const fc = scotopic ? 10 ** (-0.4 * (1 - colorBV / 2)) : 1;
  const fI = fb * fp * fr * fe * fc;
  const fB = fb * fp * fc;
  const bb = b * fB;
  const [c, kk] = scotopic ? [10 ** -9.8, 10 ** -1.9] : [10 ** -8.35, 10 ** -5.9];
  const ith = c * (1 + Math.sqrt(kk * bb)) ** 2;
  return { mag: -16.57 - 2.5 * Math.log10(ith * fI) + (scotopic ? PARAMS.cS : PARAMS.cP), scotopic };
}
