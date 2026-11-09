/**
 * Fictitious bodies 40-54: the Uranian (Hamburg School) planets and other
 * hypothetical planets. Each is a two-body heliocentric orbit built from
 * orbital elements as they were published, with the source cited next to
 * each entry. Angles are referred to the mean ecliptic and equinox the
 * source names; positions are rotated from that frame to the ICRS.
 */

import { ellipticPosition, MU_SUN, propagate } from './kepler.ts';
import { J2000, RAD, type Vec3, eclToEqu, mtxv } from './math.ts';
import { meanObliquity, precessionMatrix } from './frames.ts';

/** Julian day (TT) of a Gregorian calendar date at 0h, plus a day fraction. */
function jd(y: number, m: number, d: number): number {
  if (m <= 2) { y -= 1; m += 12; }
  const a = Math.floor(y / 100);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + 2 - a + Math.floor(a / 4) - 1524.5;
}

/** Julian day of a Besselian epoch (e.g. 1950.0). */
const besselian = (y: number) => 2415020.31352 + (y - 1900) * 365.242198781;

interface Orbit {
  /** Julian day (TT) at which the mean anomaly is m0 and the node is node. */
  epoch: number;
  /** Julian day of the mean equinox and ecliptic of the angles, or 'date'. */
  equinox: number | 'date';
  /** Semi-major axis, AU. */
  a: number;
  e: number;
  /** Inclination, node, argument of perihelion, mean anomaly at epoch: degrees. */
  i: number;
  node: number;
  w: number;
  m0: number;
  /** Mean motion and motion of the node, degrees per day. */
  n: number;
  nodeRate?: number;
}

/** Mean motion (degrees/day) of a massless body with semi-major axis a. */
const keplerMotion = (a: number) => Math.sqrt(MU_SUN / (a * a * a)) * RAD;

type Frame = { equinox: number | 'date'; a: number; e: number; i: number; node: number; n?: number };

/** Elements given with a time of perihelion passage t and argument of perihelion w. */
function fromPerihelion(o: Frame & { t: number; w: number }): Orbit {
  return { epoch: o.t, equinox: o.equinox, a: o.a, e: o.e, i: o.i, node: o.node, w: o.w, m0: 0, n: o.n ?? keplerMotion(o.a) };
}

/**
 * Elements given as longitudes: mean longitude l at epoch, and longitude
 * of perihelion peri, measured from the equinox like the node.
 */
function fromLongitudes(o: Frame & { epoch: number; peri: number; l: number }): Orbit {
  return { epoch: o.epoch, equinox: o.equinox, a: o.a, e: o.e, i: o.i, node: o.node, w: o.peri - o.node, m0: o.l - o.peri, n: o.n ?? keplerMotion(o.a) };
}

/**
 * Elements given with the true (heliocentric) longitude lon at epoch
 * instead of the mean longitude; the orbit lies in the ecliptic.
 */
function fromTrueLongitude(o: Frame & { epoch: number; peri: number; lon: number }): Orbit {
  const v = (o.lon - o.peri) / RAD;
  const E = 2 * Math.atan(Math.sqrt((1 - o.e) / (1 + o.e)) * Math.tan(v / 2));
  return fromLongitudes({ ...o, l: o.peri + (E - o.e * Math.sin(E)) * RAD });
}

/**
 * Neely's form (Matrix VII, 1980, Table I): T in Julian centuries from
 * JD 2415020.0; M = m0 + m1 T; node = node0 + 1.3960 T. Neely reduced the
 * ephemerides to the equinox of 1900.0, and the 1.3960 degrees per century
 * is his allowance for precession. Here the elements are kept in the fixed
 * ecliptic and equinox of 1900.0 and precession is applied rigorously.
 */
function neely(a: number, e: number, i: number, w: number, m0: number, m1: number, node0: number): Orbit {
  return { epoch: 2415020, equinox: 2415020, a, e, i, node: node0, w, m0, n: m1 / 36525 };
}

