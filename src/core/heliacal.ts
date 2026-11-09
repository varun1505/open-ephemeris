/**
 * Heliacal events (swe_heliacal_ut, swe_heliacal_pheno_ut) and the limiting
 * visual magnitude (swe_vis_limit_mag).
 *
 * The photometric model is in heliacal-vis.ts (Schaefer 1993). This file
 * places the object, Sun and Moon in the observer's sky and searches for the
 * first or last day on which the object can be seen in twilight.
 *
 * Search, in short: find the conjunction with the Sun that the event belongs
 * to, then step day by day away from it (first visibility) or towards it
 * (last visibility). On each day, scan the morning or evening twilight and
 * test whether the object is brighter than the limiting magnitude.
 *
 * Known gaps compared with sweph (documented, not hidden):
 * - The arcus-visionis methods (SE_HELFLAG_AV and its kinds) are not
 *   implemented; those flags fall back to the default (VR) method and return
 *   only the start time, as sweph does.
 * - Acronychal events (types 5 and 6) are reported as "not provided", which
 *   is also what sweph does for planets and stars without the AV method.
 * - Optical aids (SE_HELFLAG_OPTICAL_PARAMS) follow Schaefer's correction
 *   factors but were not tuned against sweph.
 * - Meteorological range (datm[3] >= 1) is converted to an extinction
 *   coefficient with a fitted rule; negative datm[3] is treated as unknown
 *   and the coefficient is computed from the other parameters.
 */

import { calcSafe, F } from './calc.ts';
import { phenoTT } from './pheno.ts';
import { utToTt } from './time.ts';
import { revjul } from './time.ts';
import { airmass, extinction, limitingMagnitude, skyBrightness, type Atmosphere, type Observer } from './heliacal-vis.ts';
import { azalt, fixstar2_mag, fixstar2_ut, rise_trans } from '../api/horizon.ts';
import { state } from '../state.ts';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export const HEL = {
  MORNING_FIRST: 1, EVENING_LAST: 2, EVENING_FIRST: 3, MORNING_LAST: 4,
  ACRONYCHAL_RISING: 5, ACRONYCHAL_SETTING: 6,
  LONG_SEARCH: 128, HIGH_PRECISION: 256, OPTICAL_PARAMS: 512, NO_DETAILS: 1024,
  SEARCH_1_PERIOD: 2048, VISLIM_DARK: 4096, VISLIM_NOMOON: 8192, VISLIM_PHOTOPIC: 16384,
  VISLIM_SCOTOPIC: 32768, AV: 65536,
} as const;

type Geo = number[];

// --- objects -----------------------------------------------------------------------

interface Target {
  /** Body number, or -1 for a fixed star. */
  ipl: number;
  star: string;
  /** Name used in sweph's messages. */
  label: string;
  kind: 'sun' | 'moon' | 'inner' | 'outer' | 'star';
}

const PLANETS: Record<string, [number, string, Target['kind']]> = {
  sun: [0, 'Sun', 'sun'], moon: [1, 'moon', 'moon'], mercury: [2, 'Mercury', 'inner'], venus: [3, 'Venus', 'inner'],
  mars: [4, 'Mars', 'outer'], jupiter: [5, 'Jupiter', 'outer'], saturn: [6, 'Saturn', 'outer'],
  uranus: [7, 'Uranus', 'outer'], neptune: [8, 'Neptune', 'outer'],
};

class HelError extends Error {
  constructor(message: string, readonly code = -1) { super(message); }
}

function resolveTarget(name: string, tjd: number): Target {
  const key = name.trim().toLowerCase();
  const p = PLANETS[key];
  if (p) return { ipl: p[0], star: '', label: p[1], kind: p[2] };
  const r = fixstar2_ut(name, tjd, F.SWIEPH);
  if (r.flag < 0) throw new HelError(`star ${name} not found`);
  return { ipl: -1, star: name, label: name, kind: 'star' };
}

// --- observing conditions -----------------------------------------------------------

