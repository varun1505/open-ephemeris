/** Fixtures for crates/open-ephemeris/tests/util.rs. Run: npx vite-node scripts/rust-fixtures/util.ts */
import * as U from '../../src/api/util.ts';
import { save } from './lib.ts';

/** A double as 16 hex digits, so the Rust test reads back the exact same value. */
const hx = (x: number) => { const b = Buffer.alloc(8); b.writeDoubleBE(x); return b.toString('hex'); };

const PI = Math.PI;
const I32_MAX = 2147483647, I32_MIN = -2147483648;
const DEGCS = 360000;

// --- angles (float inputs are hex, outputs are plain numbers) ---------------------
const degs = [-1e10, -720, -360.0000001, -360, -359.999, -180, -1e-15, -0, 0, 1e-15, 123.456, 179.99999999999997,
  180, 359.99999999999994, 360, 360.0000001, 540, 720, 1e10, NaN, Infinity];
const rads = [-1e6, -4 * PI, -2 * PI, -PI, -1e-17, -0, 0, 1e-17, 1, PI, 2 * PI - 4e-16, 2 * PI, 2 * PI + 1e-9, 3 * PI, 100, NaN];
const degPairs = [[10, 350], [350, 10], [180, 0], [0, 180], [0, 0], [-90, 270], [359.5, 0.5], [1e-15, 0], [0, 1e-15],
  [720.25, -0.25], [90, -90], [-90, 90], [179.99999999, 0], [0.1, 180.1], [270, 90], [45, 225], [225, 45], [123.4, 567.8], [NaN, 1]];
const radPairs = [[0.1, 6.2], [6.2, 0.1], [PI, 0], [0, PI], [0, 0], [-PI / 2, 3 * PI / 2], [1e-17, 0], [0, 1e-17],
  [PI / 2, -PI / 2], [-PI / 2, PI / 2], [3, 3 + PI], [3 + PI, 3], [10, -20], [1, 4.2], [NaN, 1]];
const one = (f: (x: number) => number, xs: number[]) => xs.map((x) => [hx(x), f(x)]);
const two = (f: (a: number, b: number) => number, ps: number[][]) => ps.map(([a, b]) => [hx(a!), hx(b!), f(a!, b!)]);

const d2lIn = [0, -0, 0.4, 0.49999999999999994, 0.5, 0.5000001, 1.5, 2.5, 3.4999, -0.4, -0.49999999999999994, -0.5, -1.5, -2.5,
  -2.5000001, 1000000.5, -123456.5, 2147483646.4, -2147483647.4, 77, -77];

// --- centiseconds (all integers) ---------------------------------------------------
const CS360 = 360 * DEGCS, CS180 = 180 * DEGCS;
const csList = [I32_MIN, -2 * CS360 - 1, -CS360 - 1, -CS360, -CS360 + 1, -CS180, -1, 0, 1, CS180 - 1, CS180, CS180 + 1,
  CS360 - 1, CS360, CS360 + 1, 2 * CS360 + 12345, I32_MAX];
const csPairs: number[][] = [];
for (const a of [I32_MIN, -CS360, -CS180, -1, 0, 1, 4567890, CS180 - 1, CS180, CS360 - 1, CS360, I32_MAX])
  for (const b of [I32_MIN, -CS180, -1, 0, 1, 4567891, CS180, CS360, I32_MAX]) csPairs.push([a, b]);

const SIGN = 30 * DEGCS;
const roundIn = [0, 1, 49, 50, 51, 99, 100, 149, 150, 151, -1, -49, -50, -51, -99, -100, -149, -150, -151,
  SIGN - 100, SIGN - 51, SIGN - 50, SIGN - 49, SIGN - 1, SIGN, SIGN + 49, SIGN + 50, 2 * SIGN - 30, 2 * SIGN, 5 * SIGN - 50,
  12 * SIGN - 1, 12 * SIGN, -SIGN - 50, -SIGN - 49, -SIGN, -SIGN + 20, -SIGN + 51, 13 * SIGN - 7, 123456789, I32_MAX, I32_MIN];

const dms = (d: number, m: number, s: number, cs = 0) => d * DEGCS + m * 6000 + s * 100 + cs;
const strIn = [0, 1, 49, 50, 99, 100, 5999, 6000, 6050, dms(4, 17, 36, 50), dms(9, 59, 59, 99), dms(10, 0, 0), dms(29, 59, 59, 99),
  dms(30, 0, 0), dms(34, 17, 36, 70), dms(8, 5, 0), dms(8, 5, 0, 49), dms(8, 5, 0, 50), dms(8, 4, 59, 50), dms(179, 59, 59, 50),
  dms(359, 59, 59, 99), dms(360, 0, 0), dms(12, 41, 19), dms(12, 41, 0), dms(12, 41, 0, 49), dms(23, 59, 59, 49), dms(23, 59, 59, 50),
  dms(24, 0, 0), dms(25, 1, 2), dms(123, 4, 5), I32_MAX];
