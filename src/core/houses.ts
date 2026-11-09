/**
 * House cusps from ARMC, geographic latitude and obliquity.
 *
 * Everything here works in degrees. The definitions follow the published
 * descriptions of each house system (Placidus, Koch, Regiomontanus, Campanus,
 * Alcabitius, Polich-Page, Morinus, Meridian, Krusinski, Pullen, Makransky,
 * Knappich APC, Gauquelin and the equal systems).
 *
 * Shared idea: many systems take a great circle through the north and south
 * points of the horizon. Such a circle is the horizon of a "fictitious"
 * place with a different latitude (the pole) and sidereal time, so its
 * intersection with the ecliptic is an ascendant: `ascendant(armc', pole)`.
 */

import { DEG, RAD, degnorm } from './math.ts';

const sind = (x: number) => Math.sin(x * DEG);
const cosd = (x: number) => Math.cos(x * DEG);
const tand = (x: number) => Math.tan(x * DEG);
const asind = (x: number) => Math.asin(Math.max(-1, Math.min(1, x))) * RAD;
const atand = (x: number) => Math.atan(x) * RAD;
const atan2d = (y: number, x: number) => Math.atan2(y, x) * RAD;

/** Eastern horizon point at sidereal time armc for latitude phi, without any flip. */
export function rawAscendant(armc: number, phi: number, eps: number): number {
  return degnorm(atan2d(cosd(armc), -(sind(armc) * cosd(eps) + tand(phi) * sind(eps))));
}

/**
 * Ascendant at sidereal time armc for latitude phi, kept in the half of the
 * ecliptic east of the matching MC.
 */
export function ascendant(armc: number, phi: number, eps: number): number {
  const lon = rawAscendant(armc, phi, eps);
  // Keep the result in the half of the ecliptic east of the matching MC.
  // Inside the polar circles the eastern horizon point can lie on the other side.
  return degnorm(lon - raToLon(armc, eps)) > 180 ? degnorm(lon + 180) : lon;
}

/** Ecliptic longitude of the ecliptic point with right ascension ra. */
export function raToLon(ra: number, eps: number): number {
  return degnorm(atan2d(sind(ra), cosd(ra) * cosd(eps)));
}

/** Right ascension of an ecliptic point (latitude 0). */
export function lonToRa(lon: number, eps: number): number {
  return degnorm(atan2d(sind(lon) * cosd(eps), cosd(lon)));
}

/** Declination of an ecliptic point (latitude 0). */
export function lonToDec(lon: number, eps: number): number {
  return asind(sind(eps) * sind(lon));
}

/**
 * Ecliptic longitude of the equator point at right ascension ra, projected
 * along a circle of ecliptic latitude. Same formula as lonToRa, read the
 * other way round.
 */
const equatorPointToLon = lonToRa;

/** Semi-diurnal arc (degrees) of a body with declination dec; clamped for circumpolar cases. */
function semiArc(dec: number, phi: number): number {
  const x = tand(phi) * tand(dec);
  return 90 + asind(x);
}

export interface Points {
  asc: number; mc: number; armc: number; vertex: number;
  equasc: number; coasc1: number; coasc2: number; polasc: number;
}

export function points(armc: number, phi: number, eps: number): Points {
  const asc = ascendant(armc, phi, eps);
  const mc = raToLon(armc, eps);
  return {
    asc,
    mc,
    armc: degnorm(armc),
    vertex: ascendant(armc + 180, 90 - phi, eps),
    equasc: raToLon(armc + 90, eps),
    // Only the vertex gets the east-of-MC turn; the co-ascendants and the
    // polar ascendant are the plain formula (checked against sweph).
    coasc1: rawAscendant(armc, -phi, eps),
    coasc2: rawAscendant(armc, 90 - phi, eps),
    polasc: rawAscendant(armc + 180, phi, eps),
  };
}

/** Fill a 12-cusp array from cusps 1..3 and 10..12 using opposites. */
function fillOpposite(c: number[]): number[] {
  for (let i = 4; i <= 9; i++) c[i] = degnorm(c[i <= 6 ? i + 6 : i - 6]! + 180);
  return c;
}

/**
 * Placidus-type cusp: the ecliptic point that has covered fraction f of its
 * diurnal semi-arc (above the horizon), or of its nocturnal semi-arc when
 * `below` is set, counted from the meridian. Solved by secant iteration on RA.
 */
function placidusCusp(armc: number, phi: number, eps: number, f: number, below: boolean, west = false): number {
  const resid = (ra: number) => {
    const dec = lonToDec(raToLon(ra, eps), eps);
    const sda = semiArc(dec, phi);
    const g = west ? -f : f;
    const target = below ? armc + 180 - g * (180 - sda) : armc + g * sda;
    return ((target - ra + 540) % 360) - 180;
  };
  const g0 = west ? -f : f;
  let x0 = below ? armc + 180 - 90 * g0 : armc + 90 * g0;
  // Plain fixed-point steps first: they stay on the right branch near the polar circle.
  for (let i = 0; i < 30; i++) x0 += resid(x0);
  let r0 = resid(x0);
  let x1 = x0 + r0, r1 = resid(x1);
  for (let i = 0; i < 100 && Math.abs(r1) > 1e-13; i++) {
    const den = r1 - r0;
    const x2 = den === 0 ? x1 + r1 : x1 - r1 * (x1 - x0) / den;
    x0 = x1; r0 = r1; x1 = x2; r1 = resid(x1);
  }
  return raToLon(x1, eps);
}

