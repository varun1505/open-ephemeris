/**
 * Nodes and apsides (swe_nod_aps).
 *
 * Planets: points of the heliocentric orbit, either from mean elements
 * (Simon et al. 1994, as tabulated in Meeus, "Astronomical Algorithms",
 * table 31.A, mean equinox of date) or from the osculating orbit of the
 * moment. Apsides are physical points in space, so the osculating orbit is
 * computed in the inertial J2000 frame; nodes are where that orbit crosses
 * the ecliptic of date. The points are then seen from the Earth (or Sun,
 * barycentre, observer) like any body: with annual aberration, without light
 * time, and rotated to the output frame the flags ask for.
 *
 * Moon: mean node and mean perigee/apogee on the mean lunar orbit, or the
 * osculating geocentric orbit (true node, osculating apogee).
 */

import * as AE from 'astronomy-engine';
import { aberrate } from './apparent.ts';
import { ayanamsaMean } from './ayanamsa.ts';
import { BODY, F, meanNodeLon } from './calc.ts';
import { equatorOfDateToIcrs, frameObliquity, icrsToEquatorOfDate, meanObliquity, nutation } from './frames.ts';
import {
  DEG, J2000, KM_PER_AU, RAD, Vec3, add, cross, degnorm, dot, eclToEqu, equToEcl, fromPolar, norm, scale, sub, toPolar,
} from './math.ts';
import { EARTH_MOON_RATIO, GAUSS_K } from './orbit.ts';
import { getEngine, type EngineBody, type StateVector } from '../engine/index.ts';
import { state } from '../state.ts';

/** First body whose OSCU_BAR orbit is barycentric. */
const BARY_FROM = 5;

export const NODBIT = { MEAN: 1, OSCU: 2, OSCU_BAR: 4, FOPOINT: 256 } as const;

export type Six = [number, number, number, number, number, number];
export interface NodApsData { ascending: Six; descending: Six; perihelion: Six; aphelion: Six }
export interface NodApsResult { flag: number; error: string; data: NodApsData }

export class NodApsError extends Error {}

const ENGINE_BODY: Record<number, EngineBody> = {
  0: 'Earth', 2: 'Mercury', 3: 'Venus', 4: 'Mars', 5: 'Jupiter', 6: 'Saturn', 7: 'Uranus',
  8: 'Neptune', 9: 'Pluto', 14: 'Earth',
};

/** Sun/planet mass ratios (see orbit.ts). */
const MASS_RATIO: Record<number, number> = {
  2: 6030155.79, 3: 408553.842, 4: 3100437.56, 5: 1047.348842, 6: 3497.904009,
  7: 22903.0747, 8: 19412.3280, 9: 6030155.79, 14: 328900.56,
};
const K2 = GAUSS_K * GAUSS_K;

// --- mean planetary elements -------------------------------------------------

type Poly = readonly number[];
interface MeanEl { a: Poly; e: Poly; i: Poly; node: Poly; peri: Poly }

