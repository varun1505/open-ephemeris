/**
 * Visibility of a point source in the sky: extinction, sky brightness and
 * the eye's threshold. This is B. E. Schaefer's model as published in
 * "Astronomy and the limits of vision", Vistas in Astronomy 36 (1993) 311,
 * equations 2-6, 10, 12, 14, 31-34, with the sky brightness of his later
 * VISLIMIT program (see skyBrightness).
 *
 * Every constant comes from a published source. The sources are:
 * - [VL]  B. E. Schaefer, "To the visual limits", Sky & Telescope, May 1998,
 *         p. 57, and its BASIC program VISLIMIT.BAS (read from L. Bogan's
 *         JavaScript port, bogan.ca/astro/optics/vislimit.html).
 * - [VR]  V. Reijs, public JavaScript for limiting magnitude, extinction and
 *         shadow casting (archaeocosmology.org/js/vislimitvrb.js, page
 *         archaeocosmology.org/eng/vislimitvrb.htm, 2001-2003). Reijs extends
 *         VISLIMIT and Schaefer's Archaeoastronomy XI (1993) sky model, and
 *         cites Vistas in Astronomy p. 343 for the night-vision changes.
 * - [P90] B. E. Schaefer, "Telescopic limiting magnitudes", PASP 102 (1990)
 *         212, equations 2, 3 and 13.
 * Where no published value exists, a standard physical value is used and
 * the comment says so. Nothing here is fitted to another program's output.
 */

const DEG = Math.PI / 180;

/** Atmosphere: pressure (hPa), temperature (C), relative humidity (%), ktot or range. */
export interface Atmosphere { press: number; temp: number; rh: number; vr: number }
/** Observer: age (years), Snellen ratio, binocular, magnification, aperture (mm), transmission. */
export interface Observer { age: number; snellen: number; binocular: boolean; mag: number; aperture: number; trans: number }

/** Components of the extinction coefficient (magnitudes per air mass). */
export interface Extinction { r: number; a: number; o: number; w: number; total: number }

/**
 * Season angle, standing in for the Sun's right ascension (zero near the
 * March equinox). VISLIMIT [VL] uses (month - 3) * 30 degrees; Reijs [VR]
 * refines it to (month + (day - 1) / 30.4 - 3.69) * 30 degrees. This uses
 * Reijs' form.
 */
export function seasonAngle(month: number, day: number): number {
  return (month + (day - 1) / 30.4 - 3.69) * 30 * DEG;
}

/**
 * Night-vision blend, 0 in daylight vision and 1 in full night vision. Reijs
 * [VR], after Vistas p. 343, ramps it linearly while the Sun sinks from 12 to
 * 18 degrees below the horizon (the start of astronomical twilight).
 */
function nightBlend(altSun: number): number {
  return Math.min(6, Math.max(-altSun - 12, 0)) / 6;
}

/**
 * Extinction at the observer, Schaefer eqs. 4-6 with the water-vapour term
 * of VISLIMIT [VL], in the V band (ozone 0.031, water 0.031 mag/air mass).
 * The eye's effective wavelength moves from 0.55 to 0.51 micron and ozone
 * absorption falls to 30.4% as night vision takes over [VR].
 */
export function extinction(
  heightM: number, latDeg: number, month: number, day: number, atm: Atmosphere, altSun: number,
): Extinction {
  const night = nightBlend(altSun);
  const x = (0.55 - 0.04 * night) / 0.55;
  const ra = seasonAngle(month, day);
  const lat = latDeg * DEG;
  const rh = Math.min(Math.max(atm.rh, 0.0001), 99.9999);
  // Rayleigh scattering, scale height 8.2 km [VL, VR].
  const r = 0.1066 * Math.exp(-heightM / 8200) * x ** -4;
  let a: number;
  if (atm.vr >= 1) {
    // Meteorological range in km. Koschmieder's law gives the extinction
    // coefficient 3.912 / range; Reijs [VR] uses it as the aerosol term.
    a = 3.912 / atm.vr * x ** -1.3;
  } else {
    // Aerosols, scale height 1.5 km [VL, VR]; seasonal amplitude 0.33 [VR].
    const humid = (1 - 0.32 / Math.log(rh / 100)) ** 1.33;
    a = 0.1 * Math.exp(-heightM / 1500) * x ** -1.3 * humid * (1 + 0.33 * Math.sign(lat) * Math.sin(ra));
  }
  const o = 0.031 * (1 - 0.696 * night) * (3 + 0.4 * (lat * Math.cos(ra) - Math.cos(3 * lat))) / 3;
  // Water vapour, scale height 8.2 km as in VISLIMIT [VL, VR].
  const w = 0.031 * 0.94 * (rh / 100) * Math.exp(atm.temp / 15) * Math.exp(-heightM / 8200);
  return { r, a, o, w, total: r + a + o + w };
}

