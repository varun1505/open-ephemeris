// Writes crates/open-ephemeris/tests/fixtures/houses.json: inputs and outputs of
// src/core/houses.ts, for the Rust port to compare against.
//
// Run from the repo root: npx vite-node scripts/rust-fixtures/houses.ts
//
// The cases are one ordered list. The Rust test replays them in the same
// order, because housePosition for the Sunshine systems reads the Sun
// declination left behind by the last computeHouses('I' | 'i') call.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ARMC_RATE, Frame, ascendant, computeHouses, cusps, houseNameOf, housePosition, lonToDec, lonToRa,
  normaliseSystem, points, rawAscendant, raToLon, sunshine,
} from '../../src/core/houses.ts';

type Case = { f: string; a: unknown[]; o: unknown };
const cases: Case[] = [];
const add = (f: string, a: unknown[], o: unknown) => { cases.push({ f, a, o }); };

/** Every letter in KNOWN, plus one letter the code does not know. */
const SYSTEMS = [...'ABCDEFGHIJKLMNOPQRSTUVWXY', 'i', 'Z'];
// 66.5 and 66.6 lie on the two sides of the polar circle for eps = 23.44.
const LATS = [0, 23.4, -23.4, 45, -45, 60, -60, 66.5, -66.5, 66.6, -66.6, 80, -80, 89.9, -89.9, 90, -90];
const ARMCS = [0, 12.3, 30, 45, 90, 101.7, 135, 180, 200.2, 225, 270, 288.8, 315, 359.9];
const EPS_MAIN = 23.44;
const EPS_OTHER = [23.4392911, 22, 24.5, 0, 30, 23.44];
// None of these adds up to 90 with a latitude above: that case is tested on its own below.
const SUN_DECS = [23.44, -23.44, 10.3, -15, 0, 20.1, -5.5];
const pick = <T>(list: T[], i: number): T => list[((i % list.length) + list.length) % list.length]!;
/** Obliquity for a case: the main value near the polar circle, a mix elsewhere. */
const epsFor = (phi: number, i: number) => (Math.abs(Math.abs(phi) - 66.55) < 0.1 || i % 3 !== 0 ? EPS_MAIN : pick(EPS_OTHER, i));

// --- Small functions -------------------------------------------------------

add('ARMC_RATE', [], ARMC_RATE);

let k = 0;
for (const phi of LATS) {
  for (let j = 0; j < 2; j++, k++) {
    const armc = pick(ARMCS, k * 5 + j), eps = epsFor(phi, k);
    add('rawAscendant', [armc, phi, eps], rawAscendant(armc, phi, eps));
    add('ascendant', [armc, phi, eps], ascendant(armc, phi, eps));
    const p = points(armc, phi, eps);
    add('points', [armc, phi, eps], [p.asc, p.mc, p.armc, p.vertex, p.equasc, p.coasc1, p.coasc2, p.polasc]);
  }
}
// Arguments outside 0..360 as well.
for (const x of [...ARMCS, -40, 400, 725.5]) {
  for (const eps of [EPS_MAIN, 0, 30]) {
    add('raToLon', [x, eps], raToLon(x, eps));
    add('lonToRa', [x, eps], lonToRa(x, eps));
    add('lonToDec', [x, eps], lonToDec(x, eps));
  }
}

// Frame: the fields and every method.
const DIRS: [number, number, number][] = [
  [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.6, -0.48, 0.64], [-0.36, 0.8, -0.48], [0.1, 0.2, -0.97], [-0.7, -0.7, 0.14],
];
k = 0;
for (const phi of LATS) {
  {
    k++;
    const armc = pick(ARMCS, k * 3 + 1), eps = epsFor(phi, k + 1);
    const d = pick(DIRS, k), hint = pick(DIRS, k + 3);
    const dec = pick(SUN_DECS, k), h = pick([-170, -60, 0, 35, 95, 180], k);
    const fr = new Frame(armc, phi, eps);
    add('frame', [armc, phi, eps, d, hint, dec, h], {
      n: fr.N, z: fr.Z, e: fr.E, eclPole: fr.eclPole, armc: fr.armc, phi: fr.phi, eps: fr.eps,
      lon: fr.lon(d), cut: fr.cut(d, hint), nsEast: fr.nsCircle(d, false), nsWest: fr.nsCircle(d, true),
      parallel: fr.parallel(dec, h),
    });
    const p = points(armc, phi, eps);
    add('sunshine', [armc, phi, eps, dec, p.mc, p.asc], sunshine(fr, dec, p.mc, p.asc));
  }
}

