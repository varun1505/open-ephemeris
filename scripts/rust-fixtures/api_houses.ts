/** Fixtures for crates/open-ephemeris/tests/api_houses.rs. Run: npx vite-node scripts/rust-fixtures/api_houses.ts */
//
// One ordered list of cases. The Rust test replays them in the same order,
// because house_pos for the Sunshine systems reads the Sun declination left
// behind by the last Sunshine house call. Each case carries the sidereal
// settings it ran with.
import { save } from './lib.ts';
import * as H from '../../src/api/houses.ts';
import { state, resetState } from '../../src/state.ts';

resetState();
state.ephePath = '';

type Sid = [mode: number, bits: number, t0: number, ayanT0: number];
type Geo = [number, number, number];
const cases: unknown[] = [];
const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: e instanceof Error ? e.message : String(e) }; } };
const pick = <T>(list: T[], i: number): T => list[((i % list.length) + list.length) % list.length]!;

const NO_SID: Sid = [0, 0, 0, 0];
function run(f: string, sid: Sid, a: unknown[], call: () => unknown, withTopo = false): void {
  state.sid = { mode: sid[0], bits: sid[1], t0: sid[2], ayanT0: sid[3] };
  if (withTopo) state.topo = null;
  const o = tryCall(call);
  cases.push(withTopo ? { f, sid, a, o, topo: state.topo } : { f, sid, a, o });
}

/** Every letter the core knows, plus one it does not. */
const SYSTEMS = [...'ABCDEFGHIJKLMNOPQRSTUVWXY', 'i', 'Z'];
const UTS = [2451545, 2460000.5, 2433282.4235, 2415020.3, 2488070.1, 2459580.25];
/** [latitude, longitude]. 66.5 and 66.6 lie on the two sides of the polar circle. */
const PLACES: [number, number][] = [
  [18.52, 73.86], [0, 0], [51.5, -0.12], [-33.9, 151.2], [66.5, 25], [-66.6, 10], [70, 20], [80, -45], [-89.9, 0],
  [90, 0], [-90, 120], [45, -100], [-23.4, -46.6],
];
const SIDEREAL = 65536, NONUT = 64, RADIANS = 8192;
const ECL_T0 = 256, SSY_PLANE = 512;

// --- house_name ------------------------------------------------------------------------------

for (const s of [...SYSTEMS, 'g', 'p', 'koch', '', 'ı', 'ß']) run('house_name', NO_SID, [s], () => H.house_name(s));

// --- house_pos before any Sunshine house call: the stored declination is 0 -------------------

for (const sys of ['I', 'i']) {
  run('house_pos', NO_SID, [45, 45, 23.44, sys, 77.7, 0], () => H.house_pos(45, 45, 23.44, sys, [77.7, 0]));
}

// --- houses_armc, houses_armc_ex2 ------------------------------------------------------------

const ARMCS = [0, 12.3, 45, 101.7, 135, 180, 200.2, 270, 288.8, 359.9];
const ARMC_LATS = [45, -23.4, 66.6, 0, -80, 60, 66.5, 89.9, -90, 18.52, 70];
const DECLS = [23.44, -23.44, 10.3, -15, 20.1];
const armcCase = (ex: boolean, armc: number, lat: number, eps: number, sys: string, decl: number | null) => {
  const f = ex ? 'houses_armc_ex2' : 'houses_armc';
  const fn = ex ? H.houses_armc_ex2 : H.houses_armc;
  run(f, NO_SID, [armc, lat, eps, sys, decl], () => (decl === null ? fn(armc, lat, eps, sys) : fn(armc, lat, eps, sys, decl)));
};
SYSTEMS.forEach((sys, si) => {
  for (let j = 0; j < 2; j++) {
    const i = si * 2 + j;
    const sunshine = sys === 'I' || sys === 'i';
    // The declination is given for the Sunshine systems, and now and then for the others.
    const decl = sunshine || i % 5 === 0 ? (sunshine && j === 1 ? null : pick(DECLS, i)) : null;
    armcCase(j === 1, pick(ARMCS, i * 3), pick(ARMC_LATS, i), i % 7 === 3 ? 22.5 : 23.44, sys, decl);
  }
});
// Gauquelin: 36 sectors, also inside the polar circle (the ARMC functions keep 36 there).
for (const [armc, lat] of [[12.3, 45], [200.2, 70], [101.7, -80]] as const) {
  armcCase(false, armc, lat, 23.44, 'G', null);
  armcCase(true, armc, lat, 23.44, 'G', null);
}
// Raw arguments: lower case, names, empty. Zero obliquity.
for (const sys of ['g', 'p', 'koch', '', 'iX']) armcCase(sys !== 'p', 288.8, 51.5, 23.44, sys, 10.3);
for (const sys of ['P', 'G', 'K']) armcCase(true, 45, 45, 0, sys, null);