/** Defaults for missing atmosphere values, as the Swiss Ephemeris documents them. */
function atmosphere(datm: number[], height: number): Atmosphere {
  let [press, temp, rh, vr] = [datm[0] ?? 0, datm[1] ?? 0, datm[2] ?? 0, datm[3] ?? 0];
  if (press <= 0) press = 1013.25 * (1 - 0.0065 * height / 288) ** 5.255;
  if (rh <= 0) rh = 40;
  return { press, temp, rh, vr };
}

function observer(dobs: number[], helflag: number): Observer {
  const optical = (helflag & HEL.OPTICAL_PARAMS) !== 0;
  return {
    age: dobs[0] && dobs[0] > 0 ? dobs[0] : 36,
    snellen: dobs[1] && dobs[1] > 0 ? dobs[1] : 1,
    binocular: optical ? (dobs[2] ?? 1) !== 0 : true,
    mag: optical && dobs[3] ? dobs[3] : 1,
    aperture: optical && dobs[4] ? dobs[4] : 0,
    trans: optical && dobs[5] ? dobs[5] : 1,
  };
}

/** Extinction coefficient (per air mass) for the date and conditions. */
function ktot(ut: number, geo: Geo, atm: Atmosphere, scotopic: boolean): number {
  if (atm.vr > 0 && atm.vr < 1) return atm.vr;
  const d = revjul(ut, 1);
  const k = extinction(geo[2] ?? 0, geo[1]!, d.month, Math.floor(d.day), atm, scotopic);
  if (atm.vr >= 1) {
    // Meteorological range in km replaces the aerosol term (fitted rule).
    return k.r + k.o + k.w + 15.9 / atm.vr - 0.012;
  }
  return k.total;
}

// --- positions ------------------------------------------------------------------------

interface Sky {
  altO: number; aziO: number; appAltO: number; geoAltO: number;
  altS: number; aziS: number; altM: number; aziM: number;
  /** Ecliptic longitudes (for ARCL). */
  lonO: number; lonS: number;
}

/** Apparent topocentric RA/Dec of the object, Sun or Moon. */
function radec(ut: number, ipl: number, star: string, topo: boolean): [number, number, number] {
  const fl = F.SWIEPH | F.EQUATORIAL | (topo ? F.TOPOCTR : 0);
  if (ipl < 0) {
    const r = fixstar2_ut(star, ut, fl);
    return [r.data[0], r.data[1], r.data[2]];
  }
  const r = calcSafe(utToTt(ut), ipl, fl);
  return [r.data[0], r.data[1], r.data[2]];
}

function eclLon(ut: number, ipl: number, star: string): number {
  if (ipl < 0) return fixstar2_ut(star, ut, F.SWIEPH).data[0];
  return calcSafe(utToTt(ut), ipl, F.SWIEPH).data[0];
}

/** Horizontal coordinates: [azimuth from north, true altitude]. */
function horizon(ut: number, geo: Geo, atm: Atmosphere, x: [number, number, number]): [number, number, number] {
  const [az, alt, app] = azalt(ut, 1, geo as [number, number, number], atm.press, atm.temp, x);
  return [(az + 180) % 360, alt, app];
}

function withTopo<T>(geo: Geo, f: () => T): T {
  const saved = state.topo;
  state.topo = { lon: geo[0]!, lat: geo[1]!, alt: geo[2] ?? 0 };
  try { return f(); } finally { state.topo = saved; }
}

function sky(ut: number, geo: Geo, atm: Atmosphere, t: Target, withLon = false): Sky {
  return withTopo(geo, () => {
    const o = horizon(ut, geo, atm, radec(ut, t.ipl, t.star, true));
    const og = withLon ? horizon(ut, geo, atm, radec(ut, t.ipl, t.star, false)) : o;
    const s = horizon(ut, geo, atm, radec(ut, 0, '', true));
    const m = t.ipl === 1 ? o : horizon(ut, geo, atm, radec(ut, 1, '', true));
    return {
      aziO: o[0], altO: o[1], appAltO: o[2], geoAltO: og[1], aziS: s[0], altS: s[1], aziM: m[0], altM: m[1],
      lonO: withLon ? eclLon(ut, t.ipl, t.star) : 0, lonS: withLon ? eclLon(ut, 0, '') : 0,
    };
  });
}

