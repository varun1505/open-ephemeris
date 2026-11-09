/**
 * Body positions: the swe_calc family.
 *
 * Every body is first expressed as an ICRS vector (apparent or geometric as
 * the flags ask), then rotated to the output frame. Speeds come from a
 * central difference of the complete pipeline, so every flag combination gets
 * consistent speeds.
 */

import * as AE from 'astronomy-engine';
import { aberrate, deflect, lightTime } from './apparent.ts';
import { ayanamsaMean, siderealEpoch } from './ayanamsa.ts';
import { fictitiousHelio, isFictitious } from './fictitious.ts';
import { APSIDES, type Series } from './apsides-data.ts';

const SE_SIDBIT_ECL_T0 = 256;
import {
  equatorOfDateToIcrs, frameObliquity, icrsToEquatorOfDate, meanObliquity, nutation, trueObliquity,
} from './frames.ts';
import {
  DEG, J2000, KM_PER_AU, RAD, Vec3, add, cross, degnorm, dot, eclToEqu, equToEcl, fromPolar, norm, scale, sub, toPolar, unit,
} from './math.ts';
import { getEngine, type EngineBody, type StateVector } from '../engine/index.ts';
import { state } from '../state.ts';

export const F = {
  JPLEPH: 1, SWIEPH: 2, MOSEPH: 4, HELCTR: 8, TRUEPOS: 16, J2000: 32, NONUT: 64, SPEED3: 128,
  SPEED: 256, NOGDEFL: 512, NOABERR: 1024, EQUATORIAL: 2048, XYZ: 4096, RADIANS: 8192,
  BARYCTR: 16384, TOPOCTR: 32768, SIDEREAL: 65536, ICRS: 131072,
} as const;
const EPHMASK = F.JPLEPH | F.SWIEPH | F.MOSEPH;

export const BODY = {
  ECL_NUT: -1, SUN: 0, MOON: 1, MERCURY: 2, VENUS: 3, MARS: 4, JUPITER: 5, SATURN: 6, URANUS: 7,
  NEPTUNE: 8, PLUTO: 9, MEAN_NODE: 10, TRUE_NODE: 11, MEAN_APOG: 12, OSCU_APOG: 13, EARTH: 14,
  CHIRON: 15, PHOLUS: 16, CERES: 17, PALLAS: 18, JUNO: 19, VESTA: 20, INTP_APOG: 21, INTP_PERG: 22,
} as const;

const PLANET: Record<number, EngineBody> = {
  0: 'Sun', 1: 'Moon', 2: 'Mercury', 3: 'Venus', 4: 'Mars', 5: 'Jupiter', 6: 'Saturn',
  7: 'Uranus', 8: 'Neptune', 9: 'Pluto', 14: 'Earth',
};

export type Six = [number, number, number, number, number, number];
export interface CalcResult { flag: number; error: string; data: Six }

const ZERO6: Six = [0, 0, 0, 0, 0, 0];

export class CalcError extends Error {}

/** Normalise flags the way the Swiss Ephemeris reports them back. */
export function normaliseFlags(iflag: number): number {
  let f = iflag;
  if ((f & EPHMASK) === 0) f |= F.SWIEPH;
  // Only one ephemeris bit is ever reported; prefer the most precise asked for.
  if (f & F.JPLEPH) f = (f & ~EPHMASK) | F.JPLEPH;
  else if (f & F.SWIEPH) f = (f & ~EPHMASK) | F.SWIEPH;
  if (f & F.SPEED3) f = (f & ~F.SPEED3) | F.SPEED;
  if (f & (F.HELCTR | F.BARYCTR)) f |= F.NOABERR | F.NOGDEFL;
  if (f & F.TRUEPOS) f |= F.NOABERR | F.NOGDEFL;
  if (f & (F.SIDEREAL | F.J2000)) f |= F.NONUT;
  return f;
}

// --- observers -------------------------------------------------------------

function topocentricOffset(tt: number): StateVector {
  const topo = state.topo ?? { lon: 0, lat: 0, alt: 0 };
  const time = AE.AstroTime.FromTerrestrialTime(tt - J2000);
  const s = AE.ObserverState(time, new AE.Observer(topo.lat, topo.lon, topo.alt), false);
  return { pos: [s.x, s.y, s.z], vel: [s.vx, s.vy, s.vz] };
}

/** Set while computing a planet-centric position (swe_calc_pctr). */
let centerBody: EngineBody | null = null;