/** Meeus table 31.A: mean equinox of date. Angles in degrees, T in centuries. */
const MEAN: Record<number, MeanEl> = {
  2: {
    a: [0.387098310], e: [0.20563175, 0.000020407, -0.0000000283, -0.00000000018],
    i: [7.004986, 0.0018215, -0.00001810, 0.000000056], node: [48.330893, 1.1861883, 0.00017542, 0.000000215],
    peri: [77.456119, 1.5564776, 0.00029544, 0.000000009],
  },
  3: {
    a: [0.723329820], e: [0.00677192, -0.000047765, 0.0000000981, 0.00000000046],
    i: [3.394662, 0.0010037, -0.00000088, -0.000000007], node: [76.679920, 0.9011206, 0.00040618, -0.000000093],
    peri: [131.563703, 1.4022288, -0.00107618, -0.000005678],
  },
  14: {
    a: [1.000001018], e: [0.01670863, -0.000042037, -0.0000001267, 0.00000000014],
    i: [0], node: [0], peri: [102.937348, 1.7195366, 0.00045688, -0.000000018],
  },
  4: {
    a: [1.523679342], e: [0.09340065, 0.000090484, -0.0000000806, -0.00000000025],
    i: [1.849726, -0.0006011, 0.00001276, -0.000000007], node: [49.558093, 0.7720959, 0.00001557, 0.000002267],
    peri: [336.060234, 1.8410449, 0.00013477, 0.000000536],
  },
  5: {
    a: [5.202603191, 0.0000001913], e: [0.04849485, 0.000163225, -0.0000004714, -0.00000000201],
    i: [1.303267, -0.0054965, 0.00000466, -0.000000002], node: [100.464407, 1.0209774, 0.00040315, 0.000000404],
    peri: [14.331309, 1.6126352, 0.00103042, -0.000004464],
  },
  6: {
    a: [9.554909596, 0.0000021389, -0.000000003], e: [0.05550862, -0.000346641, -0.0000006436, 0.00000000340],
    i: [2.488879, -0.0037362, -0.00001519, 0.000000087], node: [113.665503, 0.8770880, -0.00012176, -0.000002249],
    peri: [93.056787, 1.9637613, 0.00083753, 0.000004928],
  },
  7: {
    a: [19.218446062, -0.0000000372, 0.00000000098], e: [0.04629590, -0.000027293, 0.0000000789, 0.00000000024],
    i: [0.773197, 0.0007744, 0.00003749, -0.000000092], node: [74.005957, 0.5211278, 0.00133947, 0.000018484],
    peri: [173.005291, 1.4863790, 0.00021406, 0.000000434],
  },
  8: {
    a: [30.110386869, -0.0000001663, 0.00000000069], e: [0.00898809, 0.000006408, 0, -0.0000000008],
    i: [1.769953, -0.0093082, -0.00000708, 0.000000027], node: [131.784057, 1.1022039, 0.00025952, -0.000001637],
    peri: [48.123691, 1.4262957, 0.00038434, 0.000000020],
  },
};

const poly = (c: Poly, t: number) => c.reduceRight((acc, k) => acc * t + k, 0);

/** Orbit described by its focus-centred geometry, any inertial frame. */
interface Orbit {
  /** Unit vectors: towards pericentre, and 90 degrees ahead in the plane. */
  P: Vec3; Q: Vec3;
  /** Orbit pole (unit). */
  W: Vec3;
  a: number; e: number;
}

/** Point of an orbit at true anomaly nu. */
function orbitPoint(o: Orbit, nu: number): Vec3 {
  const r = o.a * (1 - o.e * o.e) / (1 + o.e * Math.cos(nu));
  return add(scale(o.P, r * Math.cos(nu)), scale(o.Q, r * Math.sin(nu)));
}

/** Ascending node, descending node, pericentre, apocentre (or second focus). */
function orbitPoints(o: Orbit, eclPole: Vec3, fopoint: boolean): [Vec3, Vec3, Vec3, Vec3] {
  // Ascending node direction: ecliptic pole x orbit pole.
  let n = cross(eclPole, o.W);
  const nn = norm(n);
  let asc: Vec3 = [0, 0, 0], dsc: Vec3 = [0, 0, 0];
  if (nn > 1e-12) {
    n = scale(n, 1 / nn);
    const nu = Math.atan2(dot(n, o.Q), dot(n, o.P));
    asc = orbitPoint(o, nu);
    dsc = orbitPoint(o, nu + Math.PI);
  }
  const peri = scale(o.P, o.a * (1 - o.e));
  const apo = fopoint ? scale(o.P, -2 * o.a * o.e) : scale(o.P, -o.a * (1 + o.e));
  return [asc, dsc, peri, apo];
}

/** Ecliptic-of-date (mean) vector to ICRS. */
function eclDateToIcrs(v: Vec3, tt: number): Vec3 {
  return equatorOfDateToIcrs(eclToEqu(v, meanObliquity(tt)), tt, { noNutation: true });
}

/** Pole of the mean ecliptic of date, in ICRS. */
function eclipticPole(tt: number): Vec3 {
  return eclDateToIcrs([0, 0, 1], tt);
}