type V = [number, number, number];

/**
 * Local equatorial frame: x toward the upper meridian on the equator
 * (RA = armc), y toward the east point (RA = armc + 90), z toward the
 * north celestial pole.
 */
export class Frame {
  readonly N: V; readonly Z: V; readonly E: V = [0, 1, 0];
  readonly eclPole: V;
  readonly armc: number; readonly phi: number; readonly eps: number;
  constructor(armc: number, phi: number, eps: number) {
    this.armc = armc; this.phi = phi; this.eps = eps;
    this.N = [-sind(phi), 0, cosd(phi)];
    this.Z = [cosd(phi), 0, sind(phi)];
    this.eclPole = [-sind(eps) * sind(armc), -sind(eps) * cosd(armc), cosd(eps)];
  }
  /** Ecliptic longitude of a local-frame direction. */
  lon(d: V): number {
    const ca = cosd(this.armc), sa = sind(this.armc);
    const x = d[0] * ca - d[1] * sa, y = d[0] * sa + d[1] * ca, z = d[2];
    return degnorm(atan2d(y * cosd(this.eps) + z * sind(this.eps), x));
  }
  /** Ecliptic point on the great circle with normal n, on the side of hint. */
  cut(n: V, hint: V): number {
    const p = this.eclPole;
    let d: V = [n[1] * p[2] - n[2] * p[1], n[2] * p[0] - n[0] * p[2], n[0] * p[1] - n[1] * p[0]];
    if (d[0] * hint[0] + d[1] * hint[1] + d[2] * hint[2] < 0) d = [-d[0], -d[1], -d[2]];
    return this.lon(d);
  }
  /**
   * Cusp on the great circle through the north and south points and q.
   * That circle is the horizon of a fictitious place, so the cusp is that
   * place's ascendant (same quadrant convention as the real one). Its zenith
   * is taken above the real horizon for eastern cusps and below it for
   * western ones; this matches sweph in every case probed.
   */
  nsCircle(q: V, west = false): number {
    const N = this.N, Z = this.Z;
    let n: V = [N[1] * q[2] - N[2] * q[1], N[2] * q[0] - N[0] * q[2], N[0] * q[1] - N[1] * q[0]];
    if ((n[0] * Z[0] + n[2] * Z[2] < 0) !== west) n = [-n[0], -n[1], -n[2]];
    const pole = asind(n[2] / Math.hypot(n[0], n[1], n[2]));
    return rawAscendant(this.armc + atan2d(n[1], n[0]), pole, this.eps);
  }
  /** Point on the parallel of declination dec at hour angle h (west positive). */
  parallel(dec: number, h: number): V {
    return [cosd(dec) * cosd(h), -cosd(dec) * sind(h), sind(dec)];
  }
}

export interface CuspResult {
  cusps: number[];
  /** Cusps fell back to Porphyry because the system fails here. */
  polarFallback: boolean;
  /** MC as returned in the points array (some systems swap it with the IC). */
  mc: number;
  asc: number;
}

function porphyry(asc: number, mc: number): number[] {
  const c: number[] = new Array(13).fill(0);
  const q = degnorm(asc - mc);
  c[1] = asc; c[10] = mc;
  c[11] = degnorm(mc + q / 3); c[12] = degnorm(mc + 2 * q / 3);
  const q2 = 180 - q;
  c[2] = degnorm(asc + q2 / 3); c[3] = degnorm(asc + 2 * q2 / 3);
  return fillOpposite(c);
}

/** Sunshine-type cusps: the semi-arcs of the parallel `dec` cut in thirds, circles through N and S. */
export function sunshine(f: Frame, dec: number, mc: number, asc: number): number[] {
  const c: number[] = new Array(13).fill(0);
  const sda = semiArc(dec, f.phi), nsa = 180 - sda;
  const hs: Record<number, number> = {
    11: -sda / 3, 12: -2 * sda / 3, 2: -sda - nsa / 3, 3: -sda - 2 * nsa / 3,
    9: sda / 3, 8: 2 * sda / 3, 6: sda + nsa / 3, 5: sda + 2 * nsa / 3,
  };
  for (const [k, h] of Object.entries(hs)) c[+k] = f.nsCircle(f.parallel(dec, h), h > 0);
  // A parallel that never sets puts the cusps below the horizon on the lower
  // meridian; one that never rises puts the upper cusps on the upper meridian.
  const x = tand(f.phi) * tand(dec);
  if (x > 1) for (const k of [2, 3, 5, 6]) c[k] = degnorm(mc + 180);
  if (x < -1) for (const k of [8, 9, 11, 12]) c[k] = mc;
  c[1] = asc; c[7] = degnorm(asc + 180); c[10] = mc; c[4] = degnorm(mc + 180);
  return c;
}

/** Pullen sinusoidal delta: house sizes for a quadrant of size q (<= 90) and its complement. */
function pullenSD(q: number): number[] {
  const d = (90 - q) / 4;
  const x = (q - 2 * d) / 3;
  // A negative middle house is set to zero in the small quadrant only.
  const small = x < 0 ? [q / 2, 0, q / 2] : [x + d, x, x + d];
  return [...small, x + 3 * d, x + 4 * d, x + 3 * d];
}