/** Observer state (barycentric) for the given flags. Exported for fixed stars. */
export function observerState(tt: number, flags: number): StateVector {
  return observer(tt, flags);
}

/** Set while computing a body from an outside source (fixed stars). */
let customSource: ((tt: number, flags: number) => Vec3) | null = null;

/**
 * Run the swe_calc output pipeline (frames, sidereal, polar or xyz, speeds,
 * radians) on an apparent ICRS vector supplied by `source`.
 */
export function calcCustomTT(tt: number, iflag: number, source: (tt: number, flags: number) => Vec3): CalcResult {
  customSource = source;
  try {
    return calcTT(tt, BODY.SUN, iflag);
  } finally {
    customSource = null;
  }
}

function observer(tt: number, flags: number): StateVector {
  const engine = getEngine();
  if (centerBody) {
    if (centerBody === 'Moon') {
      const e = engine.barycentric('Earth', tt), m = engine.geocentricMoon(tt);
      return { pos: add(e.pos, m.pos), vel: add(e.vel, m.vel) };
    }
    return engine.barycentric(centerBody, tt);
  }
  if (flags & F.BARYCTR) return { pos: [0, 0, 0], vel: [0, 0, 0] };
  if (flags & F.HELCTR) return engine.barycentric('Sun', tt);
  const earth = engine.barycentric('Earth', tt);
  if (flags & F.TOPOCTR) {
    const o = topocentricOffset(tt);
    return { pos: add(earth.pos, o.pos), vel: add(earth.vel, o.vel) };
  }
  return earth;
}

function baryState(body: EngineBody, tt: number): StateVector {
  const engine = getEngine();
  if (body === 'Moon') {
    const e = engine.barycentric('Earth', tt), m = engine.geocentricMoon(tt);
    return { pos: add(e.pos, m.pos), vel: add(e.vel, m.vel) };
  }
  return engine.barycentric(body, tt);
}

// --- planets ---------------------------------------------------------------

/** Apparent (or geometric) observer-to-body vector in the ICRS, AU. */
function planetIcrs(body: EngineBody, tt: number, flags: number): Vec3 {
  return apparentIcrs(baryState(body, tt), body === 'Sun', tt, flags);
}

/**
 * Apparent (or geometric) observer-to-body vector for a body whose
 * barycentric state at tt is known. Light time is solved by moving the body
 * back along its velocity: over a light time of at most a few hours the
 * curvature of any orbit changes the result by far less than 0.001".
 */
function apparentIcrs(state: StateVector, isSun: boolean, tt: number, flags: number): Vec3 {
  const obs = observer(tt, flags);
  const geometricOnly = (flags & F.TRUEPOS) !== 0;
  const posAt = (t: number): Vec3 => add(state.pos, scale(state.vel, t - tt));
  const { pos } = geometricOnly ? { pos: state.pos } : lightTime(posAt, obs.pos, tt);
  const rel = sub(pos, obs.pos);
  const dist = norm(rel);
  if (dist === 0) return [0, 0, 0];
  let p = scale(rel, 1 / dist);
  if (!(flags & F.NOGDEFL) && !isSun) {
    const engine = getEngine();
    const tau = dist / 173.1446326742403;
    const sunThen = engine.barycentric('Sun', tt - tau).pos;
    const sunNow = engine.barycentric('Sun', tt).pos;
    p = deflect(p, sub(pos, sunThen), sub(obs.pos, sunNow));
  }
  if (!(flags & F.NOABERR)) p = aberrate(p, obs.vel);
  return scale(p, dist);
}

// --- lunar nodes and apogees -------------------------------------------------

const MOON_A_KM = 384400;
const MOON_E = 0.054900489;
const MOON_I = 5.1453964 * DEG;
/** GM of Earth + Moon, AU^3/day^2. */
const MU_EM = (398600.4418 + 4902.800066) * 86400 * 86400 / (KM_PER_AU ** 3);

function centuries(tt: number) { return (tt - J2000) / 36525; }

/** Mean longitude of the ascending node (mean equinox of date), degrees. */
export function meanNodeLon(tt: number): number {
  const t = centuries(tt);
  return degnorm(125.0445479 + t * (-1934.1362891 + t * (0.0020754 + t * (1 / 467441 + t * (-1 / 60616000)))));
}

/** Mean longitude of the lunar perigee, degrees. */
function meanPerigeeLon(tt: number): number {
  const t = centuries(tt);
  return degnorm(83.3532465 + t * (4069.0137287 + t * (-0.01032 + t * (-1 / 80053 + t * (1 / 18999000)))));
}