/** Mean orbit (ICRS) of a planet from the Meeus table. */
function meanOrbit(ipl: number, tt: number): Orbit {
  const el = MEAN[ipl]!;
  const t = (tt - J2000) / 36525;
  const a = poly(el.a, t), e = poly(el.e, t), i = poly(el.i, t) * DEG;
  const node = poly(el.node, t) * DEG, peri = poly(el.peri, t) * DEG;
  const w = peri - node;
  // Standard rotation of the perifocal frame into ecliptic coordinates.
  const cO = Math.cos(node), sO = Math.sin(node), ci = Math.cos(i), si = Math.sin(i);
  const cw = Math.cos(w), sw = Math.sin(w);
  const P: Vec3 = [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si];
  const Q: Vec3 = [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si];
  const W: Vec3 = [sO * si, -cO * si, ci];
  return { P: eclDateToIcrs(P, tt), Q: eclDateToIcrs(Q, tt), W: eclDateToIcrs(W, tt), a, e };
}

/** Osculating orbit from a state vector (any inertial frame). */
function oscOrbit(r: Vec3, v: Vec3, mu: number): Orbit {
  const h = cross(r, v);
  const rn = norm(r);
  const a = 1 / (2 / rn - dot(v, v) / mu);
  const ev = sub(scale(cross(v, h), 1 / mu), scale(r, 1 / rn));
  const e = norm(ev);
  const W = scale(h, 1 / norm(h));
  // A circular orbit has no pericentre; use the current position instead.
  const P = e > 1e-14 ? scale(ev, 1 / e) : scale(r, 1 / rn);
  return { P, Q: cross(W, P), W, a, e };
}

function emb(tt: number): StateVector {
  const eng = getEngine();
  const e = eng.barycentric('Earth', tt), m = eng.geocentricMoon(tt);
  const q = 1 / (1 + EARTH_MOON_RATIO);
  return { pos: add(e.pos, scale(m.pos, q)), vel: add(e.vel, scale(m.vel, q)) };
}

/** Planet state (ICRS) about the Sun, or about the barycentre for OSCU_BAR. */
function planetState(ipl: number, tt: number, bary: boolean): { r: Vec3; v: Vec3; mu: number } {
  const eng = getEngine();
  const p = ipl === BODY.EARTH || ipl === BODY.SUN ? emb(tt) : eng.barycentric(ENGINE_BODY[ipl]!, tt);
  const m = ipl === BODY.SUN ? MASS_RATIO[14]! : MASS_RATIO[ipl]!;
  if (bary) {
    // Total mass of the Sun and planets, in solar masses.
    const total = 1 + Object.entries(MASS_RATIO).reduce((s, [k, v]) => s + (k === '9' ? 0 : 1 / v), 0);
    return { r: p.pos, v: p.vel, mu: K2 * total };
  }
  const sun = eng.barycentric('Sun', tt);
  return { r: sub(p.pos, sun.pos), v: sub(p.vel, sun.vel), mu: K2 * (1 + 1 / m) };
}

// --- the Moon ------------------------------------------------------------------

const MOON_A_KM = 384400;
const MOON_E = 0.054900489;
const MOON_I = 5.1453964 * DEG;
const MU_EM = 403503.2487767971 * 86400 * 86400 / KM_PER_AU ** 3;

function meanPerigeeLon(tt: number): number {
  const t = (tt - J2000) / 36525;
  return degnorm(83.3532465 + t * (4069.0137287 + t * (-0.01032 + t * (-1 / 80053 + t * (1 / 18999000)))));
}

/** Mean lunar orbit (ICRS), geocentric. */
function moonMeanOrbit(tt: number): Orbit {
  const node = meanNodeLon(tt) * DEG;
  const w = meanPerigeeLon(tt) * DEG - node;
  const cO = Math.cos(node), sO = Math.sin(node), ci = Math.cos(MOON_I), si = Math.sin(MOON_I);
  const cw = Math.cos(w), sw = Math.sin(w);
  const P: Vec3 = [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si];
  const Q: Vec3 = [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si];
  const W: Vec3 = [sO * si, -cO * si, ci];
  return { P: eclDateToIcrs(P, tt), Q: eclDateToIcrs(Q, tt), W: eclDateToIcrs(W, tt), a: MOON_A_KM / KM_PER_AU, e: MOON_E };
}