/** Pullen sinusoidal ratio: solve (180 - q) / q = r^3 (2 + r) / (1 + 2r) for r. */
function pullenSR(q: number): number[] {
  const k = (180 - q) / q;
  let lo = 1, hi = 1e6;
  for (let i = 0; i < 200; i++) {
    const r = Math.sqrt(lo * hi);
    if (r * r * r * (2 + r) / (1 + 2 * r) > k) hi = r; else lo = r;
  }
  const r = Math.sqrt(lo * hi);
  const x = q / (1 + 2 * r);
  return [x * r, x, x * r, x * r ** 3, x * r ** 4, x * r ** 3];
}

/** Systems whose cusps all turn by 180 degrees when the ascendant is flipped. */
const FLIP_ALL = new Set(['C', 'I', 'R', 'T', 'Y']);

/**
 * Cusps for house system hsys. Returns 13 entries (index 0 unused) or 37 for
 * Gauquelin sectors. `sunDec` is used by the Sunshine systems.
 */
export function cusps(hsys: string, armc: number, phi: number, eps: number, sunDec = 0): CuspResult {
  const p = points(armc, phi, eps);
  const asc = p.asc, mc = p.mc;
  const rawAsc = rawAscendant(armc, phi, eps);
  const flipped = Math.abs(((rawAsc - asc + 540) % 360) - 180) > 90;
  const f = new Frame(armc, phi, eps);
  let c: number[] = new Array(13).fill(0);
  let polarFallback = false;
  const polar = Math.abs(phi) >= 90 - eps;
  switch (hsys) {
    case 'A': case 'E':
      for (let i = 1; i <= 12; i++) c[i] = degnorm(asc + 30 * (i - 1));
      break;
    case 'D':
      for (let i = 1; i <= 12; i++) c[i] = degnorm(mc + 30 * (i - 10));
      break;
    case 'N':
      for (let i = 1; i <= 12; i++) c[i] = 30 * (i - 1);
      break;
    case 'V':
      for (let i = 1; i <= 12; i++) c[i] = degnorm(asc - 15 + 30 * (i - 1));
      break;
    case 'W': {
      // A hair of slack so an ascendant that rounds to just below a sign
      // boundary (where sweph gets it exactly) lands in the same sign.
      const base = Math.floor((asc + 1e-10) / 30) * 30;
      for (let i = 1; i <= 12; i++) c[i] = degnorm(base + 30 * (i - 1));
      break;
    }
    case 'O':
      c = porphyry(asc, mc);
      break;
    case 'S': {
      const o = porphyry(asc, mc);
      for (let i = 1; i <= 12; i++) {
        const prev = o[i === 1 ? 12 : i - 1]!;
        c[i] = degnorm(prev + degnorm(o[i]! - prev) / 2);
      }
      break;
    }
    case 'X':
      for (let i = 1; i <= 12; i++) c[i] = raToLon(armc + 30 * (i - 10), eps);
      break;
    case 'M':
      for (let i = 1; i <= 12; i++) c[i] = equatorPointToLon(armc + 30 * (i - 10), eps);
      break;
    case 'F': {
      const raAsc = lonToRa(asc, eps);
      for (let i = 1; i <= 12; i++) c[i] = raToLon(raAsc + 30 * (i - 1), eps);
      break;
    }
    case 'R':
      c = sunshine(f, 0, mc, rawAsc);
      break;
    case 'I':
      // sweph gives up when the Sun's parallel just touches the horizon
      // (|tan(phi) tan(dec)| = 1 to rounding) in the northern hemisphere.
      if (phi > 0 && Math.abs(Math.abs(tand(phi) * tand(sunDec)) - 1) < 1e-15) {
        c = porphyry(asc, mc); polarFallback = true; break;
      }
      c = sunshine(f, sunDec, mc, rawAsc);
      break;
    case 'i':
      // This variant has no answer when the Sun is circumpolar.
      if (Math.abs(tand(phi) * tand(sunDec)) > 1) { c = porphyry(asc, mc); polarFallback = true; break; }
      c = sunshine(f, sunDec, mc, rawAsc);
      break;
    case 'Y':
      // The parallel of the (possibly turned) ascendant.
      c = sunshine(f, lonToDec(asc, eps), mc, rawAsc);
      break;
    case 'T': {
      const t = tand(phi);
      c[1] = rawAsc; c[10] = mc;
      c[11] = rawAscendant(armc - 60, atand(t / 3), eps);
      c[12] = rawAscendant(armc - 30, atand(t * 2 / 3), eps);
      c[2] = rawAscendant(armc + 30, atand(t * 2 / 3), eps);
      c[3] = rawAscendant(armc + 60, atand(t / 3), eps);
      c = fillOpposite(c);
      break;
    }
    case 'C': {
      // Prime vertical cut in 30 degree steps, circles through N and S.
      c[1] = rawAsc; c[10] = mc;
      const pv = (alt: number): V => {
        const ca = cosd(alt), sa = sind(alt);
        return [sa * f.Z[0], ca, sa * f.Z[2]];
      };
      c[11] = f.nsCircle(pv(60)); c[12] = f.nsCircle(pv(30));
      c[2] = f.nsCircle(pv(-30)); c[3] = f.nsCircle(pv(-60));
      c = fillOpposite(c);
      break;
    }
    case 'B': {
      const sda = semiArc(lonToDec(asc, eps), phi);
      const nsa = 180 - sda;
      c[1] = asc; c[10] = mc;
      c[11] = raToLon(armc + sda / 3, eps);
      c[12] = raToLon(armc + 2 * sda / 3, eps);
      c[2] = raToLon(armc + sda + nsa / 3, eps);
      c[3] = raToLon(armc + sda + 2 * nsa / 3, eps);
      c = fillOpposite(c);
      break;
    }
    case 'P': case 'K': case 'G':
      if (polar || (eps === 0 && hsys !== 'K')) {
        c = porphyry(asc, mc);
        if (hsys === 'G') c = c.concat(new Array(24).fill(0));
        polarFallback = true;
        break;
      }
      if (hsys === 'P') {
        c[1] = asc; c[10] = mc;
        c[11] = placidusCusp(armc, phi, eps, 1 / 3, false);
        c[12] = placidusCusp(armc, phi, eps, 2 / 3, false);
        c[2] = placidusCusp(armc, phi, eps, 2 / 3, true);
        c[3] = placidusCusp(armc, phi, eps, 1 / 3, true);
        c = fillOpposite(c);
      } else if (hsys === 'K') {
        const d = semiArc(lonToDec(mc, eps), phi) / 3;
        c[1] = asc; c[10] = mc;
        c[11] = rawAscendant(armc - 2 * d, phi, eps);
        c[12] = rawAscendant(armc - d, phi, eps);
        c[2] = rawAscendant(armc + d, phi, eps);
        c[3] = rawAscendant(armc + 2 * d, phi, eps);
        c = fillOpposite(c);
      } else {
        // 36 sectors, numbered clockwise from the ascendant.
        c = new Array(37).fill(0);
        c[1] = asc; c[10] = mc;
        for (let j = 1; j < 9; j++) {
          c[j + 1] = placidusCusp(armc, phi, eps, 1 - j / 9, false);
          c[j + 10] = placidusCusp(armc, phi, eps, j / 9, false, true);
        }
        // Western sectors mirror the eastern ones: hour angle +h instead of -h.
        for (let i = 19; i <= 36; i++) c[i] = degnorm(c[i - 18]! + 180);
      }
      break;
    case 'L': case 'Q': {
      // Pullen: each quadrant split so house sizes change smoothly round the
      // circle. Sizes in a half circle are, with the middle house of the
      // quadrant from MC to ASC as x:
      //   SD (sinusoidal delta): x+d, x, x+d | x+3d, x+4d, x+3d
      //   SR (sinusoidal ratio): x*r, x, x*r | x*r^3, x*r^4, x*r^3
      // The pattern runs from the smaller quadrant to the larger one.
      const q1 = degnorm(asc - mc); // houses 10..12
      const small = Math.min(q1, 180 - q1);
      const sizes = hsys === 'L' ? pullenSD(small) : pullenSR(small);
      // sizes[0..2]: the small quadrant, sizes[3..5]: the large one.
      const [a, b] = q1 <= 90 ? [sizes.slice(0, 3), sizes.slice(3)] : [sizes.slice(3), sizes.slice(0, 3)];
      c[10] = mc; c[11] = degnorm(mc + a[0]!); c[12] = degnorm(c[11]! + a[1]!);
      c[1] = asc; c[2] = degnorm(asc + b[0]!); c[3] = degnorm(c[2]! + b[1]!);
      c = fillOpposite(c);
      break;
    }
    case 'H': {
      // Horizon divided in 30 degree steps of azimuth from the south point,
      // cusps on vertical circles (through the zenith).
      for (let i = 1; i <= 12; i++) {
        const az = 30 * (i - 10); // 0 = south, 90 = east
        // Horizon point cos(az) * M + sin(az) * E, where M is the south point
        // (or the north point in the southern hemisphere).
        const m = phi <= 0 ? -1 : 1;
        const h: V = [m * cosd(az) * sind(phi), sind(az), -m * cosd(az) * cosd(phi)];
        const Z = f.Z;
        const n: V = [Z[1] * h[2] - Z[2] * h[1], Z[2] * h[0] - Z[0] * h[2], Z[0] * h[1] - Z[1] * h[0]];
        c[i] = f.cut(n, h);
      }
      // Keep the MC (not the IC) as cusp 10.
      if (Math.abs(((c[10]! - mc + 540) % 360) - 180) > 90) for (let i = 1; i <= 12; i++) c[i] = degnorm(c[i]! + 180);
      break;
    }
    case 'U': {
      // Great circle through ascendant and zenith cut in 30 degree steps,
      // projected onto the ecliptic along hour circles.
      const ra = lonToRa(asc, eps) - armc, dec = lonToDec(asc, eps);
      const A: V = [cosd(ra) * cosd(dec), sind(ra) * cosd(dec), sind(dec)];
      const Z = f.Z;
      for (let i = 1; i <= 12; i++) {
        // House 12 lies 30 degrees above the ascendant, house 2 30 degrees below.
        const a = -30 * (i - 1);
        const u: V = [cosd(a) * A[0] + sind(a) * Z[0], cosd(a) * A[1] + sind(a) * Z[1], cosd(a) * A[2] + sind(a) * Z[2]];
        c[i] = raToLon(armc + atan2d(u[1], u[0]), eps);
      }
      break;
    }
    default:
      // 'J' (Savard-A) lands here: not implemented, see computeHouses.
      c = porphyry(asc, mc);
  }
  let outMc = mc;
  if (flipped && FLIP_ALL.has(hsys)) {
    // The ascendant had to be turned; these systems turn every cusp with it.
    for (let i = 1; i < c.length; i++) c[i] = degnorm(c[i]! + 180);
    outMc = degnorm(mc + 180);
  } else if (flipped && hsys === 'i') {
    c[1] = asc; c[7] = degnorm(asc + 180);
  }
  return { cusps: c, polarFallback, mc: outMc, asc };
}