/** Vector on the mean ecliptic of date to ICRS. */
function meanEclipticOfDateToIcrs(v: Vec3, tt: number): Vec3 {
  return equatorOfDateToIcrs(eclToEqu(v, meanObliquity(tt)), tt, { noNutation: true });
}

function meanNodeIcrs(tt: number): Vec3 {
  return meanEclipticOfDateToIcrs(fromPolar(meanNodeLon(tt) * DEG, 0, MOON_A_KM / KM_PER_AU), tt);
}

/** Mean apogee on the mean ecliptic of date: [lon rad, lat rad, dist AU]. */
function meanApogeePolar(tt: number): Vec3 {
  const node = meanNodeLon(tt) * DEG;
  const u = (meanPerigeeLon(tt) + 180) * DEG - node;
  const lon = node + Math.atan2(Math.cos(MOON_I) * Math.sin(u), Math.cos(u));
  const lat = Math.asin(Math.sin(MOON_I) * Math.sin(u));
  return [lon, lat, MOON_A_KM * (1 + MOON_E) / KM_PER_AU];
}

function meanApogeeIcrs(tt: number): Vec3 {
  const [lon, lat, r] = meanApogeePolar(tt);
  return meanEclipticOfDateToIcrs(fromPolar(lon, lat, r), tt);
}

/** Interpolated ("natural") apogee or perigee: mean apogee plus a periodic series. */
function interpApsisIcrs(tt: number, ipl: 21 | 22): Vec3 {
  const t = (tt - J2000) / 36525;
  const D = (297.8501921 + 445267.1114034 * t) * DEG, M = (357.5291092 + 35999.0502909 * t) * DEG;
  const Mp = (134.9633964 + 477198.8675055 * t) * DEG, Fa = (93.272095 + 483202.0175233 * t) * DEG;
  const sum = ({ args, coef }: Series) => {
    let v = coef[0]![0]!;
    for (let i = 0; i < args.length; i++) {
      const a = args[i]!, c = coef[i + 1]!;
      const x = a[0]! * D + a[1]! * M + a[2]! * Mp + a[3]! * Fa;
      v += c[0]! * Math.sin(x) + c[1]! * Math.cos(x);
    }
    return v;
  };
  const s = APSIDES[ipl];
  const [lon, , r] = meanApogeePolar(tt);
  const l = lon + (ipl === 22 ? Math.PI : 0) + sum(s.lon) * ARCSEC_RAD;
  const plane = Math.asin(Math.sin(MOON_I) * Math.sin(l - meanNodeLon(tt) * DEG));
  return meanEclipticOfDateToIcrs(fromPolar(l, plane + sum(s.lat) * ARCSEC_RAD, r + sum(s.dist) * 1e-6), tt);
}

const ARCSEC_RAD = Math.PI / 648000;

/**
 * Geocentric Moon state rotated onto the ecliptic of date. The osculating node
 * and apogee are always defined on the ecliptic of date; J2000 output then
 * precesses the resulting point, as sweph does.
 */
function moonEclipticState(tt: number, flags: number): { r: Vec3; v: Vec3; toIcrs: (x: Vec3) => Vec3 } {
  const m = getEngine().geocentricMoon(tt);
  const opt = { noNutation: (flags & F.NONUT) !== 0 };
  const eps = frameObliquity(tt, opt);
  const rot = (x: Vec3) => equToEcl(icrsToEquatorOfDate(x, tt, opt), eps);
  return {
    r: rot(m.pos),
    v: rot(m.vel),
    toIcrs: (x: Vec3) => equatorOfDateToIcrs(eclToEqu(x, eps), tt, opt),
  };
}

function trueNodeIcrs(tt: number, flags: number): Vec3 {
  const { r, v, toIcrs } = moonEclipticState(tt, flags);
  const h = cross(r, v);
  const lon = Math.atan2(h[0], -h[1]);
  // Distance of the osculating orbit at the node.
  const { p, ecc, argPeri } = oscElements(r, v);
  const nodeDist = p / (1 + ecc * Math.cos(-argPeri));
  return toIcrs(fromPolar(lon, 0, nodeDist));
}