// --- observer and output ---------------------------------------------------------

function topoOffset(tt: number): StateVector {
  const topo = state.topo!;
  const time = AE.AstroTime.FromTerrestrialTime(tt - J2000);
  const s = AE.ObserverState(time, new AE.Observer(topo.lat, topo.lon, topo.alt), false);
  return { pos: [s.x, s.y, s.z], vel: [s.vx, s.vy, s.vz] };
}

/** Observer, barycentric ICRS. */
function observer(tt: number, flags: number): StateVector {
  const eng = getEngine();
  if (flags & F.BARYCTR) return { pos: [0, 0, 0], vel: [0, 0, 0] };
  if (flags & F.HELCTR) return eng.barycentric('Sun', tt);
  const earth = eng.barycentric('Earth', tt);
  if (flags & F.TOPOCTR) {
    const o = topoOffset(tt);
    return { pos: add(earth.pos, o.pos), vel: add(earth.vel, o.vel) };
  }
  return earth;
}

/** Barycentric ICRS position of each of the four points at tt. */
function pointsAt(tt: number, ipl: number, method: number, flags: number): Vec3[] {
  const eng = getEngine();
  // Mean unless an osculating bit is asked for (FOPOINT alone means mean).
  const mean = (method & NODBIT.MEAN) !== 0 || (method & ~NODBIT.FOPOINT) === 0;
  const fopoint = (method & NODBIT.FOPOINT) !== 0;
  const pole = eclipticPole(tt);
  if (ipl === BODY.MOON) {
    const earth = eng.barycentric('Earth', tt);
    let orbit: Orbit;
    if (mean) orbit = moonMeanOrbit(tt);
    else {
      const m = eng.geocentricMoon(tt);
      // The osculating lunar orbit lives in the output frame of the flags,
      // as for the true node in swe_calc: rotate the state first.
      orbit = oscOrbit(m.pos, m.vel, MU_EM);
    }
    // The mean apogee and perigee use the mean orbit's distances.
    return orbitPoints(orbit, pole, fopoint).map((p) => add(earth.pos, p));
  }
  // Barycentric ellipses only for the outer planets; others stay heliocentric.
  const bary = !mean && (method & NODBIT.OSCU_BAR) !== 0 && ipl >= BARY_FROM && ipl <= BODY.PLUTO;
  const useMean = mean && MEAN[ipl === BODY.SUN ? 14 : ipl] !== undefined;
  const orbit = useMean
    ? meanOrbit(ipl === BODY.SUN ? 14 : ipl, tt)
    : (() => { const s = planetState(ipl, tt, bary); return oscOrbit(s.r, s.v, s.mu); })();
  const centre = bary ? [0, 0, 0] as Vec3 : eng.barycentric('Sun', tt).pos;
  const pts = orbitPoints(orbit, pole, fopoint);
  // The Earth's orbit has no nodes on the ecliptic.
  const noNodes = ipl === BODY.EARTH || ipl === BODY.SUN;
  // Seen from the Earth, the Sun's apsides are the Earth's turned around:
  // perigee of the Sun lies opposite the Earth's perihelion.
  const sunGeo = ipl === BODY.SUN && !(flags & (F.HELCTR | F.BARYCTR));
  const earth = sunGeo ? eng.barycentric('Earth', tt).pos : centre;
  return pts.map((p, k) => (noNodes && k < 2 ? null : sunGeo ? sub(earth, p) : add(centre, p))) as Vec3[];
}

