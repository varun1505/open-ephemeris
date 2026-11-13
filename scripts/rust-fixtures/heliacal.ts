/** Fixtures for crates/open-ephemeris/tests/heliacal.rs. Run: npx vite-node scripts/rust-fixtures/heliacal.ts */
import { save } from './lib.ts';
import { HEL, heliacalPhenoUt, heliacalUt, visLimitMag, _test, type Ctx } from '../../src/core/heliacal.ts';
import { state, resetState } from '../../src/state.ts';
import '../../src/api/horizon.ts';

resetState();
state.ephePath = '';

const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: e instanceof Error ? e.message : String(e) }; } };

type Geo = [number, number, number];
const cairo: Geo = [31.25, 30.1, 20];
const pune: Geo = [73.86, 18.52, 560];
const oslo: Geo = [10.75, 59.9, 10];
const tromso: Geo = [18.95, 69.65, 0];
const sydney: Geo = [151.2, -33.9, 40];
const ATM0 = [0, 0, 0, 0], ATM = [1013.25, 15, 40, 0.25];
const OBS0 = [0, 0, 0, 0, 0, 0], OBS = [36, 1, 1, 1, 0, 0];
const J = 2451545;

// --- vis_limit_mag: cheap, so many cases ----------------------------------------------------------
const vis: unknown[] = [];
function addVis(ut: number, geo: number[], datm: number[], dobs: number[], name: string, fl: number): void {
  state.topo = { lon: 1, lat: 2, alt: 3 };
  const out = tryCall(() => visLimitMag(ut, geo, datm, dobs, name, fl));
  vis.push({ in: [ut, geo, datm, dobs, name, fl], out, topo: state.topo });
}
const names = ['venus', 'Mercury', ' MARS ', 'jupiter', 'saturn', 'uranus', 'neptune', 'moon', 'sun', 'Sirius', 'Spica', ',alLyr', 'Polaris', 'Canopus'];
/** A time when the object is up: at night (Sun below -6 degrees) if `night`, else in daylight or twilight. */
function upTime(name: string, geo: number[], from: number, night: boolean): number {
  let fallback = from;
  for (let i = 0; i < 24 * 400; i++) {
    const ut = from + i / 24 + 0.0123;
    const r = visLimitMag(ut, geo, ATM, OBS, name, 0);
    if (r.flag < 0) continue;
    if ((r.data[3] < -6) === night) return ut;
    if (fallback === from) fallback = ut;
  }
  return fallback;
}
let k = 0;
// Each object at night, in twilight or daylight, and below the horizon, from several places and dates.
for (const name of names) for (const from of [J, J + 123.4, 2433282.9, 2469807.6]) {
  const geo = [cairo, pune, oslo, sydney][k++ % 4]!;
  for (const night of [true, false]) {
    const ut = upTime(name, geo, from, night);
    addVis(ut, geo, k % 3 ? ATM : ATM0, k % 2 ? OBS : OBS0, name, 0);
    if (night) addVis(ut + 0.01, geo, ATM0, OBS0, name, 0);
  }
  addVis(from, geo, ATM, OBS, name, 0);
}
const spots = ([['venus', cairo, true], ['venus', cairo, false], ['jupiter', cairo, true], ['moon', pune, true], ['Sirius', sydney, true], ['mars', pune, false]] as const)
  .map(([name, geo, night]) => [name, upTime(name, geo, J + 5, night), geo] as const);
// Every flag bit the code reads, and some it does not.
const flags = [
  0, HEL.VISLIM_DARK, HEL.VISLIM_NOMOON, HEL.VISLIM_DARK | HEL.VISLIM_NOMOON, HEL.OPTICAL_PARAMS, HEL.VISLIM_PHOTOPIC, HEL.VISLIM_SCOTOPIC,
  HEL.HIGH_PRECISION, HEL.AV, HEL.NO_DETAILS, 2, HEL.OPTICAL_PARAMS | HEL.VISLIM_DARK,
];
for (const fl of flags) for (const [name, ut, geo] of spots) addVis(ut, geo, ATM, [25, 1.2, 0, 7, 50, 0.8], name, fl);
// Atmosphere: defaults for zero and negative values, extinction given, range given, negative range.
const atms = [
  ATM0, ATM, [-5, 15, -1, 0], [900, -20, 99, 0], [1013.25, 35, 5, 0.5], [1013.25, 15, 40, 0.999], [1013.25, 15, 40, 1], [0, 10, 0, 30],
  [1013.25, 15, 40, 200], [1013.25, 15, 40, -0.3], [1013.25, 15, 150, 0], [NaN, 15, 40, 0], [1013.25, 15, NaN, 0], [1013.25, 15, 40, NaN],
];
for (const atm of atms) for (const [name, ut, geo] of spots.slice(1, 5)) addVis(ut, [geo[0], geo[1], name === 'Sirius' ? 2500 : geo[2]], atm, OBS, name, 0);
// Observer: defaults, age, Snellen ratio, and the optical values with and without OPTICAL_PARAMS.
const obss = [
  OBS0, OBS, [70, 1, 1, 1, 0, 0], [20, 2, 1, 1, 0, 0], [36, 0.5, 0, 0, 0, 0], [-1, -1, 0, 0, 0, 0], [NaN, NaN, NaN, NaN, NaN, NaN],
  [36, 1, 0, 10, 80, 0.7], [36, 1, 1, 10, 80, 0.7], [36, 1, 2, 0, 0, 0], [36, 1, 1, 50, 200, 0.9], [36, 1, 1, 1, 0, 1], [36, 1, 1, -3, -5, -1],
];
for (const obs of obss) for (const fl of [0, HEL.OPTICAL_PARAMS]) for (const [name, ut, geo] of spots.slice(1, 3)) addVis(ut, geo, ATM, obs, name, fl);
// Errors: unknown names, an empty name, and names that only look like planets.
for (const name of ['Nosuchstar', '', ' ', 'pluto', 'earth', 'ven', 'venus2', ',zz', '99999', '1', 'Spi', ' Venus ', 'VENUS\t'])
  addVis(J + 0.1, cairo, ATM, OBS, name, 0);