// --- houses (tropical) -----------------------------------------------------------------------

SYSTEMS.forEach((sys, si) => {
  for (let j = 0; j < 2; j++) {
    const i = si * 2 + j;
    const ut = pick(UTS, i), [lat, lon] = pick(PLACES, i * 3 + j);
    run('houses', NO_SID, [ut, lat, lon, sys], () => H.houses(ut, lat, lon, sys));
  }
});
// 'G' in and out of the polar circle: 36 cusps outside, 12 inside. Lower case 'g' gives 12.
for (const [lat, lon] of [[18.52, 73.86], [70, 20], [-80, 10]] as const) {
  for (const sys of ['G', 'g']) run('houses', NO_SID, [UTS[1], lat, lon, sys], () => H.houses(UTS[1]!, lat, lon, sys));
}

// --- houses_ex: flags and sidereal settings --------------------------------------------------

/** Mode, option bits, user epoch and user ayanamsa. */
const SIDS: Sid[] = [
  [0, 0, 0, 0], // Fagan/Bradley
  [1, 0, 0, 0], // Lahiri
  [1, ECL_T0, 0, 0],
  [1, SSY_PLANE, 0, 0],
  [1, ECL_T0 | SSY_PLANE, 0, 0],
  [0, ECL_T0, 0, 0],
  [18, 0, 0, 0], // J2000: always on its epoch's ecliptic
  [19, 0, 0, 0], // J1900
  [20, 0, 0, 0], // B1950
  [20, SSY_PLANE, 0, 0],
  [17, 0, 0, 0], // galactic centre at 0 Sagittarius
  [17, ECL_T0, 0, 0],
  [27, 0, 0, 0], // true Citra (star based)
  [27, ECL_T0, 0, 0],
  [255, 0, 2433282.5, 24.1], // user defined
  [255, ECL_T0, 2433282.5, 24.1],
  [99, 0, 0, 0], // a mode number that does not exist
  [99, ECL_T0, 0, 0],
];
const FLAGSETS = [SIDEREAL, SIDEREAL | NONUT, SIDEREAL | RADIANS, SIDEREAL | NONUT | RADIANS, 0, NONUT, RADIANS, NONUT | RADIANS];
const exCase = (ex2: boolean, sid: Sid, ut: number, iflag: number, lat: number, lon: number, sys: string) => {
  const f = ex2 ? 'houses_ex2' : 'houses_ex';
  run(f, sid, [ut, iflag, lat, lon, sys], () => (ex2 ? H.houses_ex2(ut, iflag, lat, lon, sys) : H.houses_ex(ut, iflag, lat, lon, sys)));
};
let k = 0;
// Every sidereal setting with the four sidereal flag sets.
for (const sid of SIDS) {
  for (let j = 0; j < 4; j++, k++) {
    const [lat, lon] = pick(PLACES, k * 2);
    exCase(false, sid, pick(UTS, k), FLAGSETS[j]!, lat, lon, pick(['P', 'K', 'W', 'N', 'R', 'O', 'B', 'E', 'C'], k));
  }
}
// The non-sidereal flag sets: the sidereal settings must not matter.
for (let j = 4; j < 8; j++, k++) {
  const [lat, lon] = pick(PLACES, k);
  for (const sid of [SIDS[1]!, SIDS[2]!]) exCase(false, sid, pick(UTS, k), FLAGSETS[j]!, lat, lon, pick(['P', 'W', 'I', 'G'], j));
}
// Every system, sidereal (Lahiri).
SYSTEMS.forEach((sys, si) => {
  const [lat, lon] = pick(PLACES, si * 5 + 1);
  exCase(false, SIDS[1]!, pick(UTS, si), SIDEREAL | (si % 4 === 3 ? NONUT : 0), lat, lon, sys);
});