/**
 * sweph remembers the Sun declination of the last Sunshine house call and
 * house_pos uses it for systems I and i. We copy that.
 */
let lastSunshineDec = 0;

/** Sidereal rate: degrees of ARMC per day. sweph reports this as the ARMC speed. */
export const ARMC_RATE = 360.98564733498665;

const angDiff = (a: number, b: number) => ((a - b + 540) % 360) - 180;

/** d(ascendant)/d(armc) for a fixed latitude, by the chain rule on the atan2 form. */
function ascRate(armc: number, phi: number, eps: number): number {
  const y = cosd(armc), x = -(sind(armc) * cosd(eps) + tand(phi) * sind(eps));
  const dy = -sind(armc), dx = -cosd(armc) * cosd(eps);
  return (x * dy - y * dx) / (x * x + y * y);
}

/** Pole of the circle Asc(armc + off, pole) that passes through ecliptic longitude lon. */
function poleThrough(lon: number, armcOff: number, eps: number): number {
  // From tan(lon) = cos(a) / -(sin(a) cos(eps) + tan(p) sin(eps)).
  const a = armcOff;
  const t = (-cosd(a) * cosd(lon) / sind(lon) - sind(a) * cosd(eps)) / sind(eps);
  return atand(t);
}

export interface HouseOutput {
  flag: number;
  error: string;
  /** 12 or 36 cusps, index 0 = cusp 1. */
  cusps: number[];
  /** asc, mc, armc, vertex, equasc, coasc1, coasc2, polasc. */
  points: number[];
  cuspSpeeds: number[];
  pointSpeeds: number[];
}