// An invalid sidereal mode does not matter: no sidereal positions are used.
// High latitude, midnight sun, pole.
for (const [name, ut, geo] of [['venus', 2451716.9, tromso], ['moon', 2451716.5, tromso], ['moon', 2451730.5, tromso], ['Polaris', J + 0.9, [0, 89.9, 0]], ['Canopus', J + 0.6, [0, -89.9, 2800]], ['jupiter', 2451900.5, tromso]] as const)
  addVis(ut, geo as number[], ATM, OBS, name, 0);

// --- heliacal_pheno_ut ------------------------------------------------------------------------------
const pheno: unknown[] = [];
function addPheno(ut: number, geo: number[], datm: number[], dobs: number[], name: string, ev: number, fl: number): void {
  state.topo = null;
  const out = tryCall(() => heliacalPhenoUt(ut, geo, datm, dobs, name, ev, fl));
  pheno.push({ in: [ut, geo, datm, dobs, name, ev, fl], out, topo: state.topo });
}
for (const name of ['venus', 'mercury', 'mars', 'jupiter', 'saturn', 'moon', 'Sirius', 'Spica'])
  for (const ev of [1, 2, 3, 4]) addPheno([J + 0.1, J + 0.55, J + 14.6, J + 100.2][k % 4]!, [cairo, pune, sydney][k++ % 3]!, k % 2 ? ATM : ATM0, k % 3 ? OBS : OBS0, name, ev, 0);
for (const ev of [0, 5, 6, 7, -1]) for (const name of ['venus', 'moon', 'Sirius']) addPheno(J + 0.1, cairo, ATM, OBS, name, ev, 0);
for (const fl of flags) addPheno(J + 0.15, cairo, ATM, [25, 1.2, 0, 7, 50, 0.8], ['venus', 'jupiter', 'Sirius'][k++ % 3]!, 1 + (k % 4), fl);
for (const name of ['sun', ' Sun ', 'Nosuchstar', '', 'pluto']) for (const ev of [1, 3]) addPheno(J + 0.1, cairo, ATM, OBS, name, ev, 0);
for (const [name, ut, geo, ev] of [['venus', 2451716.9, tromso, 1], ['moon', 2451716.5, tromso, 3], ['Polaris', J + 0.9, oslo, 1], ['jupiter', J + 0.6, [-150, 21, 4200], 2], ['mars', 2451900.3, tromso, 2]] as const)
  addPheno(ut, geo as number[], ATM, OBS, name, ev, 0);

// --- heliacal_ut: slow, so a few dozen searches ---------------------------------------------------
const events: unknown[] = [];
function addEvent(ut: number, geo: number[], datm: number[], dobs: number[], name: string, ev: number, fl: number): void {
  state.topo = null;
  const out = tryCall(() => heliacalUt(ut, geo, datm, dobs, name, ev, fl));
  events.push({ in: [ut, geo, datm, dobs, name, ev, fl], out, topo: state.topo });
}
// Each event type for each kind of object: found, or the error sweph gives.
for (const name of ['venus', 'mercury', 'mars', 'jupiter', 'moon', 'Sirius', 'sun']) for (const ev of [1, 2, 3, 4, 5, 6])
  addEvent(J, cairo, ATM, OBS, name, ev, 0);
