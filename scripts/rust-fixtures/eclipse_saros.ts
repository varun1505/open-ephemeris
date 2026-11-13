/** Fixtures for crates/open-ephemeris/tests/eclipse_saros.rs. Run: npx vite-node scripts/rust-fixtures/eclipse_saros.ts */
import { save } from './lib.ts';
import { NO_SAROS, lunarSaros, solarSaros } from '../../src/core/eclipse-saros.ts';
import { LUNAR_SAROS_START, SOLAR_SAROS_START } from '../../src/core/eclipse-saros-data.ts';

/** A double as 16 hex digits, so the Rust test reads back the exact same value. */
const hx = (x: number) => { const b = Buffer.alloc(8); b.writeDoubleBE(x); return b.toString('hex'); };

const SAROS_DAYS = 223 * 29.530588861;
const jds: number[] = [];

// Around members of chosen series, on and near the edge of the 2-day window.
const offsets = [0, 0.5, -0.5, 1.999, -1.999, 1.9999999, -1.9999999, 2, -2, 2.0000001, -2.0000001, 2.5, -3, 10];
for (const starts of [SOLAR_SAROS_START, LUNAR_SAROS_START])
  for (const i of [0, 12, 57, 144, starts.length - 1])
    for (const n of [0, 1, 35, 71, 150]) for (const off of offsets) jds.push(starts[i]! + n * SAROS_DAYS + off);
// Just before the start of a series: n rounds to -0 (still member 1) or to -1 (skipped).
for (const starts of [SOLAR_SAROS_START, LUNAR_SAROS_START]) for (const i of [0, 12, 180 % starts.length])
  for (const off of [-1, -3291, -3292.6, -3292.7, -3293, -6584, -6585.32, -6587]) jds.push(starts[i]! + off);
// Before the first series, far after the last, and not a number.
jds.push(-1e7, -1e6, 0, 100000, 600000, 641884.4, 641884.6, 2753839.5, 3e6, 4e6, 5e6, 1e7, 1e9, 1e15, NaN, Infinity, -Infinity);
// Real eclipses: solar 1999-08-11, 2023-10-14, 2024-04-08, 2027-08-02; lunar 2000-01-21, 2022-11-08, 2025-03-14.
jds.push(2451401.9604, 2460232.25, 2460409.2601, 2461619.9218, 2451564.6979, 2459891.9583, 2460748.7911);
// Mean new moons and full moons over 32 years, and a plain sweep over 5000 years.
for (let k = -200; k < 200; k++) { jds.push(2451550.26 + 29.530588861 * k); jds.push(2451550.26 + 29.530588861 * (k + 0.5)); }
for (let jd = 990000.25; jd < 2820000; jd += 9131.77) jds.push(jd);

const cases = jds.map((jd) => [hx(jd), ...solarSaros(jd), ...lunarSaros(jd)]);
save('eclipse_saros', { no_saros: NO_SAROS, cases });
const hit = (f: (jd: number) => [number, number]) => jds.filter((jd) => f(jd)[0] !== NO_SAROS).length;
console.log(`${jds.length} dates, solar hits ${hit(solarSaros)}, lunar hits ${hit(lunarSaros)}`);
