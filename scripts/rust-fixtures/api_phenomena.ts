/** Fixtures for crates/open-ephemeris/tests/api_phenomena.rs. Run: npx vite-node scripts/rust-fixtures/api_phenomena.ts */
import * as P from '../../src/api/phenomena.ts';
import { F } from '../../src/core/calc.ts';
import { NODBIT } from '../../src/core/orbit-nodes.ts';
import { state, resetState } from '../../src/state.ts';
import '../../src/api/horizon.ts';
import { save } from './lib.ts';

const J = 2451545;
const S = F.SPEED;
const dates = [J, 2433282.4235, 2469807.5 + 0.123, 2378496.5];

type Fn = (...a: never[]) => unknown;
const cases: unknown[] = [];
let group = 'main';
/** Run one API function and record its name, arguments, result (or the error it throws) and the group. */
function add(fn: keyof typeof P, ...args: unknown[]): void {
  let out: unknown;
  try { out = (P[fn] as Fn)(...(args as never[])); } catch (e) { out = { throws: e instanceof Error ? e.message : String(e) }; }
  cases.push({ group, fn, args, out });
}

function setup(): void {
  resetState();
  state.ephePath = '';
  state.topo = { lon: 73.86, lat: 18.52, alt: 560 };
  state.sid = { mode: 1, bits: 0, t0: 0, ayanT0: 0 };
}

/** Everything that depends on the settings, run once per group. */
function settingsCases(): void {
  for (const fl of [0, F.TOPOCTR, F.SIDEREAL]) {
    add('pheno', J, 1, fl); add('pheno_ut', J, 3, fl);
    add('nod_aps', J, 4, S | fl, NODBIT.MEAN); add('nod_aps_ut', J, 1, S | fl, NODBIT.OSCU);
    add('solcross', 10, J, fl); add('solcross_ut', 10, J, fl);
    add('mooncross', 10, J, fl); add('mooncross_ut', 10, J, fl);
    add('mooncross_node', J, fl); add('mooncross_node_ut', J, fl);
    add('helio_cross', 4, 10, J, fl, 1); add('helio_cross_ut', 4, 10, J, fl, -1);
  }
}

setup();
let k = 0;
const date = () => dates[k++ % dates.length]!;

// pheno: every kind of body, a few flags, both time scales.
for (const ipl of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 21, 40, -1, -2, 999, 10001]) {
  for (const fl of [0, F.TOPOCTR, F.TRUEPOS | F.JPLEPH]) { const t = date(); add('pheno', t, ipl, fl); add('pheno_ut', t, ipl, fl); }
}

// nod_aps: bodies, methods, flags.
for (const ipl of [0, 1, 2, 4, 5, 9, 14, 10, 15, 40, -1, 10000]) {
  for (const m of [NODBIT.MEAN, NODBIT.OSCU, NODBIT.OSCU_BAR, NODBIT.MEAN | NODBIT.FOPOINT]) {
    const t = date(), fl = [S, S | F.SIDEREAL, S | F.EQUATORIAL | F.TOPOCTR, F.XYZ | S, S | F.HELCTR | F.J2000][k % 5]!;
    add('nod_aps', t, ipl, fl, m); add('nod_aps_ut', t, ipl, fl, m);
  }
}

// Orbital elements and distances: supported bodies, the Sun, asteroids, the rest.
for (const ipl of [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 20, 21, 22, 23, 40, 55, 9999, 10000, 10001]) {
  const t = date();
  add('get_orbital_elements', t, ipl, [0, S, F.HELCTR | F.SIDEREAL][k % 3]);
  for (const fl of [0, F.HELCTR, F.BARYCTR, S | F.SIDEREAL]) add('orbit_max_min_true_distance', t, ipl, fl);
}

// Sun and Moon crossings.
for (const x of [0, 90, 123.456, 270, -45, 725.5]) {
  for (const fl of [0, F.SIDEREAL, F.EQUATORIAL, F.J2000 | F.NONUT, F.TOPOCTR]) {
    const t = date();
    add('solcross', x, t, fl); add('solcross_ut', x, t, fl);
    add('mooncross', x, t, fl); add('mooncross_ut', x, t, fl);
  }
}
for (const t of dates) for (const off of [0, 5.5, 17.25]) for (const fl of [0, F.SIDEREAL, F.EQUATORIAL]) {
  add('mooncross_node', t + off, fl); add('mooncross_node_ut', t + off, fl);
}
// Failed searches: the date is the start minus 1.
for (const [x, t, fl] of [[NaN, J, 0], [Infinity, J, 0], [10, NaN, 0], [10, -Infinity, 0], [10, J, F.XYZ], [10, J, F.RADIANS], [10, J, F.HELCTR]] as number[][]) {
  add('solcross', x, t, fl); add('solcross_ut', x, t, fl);
  add('mooncross', x, t, fl); add('mooncross_ut', x, t, fl);
  add('mooncross_node', t, fl); add('mooncross_node_ut', t, fl);
  add('helio_cross', 4, x, t, fl, 1); add('helio_cross_ut', 4, x, t, fl, -1);
}