function pointList(p: Points, mc: number): number[] {
  return [p.asc, mc, p.armc, p.vertex, p.equasc, p.coasc1, p.coasc2, p.polasc];
}

/** Systems sweph knows. Anything else is treated as Placidus. */
const KNOWN = new Set('ABCDEFGHIJKLMNOPQRSTUVWXY'.split('').concat('i'));

/** Map a house-system argument to the system letter sweph would use. */
export function normaliseSystem(hsys: string): string {
  const ch = hsys.charAt(0);
  if (ch === 'i') return 'i';
  const up = ch.toUpperCase();
  return KNOWN.has(up) ? up : 'P';
}

/**
 * Full house computation, sweph style. `hsysArg` is the raw argument: only an
 * upper-case 'G' gives 36 sectors back, a lower-case 'g' computes them but
 * returns the first 12 (that is what the binding does).
 */
export function computeHouses(hsysArg: string, armc: number, phi: number, eps: number, sunDec = 0, withSpeeds = false): HouseOutput {
  const sys = normaliseSystem(hsysArg);
  if (sys === 'I' || sys === 'i') lastSunshineDec = sunDec;
  const n = hsysArg.charAt(0) === 'G' ? 36 : 12;
  const r = cusps(sys, armc, phi, eps, sunDec);
  let flag = 0, error = '';
  if (r.polarFallback) {
    flag = -1;
    error = eps === 0 && (sys === 'P' || sys === 'G') && Math.abs(phi) < 90 ? 'very close to polar circle, switched to Porphyry' : 'within polar circle, switched to Porphyry';
  }
  if (sys === 'J') { flag = -1; error = 'open-ephemeris: Savard-A houses (J) are not implemented, switched to Porphyry'; }
  const cuspsOut = new Array(n).fill(0);
  const len = r.polarFallback ? 12 : Math.min(n, r.cusps.length - 1);
  for (let i = 0; i < len; i++) cuspsOut[i] = r.cusps[i + 1]!;
  const p = points(armc, phi, eps);
  const out: HouseOutput = { flag, error, cusps: cuspsOut, points: pointList(p, r.mc), cuspSpeeds: [], pointSpeeds: [] };
  if (!withSpeeds) return out;

  // Speeds per day of ARMC motion, with obliquity and Sun declination fixed.
  const h = 1e-4;
  const up = cusps(sys, armc + h, phi, eps, sunDec), dn = cusps(sys, armc - h, phi, eps, sunDec);
  const pu = pointList(points(armc + h, phi, eps), up.mc), pd = pointList(points(armc - h, phi, eps), dn.mc);
  out.pointSpeeds = pu.map((v, i) => i === 2 ? ARMC_RATE : angDiff(v, pd[i]!) / (2 * h) * ARMC_RATE);
  const ascS = out.pointSpeeds[0]!, mcS = ascRate(armc - 90, 0, eps) * ARMC_RATE;
  const sp = new Array(n).fill(0);
  const porphyryLike = r.polarFallback || sys === 'O' || sys === 'J';
  if (porphyryLike) {
    // sweph's Porphyry speeds: cusps 11 and 12 take the sign of the lower
    // quadrant (reproduced as found by probing).
    const k = (mcS - ascS) / 3;
    const v = [ascS, ascS + k, ascS + 2 * k, mcS, ascS - k, ascS - 2 * k];
    for (let i = 0; i < 12; i++) sp[i] = v[i % 6]!;
  } else if (sys === 'W' || sys === 'N' || sys === 'U') {
    // Only the angles get a speed.
    sp[0] = ascS; sp[6] = ascS; sp[3] = mcS; sp[9] = mcS;
  } else if (sys === 'A' || sys === 'E' || sys === 'V') {
    sp.fill(ascS, 0, 12);
  } else if (sys === 'D') {
    sp.fill(mcS, 0, 12);
  } else if (sys === 'K') {
    // Koch cusps are ascendants at shifted sidereal times; the shift is held fixed.
    const d = semiArc(lonToDec(r.cusps[10]!, eps), phi) / 3;
    const v = [ascS, ascRate(armc + d, phi, eps) * ARMC_RATE, ascRate(armc + 2 * d, phi, eps) * ARMC_RATE, mcS,
      ascRate(armc - 2 * d, phi, eps) * ARMC_RATE, ascRate(armc - d, phi, eps) * ARMC_RATE];
    for (let i = 0; i < 12; i++) sp[i] = v[i % 6]!;
  } else if (sys === 'P' || sys === 'G') {
    // Placidus-type cusps move like the circle Asc(armc + off, pole) through
    // them, with the pole held fixed. off is 30 degrees per house (Placidus)
    // or -10 degrees per sector (Gauquelin), as found by probing.
    const sectors = sys === 'G' ? 36 : 12;
    const quarter = sectors / 4;
    for (let i = 0; i < Math.min(n, sectors); i++) {
      // The four angles move with the ascendant and the MC.
      if (i % quarter === 0) { sp[i] = (i / quarter) % 2 === 0 ? ascS : mcS; continue; }
      const off = sys === 'G' ? -10 * i : 30 * i;
      const lon = r.cusps[i + 1]!;
      // At 0 or 180 degrees the pole is undefined; sweph reports the ARMC rate.
      if (Math.abs(sind(lon)) < 1e-12) { sp[i] = ARMC_RATE; continue; }
      const pole = poleThrough(lon, armc + off, eps);
      sp[i] = ascRate(armc + off, pole, eps) * ARMC_RATE;
    }
  } else {
    for (let i = 0; i < n; i++) sp[i] = angDiff(up.cusps[i + 1]!, dn.cusps[i + 1]!) / (2 * h) * ARMC_RATE;
  }
  out.cuspSpeeds = sp.slice(0, n);
  return out;
}