function separation(alt1: number, az1: number, alt2: number, az2: number): number {
  const c = Math.sin(alt1 * DEG) * Math.sin(alt2 * DEG) + Math.cos(alt1 * DEG) * Math.cos(alt2 * DEG) * Math.cos((az1 - az2) * DEG);
  return Math.acos(Math.max(-1, Math.min(1, c))) * RAD;
}

function magnitude(ut: number, t: Target): number {
  if (t.ipl < 0) return fixstar2_mag(t.star).data;
  return phenoTT(utToTt(ut), t.ipl, F.SWIEPH).data[4];
}

/** B-V colour used for the scotopic colour correction. */
function colour(t: Target): number {
  return t.kind === 'star' ? 0.0 : 0.8;
}

// --- visibility -----------------------------------------------------------------------

export interface Visibility {
  lim: number; mag: number; scotopic: boolean; k: number; sky: Sky;
}

interface Ctx { geo: Geo; atm: Atmosphere; obs: Observer; t: Target; helflag: number; magCache?: { day: number; mag: number; moonPhase: number } }

function dayMagnitude(ctx: Ctx, ut: number): { mag: number; moonPhase: number } {
  const day = Math.floor(ut * 4) / 4;
  if (!ctx.magCache || ctx.magCache.day !== day) {
    ctx.magCache = { day, mag: magnitude(ut, ctx.t), moonPhase: phenoTT(utToTt(ut), 1, F.SWIEPH).data[0] };
  }
  return ctx.magCache;
}

export function visibility(ctx: Ctx, ut: number, skyPos?: Sky): Visibility {
  const sk = skyPos ?? sky(ut, ctx.geo, ctx.atm, ctx.t);
  const { mag, moonPhase } = dayMagnitude(ctx, ut);
  const dark = (ctx.helflag & HEL.VISLIM_DARK) !== 0;
  // DARK puts both the Sun and the Moon below the horizon.
  const noMoon = (ctx.helflag & (HEL.VISLIM_NOMOON | HEL.VISLIM_DARK)) !== 0 || ctx.t.ipl === 1;
  let scotopic = false;
  let res = { mag: -100, scotopic: false };
  let k = 0;
  for (let i = 0; i < 2; i++) {
    k = ktot(ut, ctx.geo, ctx.atm, scotopic);
    const b = skyBrightness({
      altO: sk.altO, altS: dark ? -90 : sk.altS, altM: noMoon ? -90 : sk.altM,
      rhoS: separation(sk.altO, sk.aziO, sk.altS, sk.aziS), rhoM: separation(sk.altO, sk.aziO, sk.altM, sk.aziM),
      moonPhase, k, year: 2000, dark, noMoon,
    });
    res = limitingMagnitude(b, k, airmass(90 - sk.altO), ctx.obs, colour(ctx.t));
    if (ctx.helflag & HEL.VISLIM_PHOTOPIC) { if (!res.scotopic) break; }
    if (res.scotopic === scotopic) break;
    scotopic = res.scotopic;
  }
  return { lim: res.mag, mag, scotopic: res.scotopic, k, sky: sk };
}

// --- public: vis_limit_mag ---------------------------------------------------------------

export interface VisLimitResult { flag: number; error: string; data: [number, number, number, number, number, number, number, number] }