// Flags.
addEvent(J, cairo, ATM, OBS, 'venus', 1, HEL.NO_DETAILS);
addEvent(J, cairo, ATM, OBS, 'mercury', 3, HEL.AV);
addEvent(J, cairo, ATM, [25, 1.2, 0, 7, 50, 0.8], 'mercury', 1, HEL.OPTICAL_PARAMS);
addEvent(J, cairo, ATM, [25, 1.2, 0, 7, 50, 0.8], 'mercury', 1, 0);
addEvent(J, cairo, ATM, OBS, 'moon', 3, HEL.VISLIM_DARK);
addEvent(J, cairo, ATM, OBS, 'moon', 4, HEL.VISLIM_NOMOON | HEL.HIGH_PRECISION | HEL.LONG_SEARCH | HEL.SEARCH_1_PERIOD);
// Conditions: defaults, a given extinction coefficient, a meteorological range, another place and date.
addEvent(J, cairo, ATM0, OBS0, 'mercury', 2, 0);
addEvent(J, cairo, [1013.25, 15, 40, 0.4], OBS, 'mercury', 4, 0);
addEvent(J, pune, [0, 25, 70, 40], [60, 0.8, 0, 0, 0, 0], 'moon', 3, 0);
addEvent(2433282.5, sydney, ATM, OBS, 'Sirius', 2, 0);
addEvent(2469807.5, oslo, ATM, OBS, 'saturn', 1, 0);
addEvent(J + 200.3, pune, ATM, OBS, 'Spica', 1, 0);
// High latitude: the conjunction fallback, and a search that can fail.
addEvent(2451700.5, tromso, ATM, OBS, 'moon', 3, 0);
addEvent(J, [0, 80, 0], ATM, OBS, 'Polaris', 1, 0);
// Errors.
for (const name of ['Nosuchstar', '', 'pluto']) addEvent(J, cairo, ATM, OBS, name, 1, 0);
for (const ev of [0, 7, -3]) for (const name of ['venus', 'moon', 'Sirius', 'sun']) addEvent(J, cairo, ATM, OBS, name, ev, 0);

// --- the pieces behind them --------------------------------------------------------------------------
const mkCtx = (geo: Geo, ipl: number, star: string, kind: Ctx['t']['kind'], helflag: number): Ctx => ({
  geo, atm: { press: 1013.25, temp: 15, rh: 40, vr: 0.25 }, obs: { age: 36, snellen: 1, binocular: true, mag: 1, aperture: 0, trans: 1 },
  t: { ipl, star, label: star || String(ipl), kind }, helflag,
});
const targets: Array<[number, string, Ctx['t']['kind']]> = [[3, '', 'inner'], [2, '', 'inner'], [1, '', 'moon'], [5, '', 'outer'], [-1, 'Sirius', 'star']];
const skyCases = targets.flatMap(([ipl, star, kind]) => [J + 0.2, J + 0.7, J + 77.4].flatMap((ut) => [false, true].map((withLon) => {
  const c = mkCtx(cairo, ipl, star, kind, 0);
  state.topo = { lon: 1, lat: 2, alt: 3 };
  const s = _test.sky(ut, c.geo, c.atm, c.t, withLon);
  return { ipl, star, kind, ut, withLon, out: [s.altO, s.aziO, s.appAltO, s.geoAltO, s.altS, s.aziS, s.altM, s.aziM, s.lonO, s.lonS], topo: state.topo };
})));
const visCases = targets.flatMap(([ipl, star, kind]) => [0, HEL.VISLIM_DARK, HEL.VISLIM_NOMOON].flatMap((fl) => [J + 0.2, J + 0.7, J + 14.75].map((ut) => {
  const c = mkCtx(cairo, ipl, star, kind, fl);
  // Two calls in the same quarter day use the kept magnitude; the third does not.
  const v = [ut, ut + 0.001, ut + 0.3].map((t) => { const x = _test.visibility(c, t); return [x.lim, x.mag, x.scotopic ? 1 : 0, x.k]; });
  return { ipl, star, kind, fl, ut, out: v };
})));
const windowCases = ([
  [3, '', 'inner', J + 0.5, true], [3, '', 'inner', J + 0.5, false], [2, '', 'inner', J + 40.5, false], [2, '', 'inner', J + 20.5, true],
  [1, '', 'moon', J + 4.5, true], [1, '', 'moon', J + 9.5, false], [5, '', 'outer', J + 0.5, false], [5, '', 'outer', J + 130.5, true],
  [-1, 'Sirius', 'star', J + 0.5, false], [-1, 'Sirius', 'star', J + 220.5, true], [-1, 'Sirius', 'star', J + 150.5, true],
] as Array<[number, string, Ctx['t']['kind'], number, boolean]>).flatMap(([ipl, star, kind, day, morning]) => [cairo, tromso].map((geo) => {
  const w = _test.dayWindow(mkCtx(geo, ipl, star, kind, 0), day, morning);
  return { ipl, star, kind, day, morning, geo, out: w ? [w.start, w.opt, w.end] : null };
}));
const conjCases = targets.flatMap(([ipl, star, kind]) => [true, false].map((e2w) => {
  const from = J + 3.3;
  return { ipl, star, kind, from, e2w, out: tryCall(() => _test.nextConjunction(mkCtx(cairo, ipl, star, kind, 0), from, e2w)) };
}));
// The Sun never has an elongation from itself: the search gives up.
conjCases.push({ ipl: 0, star: '', kind: 'sun', from: J, e2w: true, out: tryCall(() => _test.nextConjunction(mkCtx(cairo, 0, '', 'sun', 0), J, true)) });

save('heliacal', { hel: HEL, vis, pheno, events, skyCases, visCases, windowCases, conjCases });