const NAMES: Record<string, string> = {
  A: 'equal', B: 'Alcabitius', C: 'Campanus', D: 'equal (MC)', E: 'equal', F: 'Carter poli-equ.',
  G: 'Gauquelin sectors', H: 'horizon/azimut', I: 'Sunshine', i: 'Sunshine/alt.', J: 'Savard-A', K: 'Koch',
  L: 'Pullen SD', M: 'Morinus', N: 'equal/1=Aries', O: 'Porphyry', P: 'Placidus', Q: 'Pullen SR',
  R: 'Regiomontanus', S: 'Sripati', T: 'Polich/Page', U: 'Krusinski-Pisa-Goelzer', V: 'equal/Vehlow',
  W: 'equal/ whole sign', X: 'axial rotation system/Meridian houses', Y: 'APC houses',
};

export function houseNameOf(hsys: string): string {
  return NAMES[normaliseSystem(hsys)]!;
}

/** Local-frame unit vector of an ecliptic position (lon, lat) for sidereal time armc. */
function localVector(armc: number, eps: number, lon: number, lat: number): V {
  const cl = cosd(lat);
  const x = cl * cosd(lon), y = cl * sind(lon), z = sind(lat);
  // Ecliptic to equator, then rotate RA by -armc.
  const ye = y * cosd(eps) - z * sind(eps), ze = y * sind(eps) + z * cosd(eps);
  const ca = cosd(armc), sa = sind(armc);
  return [x * ca + ye * sa, -x * sa + ye * ca, ze];
}

/** Interpolate a house position from parameter values of the 12 cusps (increasing with house number). */
function interpolate(cuspParams: number[], v: number, period = 360): number {
  const n = cuspParams.length;
  for (let k = 0; k < n; k++) {
    const a = cuspParams[k]!, b = cuspParams[(k + 1) % n]!;
    const width = (((b - a) % period) + period) % period;
    const off = (((v - a) % period) + period) % period;
    if (off < width || (width === 0 && off === 0)) return k + 1 + (width === 0 ? 0 : off / width);
  }
  return 1;
}

/** True when the body never rises or never sets. */
function circumpolar(v: V, phi: number): boolean {
  return Math.abs(tand(phi) * tand(asind(v[2]))) > 1;
}

/** Hour-angle position in semi-arc units: 0 at upper meridian, 3 at the eastern horizon (Placidus style). */
function semiArcPosition(v: V, phi: number): number {
  const dec = asind(v[2]);
  const ha = atan2d(-v[1], v[0]); // west positive
  const sda = semiArc(dec, phi);
  // East of meridian (ha < 0): houses 10..12 above, 1..3 below.
  if (ha <= 0) {
    const e = -ha;
    if (e <= sda) return 10 + 3 * e / sda;
    return 1 + 3 * (e - sda) / (180 - sda);
  }
  if (ha <= sda) return 10 - 3 * ha / sda;
  return 7 - 3 * (ha - sda) / (180 - sda);
}