for (const s of [...SYSTEMS, 'a', 'g', 'p', 'y', 'z', 'I', 'iX', 'Ix', 'koch', 'Placidus', '', ' ', '1', 'ı', 'ſ', 'ß', 'é', 'K', '😀']) {
  add('normaliseSystem', [s], normaliseSystem(s));
  add('houseNameOf', [s], houseNameOf(s));
}

// --- housePosition before any Sunshine house call: the stored declination is 0.

for (const sys of ['I', 'i']) {
  for (const [armc, phi, lon, lat] of [[45, 45, 77.7, 0], [200.2, -23.4, 311.1, 5], [288.8, 60, 15, -5]] as const) {
    add('housePosition', [sys, armc, phi, EPS_MAIN, lon, lat], housePosition(sys, armc, phi, EPS_MAIN, lon, lat));
  }
}

// --- cusps -----------------------------------------------------------------

const cuspCase = (sys: string, armc: number, phi: number, eps: number, sunDec: number) => {
  const r = cusps(sys, armc, phi, eps, sunDec);
  add('cusps', [sys, armc, phi, eps, sunDec], { c: r.cusps, pf: r.polarFallback, mc: r.mc, asc: r.asc });
  return r;
};

/** An ARMC from the list where the ascendant has to be turned, if there is one. */
const flippedArmc = (phi: number, eps: number, start: number): number | undefined => {
  for (let j = 0; j < ARMCS.length; j++) {
    const armc = pick(ARMCS, start + j);
    const raw = rawAscendant(armc, phi, eps), asc = ascendant(armc, phi, eps);
    if (Math.abs(((raw - asc + 540) % 360) - 180) > 90) return armc;
  }
  return undefined;
};

const coverage: Record<string, { n: number; flipped: number; fallback: number }> = {};
SYSTEMS.forEach((sys, si) => {
  const cov = coverage[sys] = { n: 0, flipped: 0, fallback: 0 };
  const note = (r: { polarFallback: boolean; asc: number }, armc: number, phi: number, eps: number) => {
    cov.n++;
    if (r.polarFallback) cov.fallback++;
    if (Math.abs(((rawAscendant(armc, phi, eps) - r.asc + 540) % 360) - 180) > 90) cov.flipped++;
  };
  LATS.forEach((phi, li) => {
    const i = si * 7 + li * 3;
    const armc = pick(ARMCS, i), eps = epsFor(phi, si + li);
    // The Sunshine systems get a Sun declination in every case, the others now and then.
    const sunDec = sys === 'I' || sys === 'i' || li % 4 === 0 ? pick(SUN_DECS, si + li) : 0;
    note(cuspCase(sys, armc, phi, eps, sunDec), armc, phi, eps);
  });
  // Inside the polar circles, at an ARMC where the ascendant is turned.
  for (const phi of [80]) {
    const armc = flippedArmc(phi, EPS_MAIN, si);
    if (armc === undefined) continue;
    const sunDec = sys === 'I' || sys === 'i' ? pick(SUN_DECS, si + phi) : 0;
    note(cuspCase(sys, armc, phi, EPS_MAIN, sunDec), armc, phi, EPS_MAIN);
  }
});
// Sunshine special cases: the Sun's parallel touches the horizon (tan phi tan dec = 1),
// in both hemispheres, and a circumpolar Sun at a moderate latitude.
// Only 45/45 is used for the touching case. There the result hangs on the last
// bit of tan(45 deg), which every maths library rounds the same way. Other
// pairs (60/30, 80/10) differ between V8 and the system libm in that last bit,
// and asin near 1 turns that into a difference of about 1e-7 degrees.
for (const sys of ['I', 'i']) {
  for (const [phi, dec] of [[45, 45], [-45, 45], [45, -45], [-45, -45], [70, 23.4], [70, -23.4], [-70, 23.4], [-70, -23.4]] as const) {
    cuspCase(sys, phi > 0 ? 12.3 : 200.2, phi, EPS_MAIN, dec);
  }
}

// --- computeHouses ---------------------------------------------------------