const ORBITS: ReadonlyArray<readonly [number, string, Orbit]> = [
  // 40-47, the Hamburg School planets of A. Witte and F. Sieggruen: J. Neely,
  // "Orbital Elements for the Transneptunian Planets", Matrix VII (1980),
  // Table I, p. 8. Neely fitted these to Witte's "Immerwaehrende Ephemeride"
  // and Sieggruen's ephemeris (Witte-Verlag, Hamburg).
  // neely(A, E, I, arg. perihelion, M at T = 0, M per century, node at T = 0)
  [40, "Cupido", neely(40.99837, 0.00460, 1.0833, 171.4333, 163.7409, 137.13640, 129.8325)],
  [41, "Hades", neely(50.66744, 0.00245, 1.0500, 148.1796, 27.6496, 99.81803, 161.3339)],
  [42, "Zeus", neely(59.21436, 0.00120, 0, 299.0440, 165.1232, 79.00633, 0)],
  [43, "Kronos", neely(64.81690, 0.00305, 0, 208.8801, 169.0193, 68.98746, 0)],
  [44, "Apollon", neely(70.29949, 0, 0, 138.0533, 0, 61.0765, 0)],
  [45, "Admetos", neely(73.62765, 0, 0, 351.3350, 0, 56.98245, 0)],
  [46, "Vulkanus", neely(77.25568, 0, 0, 55.8983, 0, 53.015987, 0)],
  [47, "Poseidon", neely(83.66907, 0, 0, 165.5163, 0, 47.03868, 0)],
  // R. S. Harrington, "The Location of Planet X", Astronomical Journal 96,
  // 1476-1478 (1988), p. 1478: the "nominal orbit". The paper works from
  // DE200 residuals; the equinox is taken as J2000, the DE200 frame.
  [50, "Harrington", fromPerihelion({ t: jd(1789, 8, 6), equinox: jd(2000, 1, 1.5), a: 101.2, e: 0.411, i: 32.4, node: 275.4, w: 208.5 })],
  // U. J. Le Verrier, Comptes Rendus 23, 428-438 (31 Aug 1846), p. 432.
  // Longitudes "comptees a partir de l'equinoxe du 1er janvier 1847".
  // Mean longitude 318 deg 47' at 1847 Jan 1; perihelion 284 deg 45'. No
  // inclination or node was given: the orbit lies in the ecliptic.
  [51, "Leverrier", fromLongitudes({ epoch: jd(1847, 1, 1), equinox: jd(1847, 1, 1), a: 36.154, e: 0.10761, i: 0, node: 0, peri: 284 + 45 / 60, l: 318 + 47 / 60 })],
  // J. C. Adams, "An Explanation of the Observed Irregularities in the
  // Motion of Uranus", Memoirs RAS 16, 427 (1847), hypothesis II, p. 453
  // (also MNRAS 7, 151): mean longitude 323 deg 2' on 1846 Oct 6,
  // perihelion 299 deg 11', e 0.120615; "assumed mean distance = 1.942 x
  // that of Uranus", with Bouvard's mean distance of Uranus, 19.18239, as
  // used by Adams. Longitudes of the equinox of 1846; no inclination or node
  // was found.
  [52, "Adams", fromLongitudes({ epoch: jd(1846, 10, 6), equinox: jd(1846, 10, 6), a: 1.942 * 19.18239, e: 0.120615, i: 0, node: 0, peri: 299 + 11 / 60, l: 323 + 2 / 60 })],
  // P. Lowell, "Memoir on a Trans-Neptunian Planet", Memoirs of the Lowell
  // Observatory 1, no. 1 (1915), p. 105, section 69: mean longitude at the
  // a 43.0, e 0.202, perihelion 203.8 deg, "hel. long. July 0, 1914" 84.0
  // deg. That longitude is taken as of the equinox of date: it agrees with
  // the memoir's mean longitude 22.1 deg at its 1850.0 epoch and equinox
  // to 0.1 deg. The inclination "should be about 10 deg" but was not solved
  // for, so the orbit lies in the ecliptic.
  [53, "Lowell", fromTrueLongitude({ epoch: jd(1914, 6, 30), equinox: jd(1914, 6, 30), a: 43.0, e: 0.202, i: 0, node: 0, peri: 203.8, lon: 84.0 })],
];

/**
 * 48 Isis-Transpluto (Landscheidt), 49 Nibiru (Sitchin) and 54 Pickering:
 * no usable public source of orbital elements was found, so these three are
 * J2000 ecliptic state vectors [x, y, z (AU), vx, vy, vz (AU/day)] at J2000 TT
 * fitted by least squares to conventional positions. They are the only
 * fitted entries.
 *
 * Pickering published several orbits: Planet O (Annals HCO 61, 1909; revised
 * in Annals HCO 82, 1919, and Popular Astronomy 36, 1928) and Planet P
 * (Popular Astronomy 39, 1931). The conventional position used by astrology
 * software is an inclined orbit that matches none of them; the closest, the
 * 1909 Planet O, is about 124 degrees away. So no published set is used.
 */
const FITTED: ReadonlyArray<readonly [number, string, readonly number[]]> = [
  [48, "Isis-Transpluto", [-76.792999508988586, 53.157283512977344, 0.0058021039789912200, -0.0011795202698688192, -0.0010680414333527418, -1.4665279666476658e-7]],
  [49, "Nibiru", [253.98808440293297, 351.12804624789447, -162.31070082635625, 0.00013675976296122821, 0.0000016702089702676553, -0.000020408643736205521]],
  [54, "Pickering", [-59.054115810871558, 22.816449677661069, 14.372546976305761, -0.0010683208807695831, -0.0015729532729482640, 0.00036101318821706718]],
];

/** The fictitious bodies, by number. */
export const FICTITIOUS: ReadonlyArray<readonly [number, string]> =
  [...ORBITS, ...FITTED].map(([id, name]) => [id, name] as const).sort((x, y) => x[0] - y[0]);

const BY_ID = new Map(ORBITS.map(([id, , o]) => [id, o]));
const FITTED_BY_ID = new Map(FITTED.map(([id, , s]) => [id, s]));

export const isFictitious = (ipl: number) => BY_ID.has(ipl) || FITTED_BY_ID.has(ipl);

const EPS2000 = meanObliquity(J2000);

/** Heliocentric ICRS position of a fictitious body at TT, AU. */
export function fictitiousHelio(ipl: number, tt: number): Vec3 {
  const s = FITTED_BY_ID.get(ipl);
  if (s) {
    const { r } = propagate([s[0]!, s[1]!, s[2]!], [s[3]!, s[4]!, s[5]!], tt - J2000, MU_SUN);
    return eclToEqu(r, EPS2000);
  }
  const o = BY_ID.get(ipl)!;
  const dt = tt - o.epoch;
  const r = ellipticPosition(o.a, o.e, o.i, o.node + (o.nodeRate ?? 0) * dt, o.w, o.m0 + o.n * dt);
  // Ecliptic of the equinox, to the mean equator of that equinox, to the ICRS.
  const eq = o.equinox === 'date' ? tt : o.equinox;
  return mtxv(precessionMatrix(eq), eclToEqu(r, meanObliquity(eq)));
}