/**
 * Angle (degrees, 0..360) of the half circle through N, S and v, measured
 * about the N-S axis from the east point toward the zenith. Cusp circles of
 * Regiomontanus, Campanus and Sunshine all belong to this family.
 */
function nsAngle(f: Frame, v: V): number {
  const zc = v[0] * f.Z[0] + v[2] * f.Z[2];
  return degnorm(atan2d(zc, v[1]));
}

/** Right ascension offset (0..360) where the half circle through N, S and v meets the equator. */
function nsEquator(f: Frame, v: V): number {
  const N = f.N;
  const n: V = [N[1] * v[2] - N[2] * v[1], N[2] * v[0] - N[0] * v[2], N[0] * v[1] - N[1] * v[0]];
  let e: V = [n[1], -n[0], 0];
  // Pick the half circle that holds v: compare with v's part across the N-S axis.
  const vn = v[0] * N[0] + v[2] * N[2];
  const p: V = [v[0] - vn * N[0], v[1], v[2] - vn * N[2]];
  if (e[0] * p[0] + e[1] * p[1] < 0) e = [-e[0], -e[1], 0];
  return degnorm(atan2d(e[1], e[0]));
}

/**
 * Hour angle (0..360, east positive) where the half circle through N, S and v
 * crosses the parallel of declination dec. NaN when it does not.
 */
function nsParallel(f: Frame, v: V, dec: number): number {
  const N = f.N;
  const vn = v[0] * N[0] + v[2] * N[2];
  let p: V = [v[0] - vn * N[0], v[1], v[2] - vn * N[2]];
  const len = Math.hypot(p[0], p[1], p[2]);
  p = [p[0] / len, p[1] / len, p[2] / len];
  // Points N cos t + p sin t, t in [0, 180]; need z = sin(dec).
  const a = N[2], b = p[2], k = sind(dec);
  const R = Math.hypot(a, b);
  if (Math.abs(k) > R) return NaN;
  const t0 = Math.atan2(b, a) * RAD, dt = Math.acos(k / R) * RAD;
  const ts = [t0 - dt, t0 + dt].map((t) => ((t % 360) + 360) % 360).filter((t) => t <= 180);
  if (ts.length === 0) return NaN;
  const t = ts[0]!;
  const w: V = [N[0] * cosd(t) + p[0] * sind(t), N[1] * cosd(t) + p[1] * sind(t), N[2] * cosd(t) + p[2] * sind(t)];
  return degnorm(atan2d(w[1], w[0]));
}

/**
 * Koch position from the object's rising or setting time, in units of a
 * third of the MC's semi-arc. sweph rejects a result that puts the body in
 * the wrong half (east or west of the meridian), and calls it doubtful when
 * the body never rises or sets (semi-arc clamped to 0 or 180).
 */
function kochPosition(v: V, phi: number, eps: number, mc: number): { pos: number; status: 'ok' | 'doubtful' | 'failed' } {
  const dec = asind(v[2]);
  const ha = atan2d(-v[1], v[0]);
  const x = tand(phi) * tand(dec);
  const xmc = tand(phi) * tand(lonToDec(mc, eps));
  const d = semiArc(lonToDec(mc, eps), phi) / 3;
  // The MC never rises: no time scale at all.
  if (d === 0) return { pos: 0, status: 'failed' };
  const sda = semiArc(dec, phi);
  let pos = ha <= 0 ? 1 + (-sda - ha) / d : 7 + (sda - ha) / d;
  pos = ((pos - 1) % 12 + 12) % 12 + 1;
  const tiny = 1e-9;
  const eastOk = pos >= 10 - tiny || pos <= 4 + tiny;
  const westOk = pos >= 4 - tiny && pos <= 10 + tiny;
  if (ha <= 0 ? !eastOk : !westOk) return { pos: 0, status: 'failed' };
  return { pos, status: Math.abs(x) > 1 || Math.abs(xmc) > 1 ? 'doubtful' : 'ok' };
}

/**
 * Polich-Page position: the body lies on one of the topocentric house
 * circles, the horizon of a place with sidereal time armc - 90 + 30t and
 * pole atan(tan(phi) * (3 - |3 - t|) / 3), t in [0, 6]. Find t.
 */
function polichPagePosition(v: V, phi: number): number {
  const g = (t: number) => {
    const o = -90 + 30 * t;
    const p = atand(tand(phi) * (3 - Math.abs(3 - t)) / 3);
    return v[0] * cosd(p) * cosd(o) + v[1] * cosd(p) * sind(o) + v[2] * sind(p);
  };
  const roots: number[] = [];
  const N = 600;
  for (let i = 0; i < N; i++) {
    let a = 6 * i / N, b = 6 * (i + 1) / N;
    let ga = g(a);
    const gb = g(b);
    if (ga === 0) { roots.push(a); continue; }
    if (ga * gb > 0) continue;
    for (let k = 0; k < 80; k++) {
      const m = (a + b) / 2, gm = g(m);
      if (ga * gm <= 0) b = m; else { a = m; ga = gm; }
    }
    roots.push((a + b) / 2);
  }
  // Near the lower meridian a circumpolar body can sit on several circles;
  // the first one found matches sweph most of the time.
  const t = roots[0] ?? 0;
  return v[1] > 0 ? 10 + t : 16 + t;
}