// --- houses_ex2: the same, with speeds -------------------------------------------------------

SYSTEMS.forEach((sys, si) => {
  const [lat, lon] = pick(PLACES, si * 4);
  const [lat2, lon2] = pick(PLACES, si * 4 + 6);
  exCase(true, NO_SID, pick(UTS, si + 2), 0, lat, lon, sys);
  exCase(true, pick([SIDS[1]!, SIDS[2]!, SIDS[6]!, SIDS[14]!], si), pick(UTS, si + 3), SIDEREAL | (si % 5 === 2 ? RADIANS : 0), lat2, lon2, sys);
});
// Sign-based systems on the sidereal zodiac, with each kind of setting.
for (const sys of ['W', 'N']) {
  for (const sid of [SIDS[0]!, SIDS[2]!, SIDS[7]!, SIDS[12]!, SIDS[15]!]) {
    exCase(true, sid, UTS[5]!, SIDEREAL, 51.5, -0.12, sys);
    exCase(true, sid, UTS[3]!, SIDEREAL | NONUT | RADIANS, -33.9, 151.2, sys);
  }
}
// 'G' with speeds: 36 outside the polar circle, 12 inside; sidereal too.
for (const [lat, lon] of [[45, -100], [70, 20], [-80, 10]] as const) {
  exCase(true, NO_SID, UTS[0]!, 0, lat, lon, 'G');
  exCase(true, SIDS[1]!, UTS[4]!, SIDEREAL, lat, lon, 'G');
  exCase(true, SIDS[2]!, UTS[4]!, SIDEREAL | RADIANS, lat, lon, 'G');
}
// Fallback inside the polar circle, sidereal, for the other systems that fail there.
for (const sys of ['P', 'K']) exCase(true, SIDS[1]!, UTS[2]!, SIDEREAL, 80, -45, sys);

// --- house_pos -------------------------------------------------------------------------------

const BODY_LONS = [0.5, 15, 77.7, 123.4, 180.2, 200, 270.3, 311.1, 359.9];
const BODY_LATS = [0, 5, -5, 1.5, -30, 60, 0, -1.5];
SYSTEMS.forEach((sys, si) => {
  for (let j = 0; j < 3; j++) {
    const i = si * 3 + j;
    const armc = pick(ARMCS, i * 3 + 1), lat = pick([45, -23.4, 0, 60, 70, -66.6, 18.52], i);
    if ((sys === 'I' || sys === 'i') && j === 1) {
      // Leave a Sun declination behind, as a real caller would.
      armcCase(false, armc, lat, 23.44, sys, pick(DECLS, i));
    }
    const xpin: [number, number] = [pick(BODY_LONS, i * 2), pick(BODY_LATS, i)];
    run('house_pos', NO_SID, [armc, lat, 23.44, sys, ...xpin], () => H.house_pos(armc, lat, 23.44, sys, xpin));
  }
});
for (const sys of ['g', 'p', 'koch', '']) run('house_pos', NO_SID, [135, 45, 23.44, sys, 123.4, 1.5], () => H.house_pos(135, 45, 23.44, sys, [123.4, 1.5]));

// --- gauquelin_sector ------------------------------------------------------------------------