const strAll = [...strIn, ...strIn.slice(1).map((x) => -x), I32_MIN];

const cs2lonlatstr: unknown[][] = [];
for (const c of strAll) for (const [p, m] of [['N', 'S'], ['E', 'W'], ['+', '-'], ['°', 'é']]) cs2lonlatstr.push([c, p, m, U.cs2lonlatstr(c, p!, m!)]);
const cs2timestr: unknown[][] = [];
for (const c of strAll) for (const sep of [':', '.', 'h', '°']) for (const sup of [false, true]) cs2timestr.push([c, sep, sup, U.cs2timestr(c, sep, sup)]);

// --- split_deg: every combination of the seven flag bits ----------------------------
const bits = [1, 2, 4, 8, 16, 32, 1024];
const flags: number[] = [];
for (let mask = 0; mask < 128; mask++) flags.push(bits.reduce((acc, b, i) => (mask & (1 << i) ? acc | b : acc), 0));
// Extra flag values: unknown bits set, and negative.
flags.push(64, 2048 | 8 | 1, -1, 1024 | 16 | 2 | 0x10000);
const NAK = 360 / 27;
const splitIn = [0, -0, 0.5, 0.00013888, 0.0001389, 0.00833, 0.0084, 1.9999999999, 5.5, 5.4999, 5.99166, 5.99167, 5.9999,
  13.3333, NAK, NAK - 1e-9, NAK - 0.0001, NAK - 0.005, 2 * NAK, 26 * NAK + 13.3, 27 * NAK - 1e-7,
  29.4, 29.5, 29.99, 29.9917, 29.99986, 29.99987, 29.9999999, 30, 30.0000001, 59.9999, 123.456, 329.99, 359.99, 359.99999,
  360, 400.25, 719.99999, 12345.678, -0.5, -0.0001389, -5.9999, -13.3334, -29.9999, -30, -123.456, -359.99999, -400.25];
const split_deg = splitIn.map((d) => [hx(d), flags.map((fl) => {
  const r = U.split_deg(d, fl);
  return [r.degree, r.minute, r.second, r.fraction, r.sign];
})]);

// --- cotrans -----------------------------------------------------------------------
const lons = [0, 45.5, 90, 123.456, 180, 270, 359.5, -30, 400];
const lats = [-90, -89.999, -45.2, 0, 23.4392911, 66.5607089, 89.999, 90];
const epss = [23.4392911, -23.4392911, 0, 90, -84.3];
const cotrans: number[][] = [];
const cotrans_sp: number[][] = [];
for (const lon of lons) for (const lat of lats) for (const eps of epss) {
  for (const r of lon === 123.456 ? [1, 0, 2.5, -1] : [1.3]) {
    const xpo: [number, number, number] = [lon, lat, r];
    cotrans.push([...xpo, eps, ...U.cotrans(xpo, eps)]);
  }
  for (const [dl, db, dr] of [[1.02, 0.11, 0.0012], [-0.53, -0.27, 0], [0, 0, 0]]) {
    const xpo: [number, number, number, number, number, number] = [lon, lat, 1.7, dl!, db!, dr!];
    cotrans_sp.push([...xpo, eps, ...U.cotrans_sp(xpo, eps)]);
  }
}

save('util', {
  degnorm: one(U.degnorm, degs),
  radnorm: one(U.radnorm, rads),
  difdegn: two(U.difdegn, degPairs),
  difdeg2n: two(U.difdeg2n, degPairs),
  difrad2n: two(U.difrad2n, radPairs),
  deg_midp: two(U.deg_midp, degPairs),
  rad_midp: two(U.rad_midp, radPairs),
  d2l: one(U.d2l, d2lIn),
  csnorm: csList.map((c) => [c, U.csnorm(c)]),
  difcsn: csPairs.map(([a, b]) => [a, b, U.difcsn(a!, b!)]),
  difcs2n: csPairs.map(([a, b]) => [a, b, U.difcs2n(a!, b!)]),
  csroundsec: roundIn.map((c) => [c, U.csroundsec(c)]),
  cs2degstr: strAll.map((c) => [c, U.cs2degstr(c)]),
  cs2lonlatstr,
  cs2timestr,
  split: U.SPLIT,
  split_flags: flags,
  split_deg,
  cotrans,
  cotrans_sp,
});