/** Output coordinates (polar or cartesian) of a barycentric point. */
function output(p: Vec3 | null, tt: number, flags: number, noAberr: boolean): Vec3 {
  if (!p) return [0, 0, 0];
  const obs = observer(tt, flags);
  let v = sub(p, obs.pos);
  // Lunar points (and the Sun's apsides) get no aberration, as for the
  // nodes and apogees of swe_calc.
  const apparent = !noAberr && !(flags & (F.TRUEPOS | F.NOABERR | F.HELCTR | F.BARYCTR));
  if (apparent) {
    const d = norm(v);
    v = scale(aberrate(scale(v, 1 / d), obs.vel), d);
  }
  // The sidereal zodiac is taken from the true ecliptic of date here
  // (swe_calc drops nutation for it; nod_aps does not).
  const opt = { j2000: (flags & F.J2000) !== 0, noNutation: (flags & (F.NONUT | F.J2000)) !== 0 };
  const eq = icrsToEquatorOfDate(v, tt, opt);
  let out = (flags & F.EQUATORIAL) ? eq : equToEcl(eq, frameObliquity(tt, opt));
  // Quirk copied from sweph: with J2000 but without NONUT, the ecliptic
  // longitude still gets the nutation in longitude of the date added.
  if ((flags & F.J2000) && !(flags & (F.NONUT | F.EQUATORIAL))) {
    const [l, b, r] = toPolar(out);
    out = fromPolar(l + nutation(tt).dpsi, b, r);
  }
  const [lon, lat, r] = toPolar(out);
  let l = lon * RAD;
  if ((flags & F.SIDEREAL) && !(flags & F.EQUATORIAL)) l = degnorm(l - ayanamsaMean(tt));
  if (flags & F.XYZ) return fromPolar(l * DEG, lat, r);
  return [l, lat * RAD, r];
}

const STEP = 1e-3;

function wrap(d: number): number {
  if (d > 180) return d - 360;
  if (d < -180) return d + 360;
  return d;
}

export function nodApsTT(tt: number, ipl: number, iflag: number, method: number): NodApsResult {
  const zero = (): Six => [0, 0, 0, 0, 0, 0];
  const fail = (error: string): NodApsResult => ({
    flag: -1, error, data: { ascending: zero(), descending: zero(), perihelion: zero(), aphelion: zero() },
  });
  if (ipl !== BODY.MOON && ENGINE_BODY[ipl] === undefined) {
    if ((ipl >= 15 && ipl <= 20) || ipl >= 10000) return fail(`open-ephemeris: body ${ipl} (asteroid) needs an engine with asteroid data`);
    return fail(`nodes/apsides for planet ${String(ipl).padStart(5)} are not implemented`);
  }
  if ((iflag & F.TOPOCTR) && !state.topo) return fail('geographic position has not been set');
  const flags = iflag;
  const xyz = (flags & F.XYZ) !== 0;
  const at = (t: number) => pointsAt(t, ipl, method, flags).map((p) => output(p, t, flags, ipl === BODY.MOON || ipl === BODY.SUN));
  const x = at(tt);
  const res = x.map((v) => [v[0], v[1], v[2], 0, 0, 0] as Six);
  if (flags & (F.SPEED | F.SPEED3)) {
    const a = at(tt - STEP), b = at(tt + STEP);
    for (let k = 0; k < 4; k++) {
      if (x[k]![2] === 0 && !xyz) continue;
      const r = res[k]!;
      r[3] = (xyz ? b[k]![0] - a[k]![0] : wrap(b[k]![0] - a[k]![0])) / (2 * STEP);
      r[4] = (b[k]![1] - a[k]![1]) / (2 * STEP);
      r[5] = (b[k]![2] - a[k]![2]) / (2 * STEP);
      // Quirk copied from sweph: for the apsides, the latitude "speed" slot
      // holds the latitude one day later instead of the daily change.
      if (k >= 2 && !xyz) r[4] = r[1] + r[4];
    }
  }
  if ((flags & F.RADIANS) && !xyz) {
    for (const r of res) { r[0] *= DEG; r[1] *= DEG; r[3] *= DEG; r[4] *= DEG; }
  }
  return { flag: 0, error: '', data: { ascending: res[0]!, descending: res[1]!, perihelion: res[2]!, aphelion: res[3]! } };
}