/**
 * Air mass, Rozenberg's formula (Schaefer eq. 2b), with Schaefer's constants
 * 0.025 and 11 [VL]. z = zenith distance in degrees.
 */
export function airmass(zDeg: number): number {
  const c = Math.cos(Math.min(zDeg, 90) * DEG);
  return 1 / (c + 0.025 * Math.exp(-11 * c));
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
  /** Decimal year, for the solar-cycle term of the night sky. */
  year: number;
  dark: boolean; noMoon: boolean;
}

/**
 * VISLIMIT [VL] works in erg/s/cm2/um/arcsec2 and converts to nanolamberts
 * by dividing by 1.11e-15. In the V band its zero-point "magnitudes" are
 * MO = -11.05 (sky) and MS = -26.74 (Sun).
 */
const NL = 1 / 1.11e-15;
const MO_V = -11.05, MS_V = -26.74;
/** Dark-sky zenith brightness in V, B0 = 1.0e-13 [VL], i.e. 90.1 nL. */
const B0 = 1.0e-13 * NL;

/**
 * Sky brightness behind the object in nanolamberts. This is the V-band sky
 * model of Schaefer's 1998 program VISLIMIT [VL] (also Archaeoastronomy XV,
 * 2000), which Reijs [VR] uses. It replaces the older eq. 15 of Vistas 1993
 * (Archaeoastronomy XI), whose daylight term has no multiple-scattering part
 * and so drops to almost nothing as soon as the Sun sets.
 */
export function skyBrightness(s: SkyInput): number {
  const z = 90 - s.altO;
  const xo = airmass(z);
  const tr = 1 - 10 ** (-0.4 * s.k * xo);
  // Night sky: solar-cycle factor and zenith-distance law [VL]. Below 10
  // degrees altitude it is held at its 80-degree value (Vistas p. 343, as
  // implemented by Reijs [VR]).
  const zn = Math.min(z, 80);
  const night = B0 * (1 + 0.3 * Math.cos(2 * Math.PI * (s.year - 1992) / 11)) *
    (0.4 + 0.6 / Math.sqrt(1 - 0.96 * Math.sin(zn * DEG) ** 2)) * 10 ** (-0.4 * s.k * airmass(zn));
  let moon = 0;
  if (!s.noMoon && s.altM > 0) {
    // Moonlight [VL]: single scattering with phase function f(rho) plus a
    // multiple-scattering term 440000 (1 - C3).
    const mm = -12.73 + 0.026 * Math.abs(s.moonPhase) + 4e-9 * s.moonPhase ** 4;
    const c3 = 10 ** (-0.4 * s.k * airmass(90 - s.altM));
    moon = 10 ** (-0.4 * (mm - MO_V + 43.27)) * NL * tr * (phase(s.rhoM) * c3 + 440000 * (1 - c3));
  }
  let sun = 0;
  if (!s.dark) {
    // Twilight [VL]: 10^(-0.4 (MS - MO + 32.5 - h - Z / (360 k))) (100 / rho) tr,
    // h = Sun altitude, Z = object zenith distance (degrees).
    const twi = 10 ** (-0.4 * (MS_V - MO_V + 32.5 - s.altS - z / (360 * s.k))) * NL * (100 / Math.max(s.rhoS, 0.25)) * tr;
    // Daylight [VL], with the Sun's air mass 40 once it has set.
    const c4 = 10 ** (-0.4 * s.k * airmass(90 - s.altS));
    const day = 10 ** (-0.4 * (MS_V - MO_V + 43.27)) * NL * tr * (phase(s.rhoS) * c4 + 440000 * (1 - c4));
    // VISLIMIT takes the smaller of the two.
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
  // Extinction factor 2.5 log Fe = q k X. PASP 1990 eq. 3 [P90] has q = 1.2
  // for night vision because k_V is about 20% low at 0.51 micron. Here k is
  // already computed at the eye's wavelength (see extinction), so q = 1, as
  // in VISLIMIT and Reijs' program (limit minus k X) [VL, VR].
  const fe = 10 ** (0.4 * k * x);
  const fc = scotopic ? 10 ** (-0.4 * (1 - colorBV / 2)) : 1;
  const fI = fb * fp * fr * fe * fc;
  const fB = fb * fp * fc;
  const bb = b * fB;
  // Threshold constants, PASP 1990 eq. 2 [P90]. No offset is added.
  const [c, kk] = scotopic ? [10 ** -9.8, 10 ** -1.9] : [10 ** -8.35, 10 ** -5.9];
  const ith = c * (1 + Math.sqrt(kk * bb)) ** 2;
  return { mag: -16.57 - 2.5 * Math.log10(ith * fI), scotopic };
}