/** Krusinski: where the hour circle of v meets the circle through ascendant and zenith. */
function krusinskiAngle(f: Frame, A: V, v: V): number {
  const Z = f.Z;
  const m: V = [-v[1], v[0], 0]; // pole x v
  const k: V = [A[1] * Z[2] - A[2] * Z[1], A[2] * Z[0] - A[0] * Z[2], A[0] * Z[1] - A[1] * Z[0]];
  let u: V = [m[1] * k[2] - m[2] * k[1], m[2] * k[0] - m[0] * k[2], m[0] * k[1] - m[1] * k[0]];
  if (u[0] * v[0] + u[1] * v[1] < 0) u = [-u[0], -u[1], -u[2]];
  const a = atan2d(u[0] * Z[0] + u[1] * Z[1] + u[2] * Z[2], u[0] * A[0] + u[1] * A[1] + u[2] * A[2]);
  return degnorm(-a);
}

/**
 * One milliarcsecond. For the ecliptic systems below sweph places the body
 * this much further along, so a body exactly on a cusp counts as inside the
 * next house (found by probing).
 */
const NUDGE = 1 / 3600000;
const NUDGED = new Set(['A', 'E', 'D', 'V', 'O', 'S']);

export function housePosition(hsysIn: string, armc: number, phi: number, eps: number, lonIn: number, lat: number): { error: string; data: number } {
  const sys = normaliseSystem(hsysIn);
  const lon = NUDGED.has(sys) ? lonIn + NUDGE : lonIn;
  const f = new Frame(armc, phi, eps);
  const v = localVector(armc, eps, lon, lat);
  const r = cusps(sys, armc, phi, eps, 0);
  const c = r.cusps.slice(1, 13);
  const cv = c.map((x) => localVector(armc, eps, x, 0));
  let error = '';
  let pos: number;
  switch (sys) {
    case 'A': case 'E': case 'D': case 'N': case 'V': case 'W':
      pos = 1 + degnorm(lon - c[0]!) / 30;
      break;
    case 'L': case 'Q':
      error = `swe_house_pos(): using simplified algorithm for system ${sys}\n`;
      pos = interpolate(c, lon);
      break;
    case 'S': {
      // Sripati: the Porphyry position moved half a house; sweph folds
      // everything past 12 back to exactly 1.
      const o = interpolate(porphyry(r.asc, raToLon(armc, eps)).slice(1, 13), lon) + 0.5;
      pos = o > 12 ? 1 : o;
      break;
    }
    case 'M':
      pos = interpolate(c.map((x) => raToLon(x, eps)), raToLon(lon, eps));
      break;
    case 'X': case 'F': case 'B': {
      const ra = (w: V) => degnorm(atan2d(w[1], w[0]));
      pos = interpolate(cv.map(ra), ra(v));
      break;
    }
    case 'H':
      // Azimuth from the south point toward the east, 30 degrees per house,
      // in both hemispheres (unlike the cusps).
      pos = 10 + degnorm(atan2d(v[1], v[0] * sind(phi) - v[2] * cosd(phi))) / 30;
      break;
    case 'C': {
      const par = (w: V) => degnorm(-nsAngle(f, w));
      pos = interpolate(cv.map(par), par(v));
      break;
    }
    case 'J':
      return { error: 'open-ephemeris: house_pos for Savard-A (J) is not implemented', data: 0 };
    case 'R':
      pos = interpolate(cv.map((w) => nsEquator(f, w)), nsEquator(f, v));
      break;
    case 'I': case 'i': {
      // Measured on the Sun's parallel, with the declination of the last
      // Sunshine house call (sweph keeps it as global state).
      const dec = lastSunshineDec;
      const sc = cusps('I', armc, phi, eps, dec).cusps.slice(1, 13).map((x) => localVector(armc, eps, x, 0));
      pos = interpolate(sc.map((w) => nsParallel(f, w, dec)), nsParallel(f, v, dec));
      break;
    }
    case 'Y': {
      const dec = lonToDec(r.asc, eps);
      pos = interpolate(cv.map((w) => nsParallel(f, w, dec)), nsParallel(f, v, dec));
      break;
    }
    case 'U': {
      const A = localVector(armc, eps, r.asc, 0);
      pos = interpolate(cv.map((w) => krusinskiAngle(f, A, w)), krusinskiAngle(f, A, v));
      break;
    }
    case 'K': {
      const k = kochPosition(v, phi, eps, raToLon(armc, eps));
      if (k.status === 'failed') return { error: 'Koch house position failed in circumpolar area', data: 0 };
      if (k.status === 'doubtful') error = 'Koch house position, doubtful result in circumpolar area';
      pos = k.pos;
      break;
    }
    case 'P':
      pos = semiArcPosition(v, phi);
      if (circumpolar(v, phi)) error = 'Otto Ludwig procedure within circumpolar regions.';
      break;
    case 'T':
      pos = polichPagePosition(v, phi);
      break;
    case 'G': {
      // Sectors run clockwise: 3 per Placidus house, sector 10 at the MC.
      const g = 40 - 3 * semiArcPosition(v, phi);
      if (circumpolar(v, phi)) error = 'Otto Ludwig procedure within circumpolar regions.';
      return { error, data: ((g - 1) % 36 + 36) % 36 + 1 };
    }
    default:
      pos = interpolate(c, lon);
  }
  pos = ((pos - 1) % 12 + 12) % 12 + 1;
  return { error, data: pos };
}