// helio_cross: planets both ways, barycentric, refused bodies, asteroids, unknown bodies.
for (const ipl of [2, 3, 4, 5, 6, 7, 8, 9, 14, 40, 48]) for (const dir of [1, -1, 0, 5, -7]) {
  const t = date(), x = [0, 100, 359.5, -30][k % 4]!, fl = [0, F.BARYCTR, F.SIDEREAL, F.EQUATORIAL][k % 4]!;
  add('helio_cross', ipl, x, t, fl, dir); add('helio_cross_ut', ipl, x, t, fl, dir);
}
for (const ipl of [-1, 0, 1, 10, 11, 12, 13, 21, 22, 15, 17, 20, 23, 55, 999, 9999, 10001]) for (const dir of [1, -1]) {
  add('helio_cross', ipl, 100, J, 0, dir); add('helio_cross_ut', ipl, 100, J, 0, dir);
}

// Heliacal functions: slow, so a handful each. The core has its own, larger fixture.
const cairo = [31.25, 30.1, 20], pune = [73.86, 18.52, 560], sydney = [151.2, -33.9, 40];
const ATM0 = [0, 0, 0, 0], ATM = [1013.25, 15, 40, 0.25];
const OBS0 = [0, 0, 0, 0, 0, 0], OBS = [36, 1, 1, 1, 0, 0], SCOPE = [25, 1.2, 0, 7, 50, 0.8];
group = 'heliacal';
for (const [name, geo, off] of [['venus', cairo, 0.1], ['moon', pune, 14.75], ['Sirius', sydney, 0.5], ['jupiter', cairo, 0.2], ['mars', pune, 0.6]] as const) {
  for (const [atm, obs, fl] of [[ATM, OBS, 0], [ATM0, OBS0, 4096], [ATM, SCOPE, 512], [ATM, OBS, 8192 | 256]] as const) add('vis_limit_mag', J + off, geo, atm, obs, name, fl);
}
for (const name of ['Nosuchstar', '', 'pluto', 'sun']) add('vis_limit_mag', J + 0.1, cairo, ATM, OBS, name, 0);
for (const [name, geo, ev] of [['venus', cairo, 1], ['mercury', pune, 2], ['moon', sydney, 3], ['Sirius', cairo, 4], ['jupiter', cairo, 2], ['moon', cairo, 5], ['venus', cairo, 0], ['sun', cairo, 1], ['Nosuchstar', cairo, 1]] as const) {
  add('heliacal_pheno_ut', J + 0.15, geo, ATM, OBS, name, ev, 0);
  add('heliacal_pheno_ut', J + 100.2, geo, ATM0, SCOPE, name, ev, 512);
}
for (const [name, geo, ev, fl] of [
  ['venus', cairo, 1, 0], ['mercury', cairo, 3, 0], ['moon', pune, 3, 0], ['moon', cairo, 4, 4096], ['Sirius', sydney, 2, 0], ['jupiter', cairo, 2, 1024],
  ['mars', cairo, 5, 0], ['mercury', cairo, 1, 512], ['sun', cairo, 1, 0], ['Nosuchstar', cairo, 1, 0], ['venus', cairo, 0, 0], ['Sirius', cairo, 5, 0],
] as const) add('heliacal_ut', J, geo, ATM, name === 'mercury' ? SCOPE : OBS, name, ev, fl);

// Without an observer place.
group = 'noTopo';
setup();
state.topo = null;
settingsCases();

// An invalid sidereal mode throws where the sidereal zodiac is used.
group = 'badSidereal';
setup();
state.sid = { mode: 99, bits: 0, t0: 0, ayanT0: 0 };
settingsCases();

// A user-defined sidereal mode.
group = 'userSidereal';
setup();
state.sid = { mode: 255, bits: 0, t0: 2415020.5, ayanT0: 22.5 };
settingsCases();
resetState();

save('api_phenomena', cases);