function oscElements(r: Vec3, v: Vec3) {
  const h = cross(r, v);
  const rm = norm(r);
  const ev = sub(scale(cross(v, h), 1 / MU_EM), scale(r, 1 / rm));
  const ecc = norm(ev);
  const p = dot(h, h) / MU_EM;
  const nodeDir: Vec3 = [-h[1], h[0], 0];
  const nn = norm(nodeDir);
  let argPeri = Math.acos(Math.max(-1, Math.min(1, dot(nodeDir, ev) / (nn * ecc))));
  if (ev[2] < 0) argPeri = 2 * Math.PI - argPeri;
  return { ev, ecc, p, argPeri };
}

function oscuApogeeIcrs(tt: number, flags: number): Vec3 {
  const { r, v, toIcrs } = moonEclipticState(tt, flags);
  const { ev, ecc, p } = oscElements(r, v);
  const a = p / (1 - ecc * ecc);
  return toIcrs(scale(unit(ev), -a * (1 + ecc)));
}

// --- output ------------------------------------------------------------------

/** ICRS vector of a body as the flags ask (apparent, geometric, centre). */
function bodyIcrs(tt: number, ipl: number, flags: number): Vec3 {
  if (customSource) return customSource(tt, flags);
  const planet = PLANET[ipl];
  if (planet) {
    if (centerBody) {
      if (planet === centerBody) return [0, 0, 0];
    } else if ((ipl === BODY.EARTH && !(flags & (F.HELCTR | F.BARYCTR))) ||
        (ipl === BODY.SUN && (flags & F.HELCTR))) return [0, 0, 0];
    return planetIcrs(planet, tt, flags);
  }
  if (ipl === BODY.MEAN_NODE) return meanNodeIcrs(tt);
  if (ipl === BODY.MEAN_APOG) return meanApogeeIcrs(tt);
  if (ipl === BODY.TRUE_NODE) return trueNodeIcrs(tt, flags);
  if (ipl === BODY.OSCU_APOG) return oscuApogeeIcrs(tt, flags);
  if (ipl === BODY.INTP_APOG || ipl === BODY.INTP_PERG) return interpApsisIcrs(tt, ipl);
  if (isFictitious(ipl)) {
    const engine = getEngine();
    const sun = engine.barycentric('Sun', tt);
    // Velocity by a short difference of the two-body orbit.
    const a = fictitiousHelio(ipl, tt - 0.01), b = fictitiousHelio(ipl, tt + 0.01);
    const vel = add(sun.vel, scale(sub(b, a), 1 / 0.02));
    return apparentIcrs({ pos: add(sun.pos, fictitiousHelio(ipl, tt)), vel }, false, tt, flags);
  }
  throw new CalcError(unsupportedMessage(ipl));
}

/** Ecliptic (or equatorial) output frame vector for a body, before sidereal. */
function bodyFrameVector(tt: number, ipl: number, flags: number): Vec3 {
  const icrs = bodyIcrs(tt, ipl, flags);
  const opt = { j2000: (flags & F.J2000) !== 0, noNutation: (flags & F.NONUT) !== 0, icrs: (flags & F.ICRS) !== 0 };
  const eq = icrsToEquatorOfDate(icrs, tt, opt);
  if (flags & F.EQUATORIAL) return eq;
  return equToEcl(eq, frameObliquity(tt, opt));
}

function unsupportedMessage(ipl: number): string {
  const fict = (n: number) => `error no elements for fictitious body no ${String(n - 40).padStart(7)}`;
  // Messages follow sweph's wording for a missing data file, without a path.
  if (ipl >= 15 && ipl <= 20) return "SwissEph file 'seas_18.se1' not found (open-ephemeris: asteroids need an engine with asteroid data)";
  if (ipl >= 40 && ipl < 1000) return fict(ipl);
  if (ipl >= 9000 && ipl < 10000) return `SwissEph file 'sepm${ipl}.se1' not found (open-ephemeris: planetary moons are not supported)`;
  if (ipl >= 10000) {
    const n = ipl - 10000;
    const file = `se${String(n).padStart(5, '0')}${n < 100000 ? 's' : ''}.se1`;
    return `SwissEph file '${file}' not found (open-ephemeris: asteroids need an engine with asteroid data)`;
  }
  return `illegal planet number ${ipl}.`;
}