export function visLimitMag(
  ut: number, dgeo: number[], datm: number[], dobs: number[], name: string, helflag: number,
): VisLimitResult {
  const zero: VisLimitResult['data'] = [0, 0, 0, 0, 0, 0, 0, 0];
  let t: Target;
  try { t = resolveTarget(name, ut); } catch (e) {
    return { flag: -1, error: (e as Error).message, data: zero };
  }
  const atm = atmosphere(datm, dgeo[2] ?? 0);
  const ctx: Ctx = { geo: dgeo, atm, obs: observer(dobs, helflag), t, helflag };
  const sk = sky(ut, dgeo, atm, t);
  if (sk.altO < 0) {
    return { flag: -2, error: 'object is below local horizon', data: [-100, 0, 0, 0, 0, 0, 0, 0] };
  }
  const v = visibility(ctx, ut, sk);
  const dark = (helflag & HEL.VISLIM_DARK) !== 0, noMoon = (helflag & (HEL.VISLIM_NOMOON | HEL.VISLIM_DARK)) !== 0;
  return {
    flag: v.scotopic ? 1 : 0, error: '',
    data: [v.lim, sk.altO, sk.aziO, dark ? -90 : sk.altS, dark ? 0 : sk.aziS, noMoon ? -90 : sk.altM, noMoon ? 0 : sk.aziM, v.mag],
  };
}

// --- day windows ------------------------------------------------------------------------

/** Sun altitude at ut. */
function sunAlt(ctx: Ctx, ut: number): number {
  return withTopo(ctx.geo, () => horizon(ut, ctx.geo, ctx.atm, radec(ut, 0, '', true))[1]);
}

function objAlt(ctx: Ctx, ut: number): number {
  return withTopo(ctx.geo, () => horizon(ut, ctx.geo, ctx.atm, radec(ut, ctx.t.ipl, ctx.t.star, true))[1]);
}

/** Root of f between a and b (f(a), f(b) of opposite sign), bisection. */
function root(f: (x: number) => number, a: number, b: number, tol = 1e-6): number {
  let fa = f(a);
  for (let i = 0; i < 60 && b - a > tol; i++) {
    const m = (a + b) / 2, fm = f(m);
    if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m;
  }
  return (a + b) / 2;
}

/** Sunrise (morning) or sunset (evening) nearest to local 6h/18h of the given civil day. */
function sunEvent(ctx: Ctx, dayStart: number, morning: boolean): number | null {
  // Upper limb on the refracted horizon: centre at about -0.83 degrees.
  const h0 = -0.8333;
  const localNoon = dayStart + 0.5 - ctx.geo[0]! / 360;
  const a = morning ? localNoon - 0.5 : localNoon, b = morning ? localNoon : localNoon + 0.5;
  const f = (x: number) => sunAlt(ctx, x) - h0;
  // Coarse scan for the crossing.
  const n = 24;
  let prev = f(a), xp = a;
  for (let i = 1; i <= n; i++) {
    const x = a + (b - a) * i / n, v = f(x);
    if ((prev < 0) !== (v < 0) && (morning ? v > 0 : v < 0)) return root(f, xp, x, 1e-5);
    prev = v; xp = x;
  }
  return null;
}

export interface DayVisibility { start: number; opt: number; end: number }

/**
 * Visibility of the object in the morning or evening twilight of one day:
 * the span of time when it is brighter than the limiting magnitude.
 */
function dayWindow(ctx: Ctx, dayStart: number, morning: boolean): DayVisibility | null {
  const sunT = sunEvent(ctx, dayStart, morning);
  if (sunT === null) return null;
  // Scan the hours before sunrise (after sunset); the window ends at the
  // Sun's rising (starts at its setting).
  const span = 3 / 24, step = 8 / 1440;
  const lo = morning ? sunT - span : sunT, hi = morning ? sunT : sunT + span;
  const margin = (ut: number) => {
    if (ut < lo || ut > hi) return -99;
    const v = visibility(ctx, ut);
    if (v.sky.altO <= 0) return -99 + v.sky.altO / 100;
    return v.lim - v.mag;
  };
  const times: number[] = [];
  for (let x = lo; x <= hi + 1e-9; x += step) times.push(x);
  const vals = times.map(margin);
  let bi = 0;
  for (let i = 1; i < vals.length; i++) if (vals[i]! > vals[bi]!) bi = i;
  // Far from visible all morning: nothing to refine.
  if (vals[bi]! < -2) return null;
  const tm = goldenMax(margin, Math.max(lo, times[bi]! - step), Math.min(hi, times[bi]! + step));
  if (margin(tm) <= 0) return null;
  return refineWindow(margin, tm, step / 4);
}