const SWIEPH = 2, SPEED = 256, EQUATORIAL = 2048, XYZ = 4096;
const gauq = (sid: Sid, ut: number, ipl: number, star: string | null, iflag: number, imeth: number, geo: Geo, press: number, temp: number) => {
  run('gauquelin_sector', sid, [ut, ipl, star, iflag, imeth, ...geo, press, temp],
    () => H.gauquelin_sector(ut, ipl, star, iflag, imeth, geo, press, temp), true);
};
const GEOS: Geo[] = [[73.86, 18.52, 560], [-0.12, 51.5, 20], [151.2, -33.9, 5], [-100, 45, 300]];
const BODIES: [number, string | null][] = [[0, null], [1, null], [4, null], [5, ''], [9, null], [0, 'Sirius'], [99, ',alLyr'], [2, 'Aldebaran']];
k = 0;
for (const [ipl, star] of BODIES) {
  for (let imeth = 0; imeth <= 5; imeth++, k++) {
    const press = k % 2 ? 0 : 1013.25, temp = k % 3 ? 10 : -5;
    gauq(NO_SID, pick(UTS, k), ipl, star, SWIEPH, imeth, pick(GEOS, k), press, temp);
  }
  // A second date and place for two methods each.
  gauq(NO_SID, pick(UTS, k + 2), ipl, star, SWIEPH, k % 2, pick(GEOS, k + 1), 0, 0);
  gauq(NO_SID, pick(UTS, k + 3), ipl, star, SWIEPH, 2 + (k % 4), pick(GEOS, k + 2), 1000, 20);
}
// Flags that methods 0 and 1 strip, other ephemeris bits, and sidereal settings (ignored).
for (const iflag of [SWIEPH | SIDEREAL | EQUATORIAL | RADIANS | XYZ | SPEED, 0, 4, 1, SWIEPH | NONUT, SWIEPH | 32768]) {
  for (const [ipl, star] of [[4, null], [0, 'Sirius']] as const) {
    gauq(SIDS[1]!, UTS[1]!, ipl, star, iflag, 0, GEOS[0]!, 0, 0);
    gauq(SIDS[1]!, UTS[1]!, ipl, star, iflag, 1, GEOS[1]!, 0, 0);
    gauq(SIDS[1]!, UTS[1]!, ipl, star, iflag, 3, GEOS[2]!, 0, 0);
  }
}
// Invalid methods, an unknown body and an unknown star.
for (const imeth of [-1, 6, 99]) gauq(NO_SID, UTS[0]!, 4, null, SWIEPH, imeth, GEOS[0]!, 0, 0);
for (const imeth of [0, 1, 2, 5]) {
  gauq(NO_SID, UTS[0]!, 17, null, SWIEPH, imeth, GEOS[0]!, 0, 0);
  gauq(NO_SID, UTS[0]!, 0, 'Nosuchstar', SWIEPH, imeth, GEOS[0]!, 0, 0);
}
// Polar places: the Sun or a star does not rise or set (methods 2 to 5 give flag -1).
for (const geo of [[25, 78.2, 0], [15, 89, 0], [-70, -89.9, 2800], [20, 70, 0]] as Geo[]) {
  for (const [ipl, star] of [[0, null], [1, null], [0, 'Sirius'], [0, 'Polaris']] as const) {
    for (const imeth of [0, 2, 3, 5]) gauq(NO_SID, pick([2451716.75, 2451545], imeth), ipl, star, SWIEPH, imeth, geo, 0, 0);
  }
}

save('api_houses', cases);
const byFn: Record<string, number> = {};
let thrown = 0;
for (const c of cases as { f: string; o: { throws?: string } }[]) {
  byFn[c.f] = (byFn[c.f] ?? 0) + 1;
  if (c.o && typeof c.o === 'object' && 'throws' in c.o) thrown++;
}
console.log(cases.length, 'cases', byFn, 'thrown:', thrown);