/** Polar output [lon, lat, dist] in degrees and AU, with sidereal applied. */
function polarAt(tt: number, ipl: number, flags: number): Vec3 {
  if ((flags & F.SIDEREAL) && !(flags & F.EQUATORIAL) && (state.sid.bits & SE_SIDBIT_ECL_T0)) {
    // Sidereal positions measured on the ecliptic of the ayanamsa's epoch.
    const ep = siderealEpoch(tt);
    if (ep) {
      const icrs = bodyIcrs(tt, ipl, flags);
      const e = equToEcl(icrsToEquatorOfDate(icrs, ep.t0, { noNutation: true }), meanObliquity(ep.t0));
      const [lon, lat, r] = toPolar(e);
      return [degnorm(lon * RAD - ep.ayaT0), lat * RAD, r];
    }
  }
  const v = bodyFrameVector(tt, ipl, flags);
  const [lon, lat, r] = toPolar(v);
  let l = lon * RAD;
  if ((flags & F.SIDEREAL) && !(flags & F.EQUATORIAL)) l = degnorm(l - ayanamsaMean(tt));
  return [l, lat * RAD, r];
}

function cartesianAt(tt: number, ipl: number, flags: number): Vec3 {
  const [l, b, r] = polarAt(tt, ipl, flags);
  return fromPolar(l * DEG, b * DEG, r);
}

const SPEED_STEP = 1e-3;

function wrapDiff(a: number, b: number): number {
  let d = a - b;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/** swe_calc on TT. Throws CalcError for unsupported bodies. */
export function calcTT(tt: number, ipl: number, iflag: number): CalcResult {
  const flags = normaliseFlags(iflag);
  if (ipl === BODY.ECL_NUT) {
    const { dpsi, deps } = nutation(tt);
    return { flag: flags, error: '', data: [trueObliquity(tt) * RAD, meanObliquity(tt) * RAD, dpsi * RAD, deps * RAD, 0, 0] };
  }
  const xyz = (flags & F.XYZ) !== 0;
  const at = xyz ? cartesianAt : polarAt;
  // sweph quirk: the osculating node and apogee ignore J2000 when sidereal.
  let work = flags;
  if ((ipl === BODY.TRUE_NODE || ipl === BODY.OSCU_APOG) && (flags & F.SIDEREAL)) work &= ~F.J2000;
  const x = at(tt, ipl, work);
  const out: Six = [x[0], x[1], x[2], 0, 0, 0];
  if (flags & F.SPEED) {
    const h = SPEED_STEP;
    const a = at(tt - h, ipl, work), b = at(tt + h, ipl, work);
    out[3] = xyz ? (b[0] - a[0]) / (2 * h) : wrapDiff(b[0], a[0]) / (2 * h);
    out[4] = (b[1] - a[1]) / (2 * h);
    out[5] = (b[2] - a[2]) / (2 * h);
  }
  if ((flags & F.RADIANS) && !xyz) {
    out[0] *= DEG; out[1] *= DEG; out[3] *= DEG; out[4] *= DEG;
  }
  return { flag: flags, error: '', data: out };
}

/** Bodies computed without an observer: lunar nodes and apogees ignore SEFLG_TOPOCTR. */
const NO_OBSERVER = new Set([10, 11, 12, 13, 21, 22]);

export function calcSafe(tt: number, ipl: number, iflag: number): CalcResult {
  // As in sweph, a topocentric request needs set_topo first.
  if ((iflag & F.TOPOCTR) && !state.topo && !NO_OBSERVER.has(ipl)) {
    return { flag: -1, error: 'geographic position has not been set', data: [...ZERO6] };
  }
  try {
    return calcTT(tt, ipl, iflag);
  } catch (e) {
    if (e instanceof CalcError) return { flag: -1, error: e.message, data: [...ZERO6] };
    throw e;
  }
}

/** swe_calc_pctr: position of ipl as seen from the centre of planet iplctr. */
export function calcPctrSafe(tt: number, ipl: number, iplctr: number, iflag: number): CalcResult {
  const ctr = PLANET[iplctr];
  if (!ctr) return { flag: -1, error: `illegal center planet number ${iplctr}.`, data: [...ZERO6] };
  if (!PLANET[ipl]) return { flag: -1, error: `illegal planet number ${ipl}.`, data: [...ZERO6] };
  centerBody = ctr;
  try {
    // Light deflection by the Sun is not applied for other centres, but the
    // flag is not reported back.
    const r = calcSafe(tt, ipl, (iflag | F.NOGDEFL) & ~(F.HELCTR | F.BARYCTR | F.TOPOCTR));
    if (r.flag > 0 && !(iflag & F.NOGDEFL)) r.flag &= ~F.NOGDEFL;
    return r;
  } finally {
    centerBody = null;
  }
}