const houseCase = (arg: string, armc: number, phi: number, eps: number, sunDec: number, speeds: boolean) => {
  const r = computeHouses(arg, armc, phi, eps, sunDec, speeds);
  add('computeHouses', [arg, armc, phi, eps, sunDec, speeds], r);
};
const HOUSE_LATS = [45, -23.4, 66.6, 0, -80, 60, 66.5, -66.6, 89.9, -90, 23.4, -45, 80, -60, 90, -66.5, -89.9];
SYSTEMS.forEach((sys, si) => {
  for (let j = 0; j < 4; j++) {
    const i = si * 5 + j;
    const phi = pick(HOUSE_LATS, si * 4 + j), armc = pick(ARMCS, i * 3 + 2), eps = epsFor(phi, i);
    const sunDec = sys === 'I' || sys === 'i' || j === 2 ? pick(SUN_DECS, i) : 0;
    houseCase(sys, armc, phi, eps, sunDec, j % 2 === 0);
  }
});
// Raw arguments: lower case, long names, empty, and the 36-sector switch.
for (const arg of ['g', 'p', 'koch', 'Gauquelin', '', 'ı', 'z', 'iX', 'r']) {
  houseCase(arg, 101.7, 45, EPS_MAIN, 10, true);
  houseCase(arg, 288.8, 70, EPS_MAIN, -15, false);
}
// Zero obliquity: Placidus and Gauquelin give up, Koch does not.
for (const arg of ['P', 'G', 'K']) {
  houseCase(arg, 45, 45, 0, 0, true);
  houseCase(arg, 200.2, 90, 0, 0, true);
}
// Gauquelin with speeds, 36 sectors, away from the polar circle.
for (const [armc, phi] of [[12.3, 45], [225, -23.4], [315, 60], [90, 0]] as const) houseCase('G', armc, phi, EPS_MAIN, 0, true);

// --- housePosition ---------------------------------------------------------

const BODY_LONS = [0, 15, 29.9999999, 30, 77.7, 90, 123.4, 180, 200, 270, 311.1, 359.99];
const BODY_LATS = [0, 0, 5, -5, 1.5, -30, 0, 60, -1.5, 85, 0, -85];
const posCase = (sys: string, armc: number, phi: number, eps: number, lon: number, lat: number) => {
  add('housePosition', [sys, armc, phi, eps, lon, lat], housePosition(sys, armc, phi, eps, lon, lat));
};
SYSTEMS.forEach((sys, si) => {
  LATS.forEach((phi, li) => {
    const i = si * 11 + li * 5;
    const armc = pick(ARMCS, i), eps = epsFor(phi, si + li + 1);
    if (sys === 'I' || sys === 'i') {
      // At the poles every Sunshine cusp sits at 0 or 180 degrees and the
      // position is decided by rounding noise in the last bit: skip it.
      if (Math.abs(phi) === 90) return;
      // Leave a Sun declination behind, as a real caller would.
      houseCase(li % 2 === 0 ? 'I' : 'i', armc, phi, eps, pick(SUN_DECS, si + li), false);
    }
    posCase(sys, armc, phi, eps, pick(BODY_LONS, i), pick(BODY_LATS, i + si));
  });
  // A body on a cusp, and on the ascendant. Exactly on it for the systems
  // that nudge the body forward. For the others the house is decided by the
  // last bit there, so the body goes a hair inside the house.
  const onCusp = 'AEDVOS'.includes(sys) ? 0 : 1e-6;
  for (const [armc, phi] of [[45, 45], [200.2, -60]] as const) {
    const r = cusps(sys, armc, phi, EPS_MAIN, 0);
    posCase(sys, armc, phi, EPS_MAIN, r.cusps[5]! + onCusp, 0);
    posCase(sys, armc, phi, EPS_MAIN, r.asc + onCusp, 0);
  }
});
// Raw arguments are normalised here too.
for (const arg of ['p', 'koch', '', 'z', 'g']) posCase(arg, 135, 45, EPS_MAIN, 123.4, 1.5);

// --- Write -----------------------------------------------------------------

const text = JSON.stringify(cases, (_key, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));
const path = fileURLToPath(new URL('../../crates/open-ephemeris/tests/fixtures/houses.json', import.meta.url));
writeFileSync(path, text + '\n');

const byFn: Record<string, number> = {};
for (const c of cases) byFn[c.f] = (byFn[c.f] ?? 0) + 1;
console.log(`${cases.length} cases, ${(text.length / 1024).toFixed(0)} KB`, byFn);
console.log('cusps coverage (cases / flipped / fallback):',
  Object.entries(coverage).map(([s, c]) => `${s}:${c.n}/${c.flipped}/${c.fallback}`).join(' '));
