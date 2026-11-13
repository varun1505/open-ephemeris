/**
 * Fixtures for crates/open-ephemeris/tests/engine_astronomy.rs.
 *
 * The cases are run in the order they are written, and the Rust test runs them
 * in the same order: Astronomy Engine keeps caches (Earth tilt, sidereal time,
 * Pluto segments), so the order is part of the input.
 */
import { writeFileSync } from 'node:fs';
import * as AE from 'astronomy-engine';
import { createAstronomyEngine } from '../../src/engine/index.ts';
import type { EngineBody } from '../../src/engine/index.ts';
import { J2000 } from '../../src/core/math.ts';

const engine = createAstronomyEngine();

// `tt_bits` is the IEEE 754 bit pattern of `tt` in hex. The Rust test reads the
// time from it: serde_json (without its `float_roundtrip` feature) can parse a
// 17-digit decimal one unit in the last place off, and one such unit of a
// Julian day moves Mercury by 1e-11 AU.
type Case = { tt: number; tt_bits: string; out: number[] } & (
  | { fn: 'heliocentric'; body: string }
  | { fn: 'sun_barycentric' }
  | { fn: 'geocentric_moon' }
  | { fn: 'observer_state'; lat: number; lon: number; alt: number }
);

const cases: Case[] = [];
const bits = (x: number) => new DataView(new Float64Array([x]).buffer).getBigUint64(0, true).toString(16).padStart(16, '0');
const flat = (s: { pos: readonly number[]; vel: readonly number[] }) => [...s.pos, ...s.vel];

const helio = (body: string, tt: number) =>
  cases.push({ fn: 'heliocentric', body, tt, tt_bits: bits(tt), out: flat(engine.heliocentric(body as EngineBody, tt)) });
const sunBary = (tt: number) => cases.push({ fn: 'sun_barycentric', tt, tt_bits: bits(tt), out: flat(engine.sunBarycentric(tt)) });
const moon = (tt: number) => cases.push({ fn: 'geocentric_moon', tt, tt_bits: bits(tt), out: flat(engine.geocentricMoon(tt)) });
const observer = (tt: number, lat: number, lon: number, alt: number) => {
  const time = AE.AstroTime.FromTerrestrialTime(tt - J2000);
  const s = AE.ObserverState(time, new AE.Observer(lat, lon, alt), false);
  cases.push({ fn: 'observer_state', tt, tt_bits: bits(tt), lat, lon, alt, out: [s.x, s.y, s.z, s.vx, s.vy, s.vz] });
};

// A fixed pseudo-random sequence.
let seed = 20261114;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

const YEAR = 365.25;
const [lo, hi] = engine.range;

// Dates: the whole range, dense in 1800-2200, exact J2000, both ends.
const dates: number[] = [J2000, lo, hi, J2000 + 0.5, J2000 - 0.5, 2451544.5, 2460000.123456];
for (let y = -3000; y <= 3000; y += 250) dates.push(J2000 + y * YEAR + 17.3 * (y / 250));
for (let y = -200; y <= 200; y += 12.5) dates.push(J2000 + y * YEAR + 0.31);
for (let i = 0; i < 12; ++i) dates.push(lo + rnd() * (hi - lo));
for (let i = 0; i < 12; ++i) dates.push(J2000 + (rnd() - 0.5) * 400 * YEAR);

const VSOP = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];

for (const tt of dates) {
  helio('Sun', tt);
  for (const b of VSOP) helio(b, tt);
  helio('Moon', tt);
  sunBary(tt);
  moon(tt);
}

// Pluto. The state table covers J2000 -730000 .. +730000 days in 50 segments
// of 29200 days. Outside it the engine integrates step by step from the end.
const T0 = J2000 - 730000, T1 = J2000 + 730000;
const plutoDates: number[] = [
  // jump between far-apart dates
  J2000, T1 - 5, T0 + 5, J2000 + 100000, J2000 - 400000, J2000 + 1, J2000 + 650000.5, J2000 - 650000.5,
  // table boundaries and segment boundaries
  T0, T1, T0 + 1e-6, T1 - 1e-6, T0 - 1e-6, T1 + 1e-6, T0 - 1, T1 + 1,
  T0 + 29200, T0 + 29200 - 1e-3, T0 + 29200 + 1e-3, J2000 + 29200, J2000 - 29200, J2000 + 14600,
  // step boundaries inside a segment (146 days)
  J2000 + 146, J2000 + 145.999, J2000 + 146.001, J2000 + 73, J2000 + 29200 - 146, J2000 + 29199.9,
  // outside the table: one step, exactly n steps, many steps, the ends of the range
  T0 - 100, T1 + 100, T0 - 146, T1 + 146, T0 - 146 * 3, T1 + 146 * 3, T0 - 1000.25, T1 + 1000.25,
  T0 - 50000, T1 + 50000, lo, hi,
  // back inside, segments already cached
  J2000 + 0.25, J2000 + 100000.75, T0 + 5.5,
];
for (let y = -200; y <= 200; y += 25) plutoDates.push(J2000 + y * YEAR + 0.77);
for (let i = 0; i < 20; ++i) plutoDates.push(T0 + rnd() * (T1 - T0));
for (let i = 0; i < 4; ++i) plutoDates.push(lo + rnd() * (T0 - lo), T1 + rnd() * (hi - T1));
for (const tt of plutoDates) helio('Pluto', tt);

// Observers.
const places: [number, number, number][] = [
  [0, 0, 0], [90, 0, 0], [-90, 0, 0], [90, 123, 2835], [-90, -45, 2835],
  [51.4769, -0.0005, 46], [18.5204, 73.8567, 560], [-33.8688, 151.2093, 58], [-54.8019, -68.303, 0],
  [27.9881, 86.925, 8000], [64.1466, -21.9426, 0], [0, 180, 0], [0, -180, 0], [0, 190, 100],
  [35.6762, 359.5, 40], [-0.001, 720.25, 4000], [45, -359.9, 1234.5], [89.999, 10, 0], [-89.999, 270, 3000],
];
const obsDates: number[] = [J2000, lo, hi, 2460000.123456, 2451544.5];
for (let y = -3000; y <= 3000; y += 600) obsDates.push(J2000 + y * YEAR + 3.7);
for (let y = -200; y <= 200; y += 40) obsDates.push(J2000 + y * YEAR + 0.61);
for (let i = 0; i < 8; ++i) obsDates.push(J2000 + (rnd() - 0.5) * 400 * YEAR);
let p = 0;
for (const tt of obsDates) {
  for (let k = 0; k < 5; ++k) {
    const [lat, lon, alt] = places[p++ % places.length];
    observer(tt, lat, lon, alt);
  }
}
// Astronomy Engine reuses the Earth tilt (nutation) of the last call when the
// new time is within 1e-6 days of it. These times are that close together.
const base = 2459000.5;
for (const d of [0, 4e-7, 9e-7, 1.3e-6, 1.5e-6, 3e-6, 3.5e-6, 0, 2e-7, -6e-7]) observer(base + d, 18.5204, 73.8567, 560);
// The same time twice: the sidereal time comes from its cache.
observer(2455000.25, -33.8688, 151.2093, 58);
observer(2455000.25, 51.4769, -0.0005, 46);

const url = new URL('../../crates/open-ephemeris/tests/fixtures/engine_astronomy.json', import.meta.url);
writeFileSync(url, JSON.stringify(cases) + '\n');
console.log(`${cases.length} cases`);
