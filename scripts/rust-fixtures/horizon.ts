/** Fixtures for crates/open-ephemeris/tests/horizon.rs. Run: npx vite-node scripts/rust-fixtures/horizon.ts */
import { save } from './lib.ts';
import {
  equToHor, extendedRefraction, horToEqu, horizonDip, pressureAtHeight, refracExtended, refracSimple,
} from '../../src/core/horizon.ts';

// Altitudes: a regular sweep from -5 to 90, plus the break points of both models.
const alts: number[] = [];
for (let h = -5; h <= 90; h += 5) alts.push(h);
alts.push(-5.11, -4.4, -2.5, -1, -0.6, -0.5, -0.1, 0.1, 0.5, 1, 2, 14.999, 15.001, 17.9, 17.904104732887,
  17.91, 89, 89.9, 89.92, 89.95, 89.99, 91, 120, 180, 200);
const presses = [0, 1013.25, 1010, 500, 80, 1100];
const temps = [-40, 0, 10, 15, 45];

// Each row is the inputs followed by the output.
const refrac_simple: number[][] = [];
for (const h of alts) for (const p of [0, 1013.25, 500]) for (const t of [-40, 10, 45]) for (const flag of [0, 1, 2]) {
  if (flag === 2 && (p !== 1013.25 || t !== 10)) continue;
  refrac_simple.push([h, p, t, flag, refracSimple(h, p, t, flag)]);
}

const extended_refraction: number[][] = [];
for (const h of alts) for (const p of [0, 1013.25, 80, 600]) for (const t of [-40, 10, 45])
  extended_refraction.push([h, p, t, extendedRefraction(h, p, t)]);

const geoalts = [0, 1, 10, 100, 500, 1000, 2000, 5000, -10];
const lapses = [0.0065, 0, 0.0034, -0.01, 0.01, 0.5];
const horizon_dip: number[][] = [];
for (const g of geoalts) for (const p of [0, 1013.25, 500]) for (const t of [-40, 15]) for (const l of lapses)
  horizon_dip.push([g, p, t, l, horizonDip(g, p, t, l)]);

const refrac_extended: number[][] = [];
const exAlts = [-5, -3, -2, -1.2, -1, -0.7, -0.5, -0.2, 0, 0.3, 1, 5, 17.9, 17.91, 45, 89.5, 90, 95, 120, 185];
for (const h of exAlts) for (const g of [0, 100, 2000, 5000]) for (const p of [0, 1013.25])
  for (const [t, l] of [[15, 0.0065], [-30, 0.0034], [40, 0]] as const) for (const flag of [0, 1]) {
    const r = refracExtended(h, g, p, t, l, flag);
    refrac_extended.push([h, g, p, t, l, flag, r.data, ...r.extended]);
  }
// A flag that is neither constant behaves as SE_APP_TO_TRUE.
for (const h of [-1, 0.5, 30]) {
  const r = refracExtended(h, 300, 1000, 10, 0.0065, 7);
  refrac_extended.push([h, 300, 1000, 10, 0.0065, 7, r.data, ...r.extended]);
}

const pressure_at_height = [-500, 0, 1, 100, 1000, 5000, 8848, 44000, 44307.692307692305, 50000]
  .map((h) => [h, pressureAtHeight(h)]);

const lsts = [0, 123.4567, -45.25];
const lats = [-90, -45.3, 0, 28.6139, 66.56, 90];
const equ_to_hor: number[][] = [];
for (const lst of lsts) for (const lat of lats) for (const ra of [0, 90.7, 123.4567, 359.2])
  for (const dec of [-90, -23.44, 0, 45.3, 89.9, 90]) equ_to_hor.push([lst, lat, ra, dec, ...equToHor(lst, lat, ra, dec)]);
const hor_to_equ: number[][] = [];
for (const lst of lsts) for (const lat of lats) for (const az of [0, 90, 179.99, 217.3, 359.99])
  for (const alt of [-90, -30.5, 0, 12.3, 60, 90]) hor_to_equ.push([lst, lat, az, alt, ...horToEqu(lst, lat, az, alt)]);
// NaN goes through the clamp before asin.
equ_to_hor.push([10, 20, NaN, 5, ...equToHor(10, 20, NaN, 5)]);
hor_to_equ.push([10, 20, 30, NaN, ...horToEqu(10, 20, 30, NaN)]);

const out = { refrac_simple, extended_refraction, horizon_dip, refrac_extended, pressure_at_height, equ_to_hor, hor_to_equ };
save('horizon', out);