function goldenMax(f: (x: number) => number, a: number, b: number): number {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
  for (let i = 0; i < 30; i++) {
    if (fc > fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); }
    else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
  }
  return (a + b) / 2;
}

/** From a visible instant, walk out both ways to where visibility ends. */
function refineWindow(margin: (x: number) => number, tm: number, step: number): DayVisibility {
  const edge = (dir: number) => {
    let x = tm;
    for (let i = 0; i < 200; i++) {
      const y = x + dir * step;
      if (margin(y) <= 0) return root(margin, Math.min(x, y), Math.max(x, y), 1e-6);
      x = y;
    }
    return x;
  };
  return { start: edge(-1), opt: tm, end: edge(1) };
}

// --- conjunctions ----------------------------------------------------------------------------

/** Signed elongation in longitude, object minus Sun, folded to [-180, 180). */
function elong(ctx: Ctx, ut: number): number {
  let d = (eclLon(ut, ctx.t.ipl, ctx.t.star) - eclLon(ut, 0, '')) % 360;
  if (d >= 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/**
 * Next conjunction after `from` in which the elongation crosses zero going
 * from east to west (eastToWest) or the other way.
 */
function nextConjunction(ctx: Ctx, from: number, eastToWest: boolean): number {
  const step = ctx.t.ipl === 1 ? 0.5 : 2;
  let a = from, ea = elong(ctx, a);
  for (let i = 0; i < 20000; i++) {
    const b = a + step, eb = elong(ctx, b);
    if (Math.abs(eb - ea) < 90) {
      if (eastToWest && ea > 0 && eb <= 0) return root((x) => elong(ctx, x), a, b, 1e-4);
      if (!eastToWest && ea < 0 && eb >= 0) return root((x) => elong(ctx, x), a, b, 1e-4);
    }
    a = b; ea = eb;
  }
  throw new HelError('no heliacal date found within 5 synodic periods');
}

// --- heliacal_ut ---------------------------------------------------------------------------------

export interface HeliacalResult { flag: number; error: string; data: [number, number, number] }

const EVENT_NAME: Record<number, string> = {
  1: 'morning first', 2: 'evening last', 3: 'evening first', 4: 'morning last',
  5: 'acronychal rising', 6: 'acronychal setting',
};

function checkEvent(t: Target, ev: number): void {
  if (t.kind === 'sun') throw new HelError('the sun has no heliacal rising or setting\n');
  if (ev === 5 || ev === 6) {
    if (t.kind === 'moon') throw new HelError('heliacal event does not happen', -2);
    throw new HelError(`${EVENT_NAME[ev]} (event type ${ev}) is not provided for ${t.label}\n`);
  }
  if (ev < 1 || ev > 6) throw new HelError('no heliacal date found within 5 synodic periods');
  const who = t.kind === 'moon' ? 'the moon' : t.label;
  if (t.kind === 'moon' && (ev === 1 || ev === 2)) throw new HelError(`${EVENT_NAME[ev]} (event type ${ev}) does not exist for ${who}\n`);
  if ((t.kind === 'outer' || t.kind === 'star') && (ev === 3 || ev === 4)) {
    throw new HelError(`${EVENT_NAME[ev]} (event type ${ev}) does not exist for ${who}\n`);
  }
}

/** Mean synodic period in days, to bound searches. */
function synodic(t: Target): number {
  return ({ 1: 29.53, 2: 115.88, 3: 583.92, 4: 779.94, 5: 398.88, 6: 378.09, 7: 369.66, 8: 367.49 } as Record<number, number>)[t.ipl] ?? 365.25;
}

/** Object altitude at sunrise (morning) or sunset (evening) of a civil day; NaN if the Sun does not rise or set. */
function altAtSunEvent(ctx: Ctx, day: number, morning: boolean): number {
  const t = sunEvent(ctx, day, morning);
  return t === null ? NaN : objAlt(ctx, t);
}

/**
 * First civil day, from `from` on, after the object's altitude at sunrise
 * (sunset) changes sign: upward = it starts to rise before the Sun (set
 * after it). This marks the start or end of a visibility period better
 * than the conjunction in longitude, especially for stars far from the
 * ecliptic. Returns null if no crossing is found within `days`.
 */
function riseOrderCrossing(ctx: Ctx, from: number, morning: boolean, upward: boolean, days: number): number | null {
  const st = ctx.t.ipl === 1 || ctx.t.ipl === 2 ? 1 : ctx.t.kind === 'inner' ? 2 : 4;
  let d0 = Math.floor(from - 0.5) + 0.5;
  let g0 = altAtSunEvent(ctx, d0, morning);
  for (let i = 0; i < days / st; i++) {
    const d1 = d0 + st, g1 = altAtSunEvent(ctx, d1, morning);
    if (!Number.isNaN(g0) && !Number.isNaN(g1) && (upward ? g0 <= 0 && g1 > 0 : g0 > 0 && g1 <= 0)) {
      for (let d = d0 + 1; d < d1; d++) {
        const g = altAtSunEvent(ctx, d, morning);
        if (upward ? g > 0 : g <= 0) return d;
      }
      return d1;
    }
    d0 = d1; g0 = g1;
  }
  return null;
}

function heliacalEvent(ctx: Ctx, ut: number, ev: number): DayVisibility {
  const morning = ev === 1 || ev === 4;
  const first = ev === 1 || ev === 3;
  const syn = synodic(ctx.t);
  const maxDays = Math.min(Math.max(syn * 0.5, 20), 200);
  const horizonDays = syn * 5 + 30;
  // Start a little before ut: a first visibility can follow a reference
  // day that falls before the start date.
  let from = ut - (first ? maxDays : 0);
  for (let n = 0; n < 6 && from < ut + horizonDays; n++) {
    let day = riseOrderCrossing(ctx, from, morning, first, horizonDays);
    if (day === null) {
      // The object never rises or sets with the Sun (high latitudes, stars
      // near the pole): fall back to the conjunction in longitude.
      const conj = nextConjunction(ctx, from, ev === 1 || ev === 2);
      day = Math.floor(conj - 0.5) + 0.5;
    }
    if (first) {
      for (let i = -2; i <= maxDays; i++) {
        const w = dayWindow(ctx, day + i, morning);
        if (w) { if (w.start >= ut) return w; break; }
      }
    } else {
      for (let i = -2; i <= maxDays; i++) {
        const d = day - i;
        if (d + 1 < ut) break;
        const w = dayWindow(ctx, d, morning);
        if (w) { if (w.start >= ut) return w; break; }
      }
    }
    from = day + 1;
  }
  throw new HelError('no heliacal date found within 5 synodic periods');
}

export function heliacalUt(
  ut: number, dgeo: number[], datm: number[], dobs: number[], name: string, ev: number, helflag: number,
): HeliacalResult {
  try {
    const t = resolveTarget(name, ut);
    checkEvent(t, ev);
    const atm = atmosphere(datm, dgeo[2] ?? 0);
    const ctx: Ctx = { geo: dgeo, atm, obs: observer(dobs, helflag), t, helflag };
    const w = heliacalEvent(ctx, ut, ev);
    // With NO_DETAILS or an arcus-visionis method sweph returns only the start.
    if (helflag & (HEL.NO_DETAILS | HEL.AV)) return { flag: 0, error: '', data: [w.start, 0, 0] };
    return { flag: 0, error: '', data: [w.start, w.opt, w.end] };
  } catch (e) {
    if (e instanceof HelError) return { flag: e.code, error: e.message, data: [0, 0, 0] };
    throw e;
  }
}

// --- heliacal_pheno_ut ---------------------------------------------------------------------------

export interface HeliacalPhenoResult { flag: number; error: string; data: number[] }

/**
 * Details of the object's visibility at a given moment. Slots that need the
 * arcus-visionis or Yallop crescent machinery are filled where the method is
 * simple and left 0 otherwise (see the gaps listed at the top of the file).
 */
export function heliacalPhenoUt(
  ut: number, dgeo: number[], datm: number[], dobs: number[], name: string, ev: number, helflag: number,
): HeliacalPhenoResult {
  const out = new Array(30).fill(0) as number[];
  try {
    const t = resolveTarget(name, ut);
    if (t.kind === 'sun') throw new HelError('the sun has no heliacal rising or setting\n');
    const atm = atmosphere(datm, dgeo[2] ?? 0);
    const ctx: Ctx = { geo: dgeo, atm, obs: observer(dobs, helflag), t, helflag };
    const sk = sky(ut, dgeo, atm, t, true);
    const v = visibility(ctx, ut, sk);
    out[0] = sk.altO; out[1] = sk.appAltO; out[2] = sk.geoAltO; out[3] = sk.aziO;
    out[4] = sk.altS; out[5] = sk.aziS;
    out[6] = sk.altO - sk.altS;
    out[7] = sk.geoAltO - sk.altS;
    out[8] = sk.aziS - sk.aziO;
    // Arc of light from the arcus visionis and the azimuth difference.
    out[9] = Math.acos(Math.cos(out[7] * DEG) * Math.cos(out[8] * DEG)) * RAD;
    out[10] = ktot(ut, dgeo, atm, v.scotopic);
    out[19] = sk.altO - sk.geoAltO > 0 ? 0 : sk.geoAltO - sk.altO;
    out[20] = v.mag;
    out[26] = separation(sk.altO, sk.aziO, sk.altS, sk.aziS);
    if (t.ipl >= 0) out[27] = phenoTT(utToTt(ut), t.ipl, F.SWIEPH).data[1] * 100;
    // Visibility window of the day around ut for the chosen event.
    if (ev >= 1 && ev <= 4) {
      const morning = ev === 1 || ev === 4;
      const day = Math.floor(ut - 0.5 + dgeo[0]! / 360) + 0.5;
      const w = dayWindow(ctx, day, morning);
      if (w) {
        out[12] = w.start; out[13] = w.opt; out[14] = w.end; out[24] = w.end - w.start;
      } else {
        out[12] = 99999999; out[13] = 99999999; out[14] = 0.000001; out[24] = 99999999;
      }
    }
    out[15] = 99999999;
    // Rising (morning events) or setting (evening events) of object and Sun
    // on the local civil day.
    if (ev >= 1 && ev <= 4) {
      const rsmi = ev === 1 || ev === 4 ? 1 : 2;
      const midnight = Math.floor(ut - 0.5 + dgeo[0]! / 360) + 0.5 - dgeo[0]! / 360;
      const geo3 = [dgeo[0]!, dgeo[1]!, dgeo[2] ?? 0] as [number, number, number];
      const ro = rise_trans(midnight, t.ipl < 0 ? 0 : t.ipl, t.ipl < 0 ? t.star : null, F.SWIEPH, rsmi, geo3, atm.press, atm.temp);
      const rs = rise_trans(midnight, 0, null, F.SWIEPH, rsmi, geo3, atm.press, atm.temp);
      if (ro.flag >= 0 && rs.flag >= 0) { out[21] = ro.data; out[22] = rs.data; out[23] = ro.data - rs.data; }
    }
    return { flag: 0, error: '', data: out };
  } catch (e) {
    if (e instanceof HelError) return { flag: e.code, error: e.message, data: out };
    throw e;
  }
}

export const _test = { visibility, dayWindow, nextConjunction, sky };
export type { Ctx };
