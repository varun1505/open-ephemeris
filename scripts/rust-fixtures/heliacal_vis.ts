/** Fixtures for crates/open-ephemeris/tests/heliacal_vis.rs. Run: npx vite-node scripts/rust-fixtures/heliacal_vis.ts */
import {
  airmass, extinction, limitingMagnitude, seasonAngle, skyBrightness,
  type Atmosphere, type Observer, type SkyInput,
} from '../../src/core/heliacal-vis.ts';
import { save } from './lib.ts';

// Rows are plain number lists: inputs first, then outputs. Booleans are 0 or 1.

const dates = [[1, 1], [3, 21], [6, 21.5], [10, 15], [12, 31]];
const season_angle = dates.map(([m, d]) => [m!, d!, seasonAngle(m!, d!)]);

// Atmospheres: press, temp, rh, vr. vr >= 1 is a range in km; below 1 the aerosol model is used.
const atms: Atmosphere[] = [
  { press: 1013.25, temp: 15, rh: 40, vr: 0 },
  { press: 1000, temp: -10, rh: 0, vr: 0.2 },
  { press: 900, temp: 30, rh: 100, vr: 0.999 },
  { press: 1013.25, temp: 25, rh: 80, vr: 1 },
  { press: 1013.25, temp: 5, rh: 99.99995, vr: 40 },
  { press: 1013.25, temp: 20, rh: -5, vr: 0 },
];
const extinction_rows: number[][] = [];
for (const h of [0, 350, 3000]) for (const lat of [-60, -0.5, 0, 35.2]) for (const [m, d] of dates.slice(0, 4))
  for (const atm of atms) for (const altSun of [10, -12, -13.5, -18, -40]) {
    const e = extinction(h, lat, m!, d!, atm, altSun);
    extinction_rows.push([h, lat, m!, d!, atm.press, atm.temp, atm.rh, atm.vr, altSun, e.r, e.a, e.o, e.w, e.total]);
  }
// NaN in the humidity and in the Sun's altitude.
for (const [rh, altSun] of [[NaN, -5], [50, NaN]]) {
  const atm = { press: 1013.25, temp: 15, rh: rh!, vr: 0 };
  const e = extinction(100, 30, 5, 5, atm, altSun!);
  extinction_rows.push([100, 30, 5, 5, atm.press, atm.temp, atm.rh, atm.vr, altSun!, e.r, e.a, e.o, e.w, e.total]);
}

const airmass_rows = [-20, 0, 10, 30, 60, 80, 85, 89, 89.9, 90, 90.1, 95, 120, 180, NaN].map((z) => [z, airmass(z)]);

// Deterministic picks from the option lists (a small linear congruential generator).
let seed = 12345;
const pick = <T>(xs: readonly T[]): T => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return xs[(seed >>> 8) % xs.length]!;
};
const sky_brightness: number[][] = [];
const skyRow = (s: SkyInput) => sky_brightness.push([
  s.altO, s.altS, s.altM, s.rhoS, s.rhoM, s.moonPhase, s.k, s.year, +s.dark, +s.noMoon, skyBrightness(s),
]);
for (let i = 0; i < 400; i++) {
  skyRow({
    altO: pick([-2, 0, 1, 5, 9.9, 10, 10.1, 30, 45, 89, 90]),
    altS: pick([-40, -18, -12, -8, -4, -1, 0, 0.5, 5, 20, 60]),
    altM: pick([-10, -0.1, 0, 0.1, 5, 30, 75]),
    rhoS: pick([0, 0.1, 0.25, 0.3, 5, 30, 90, 120, 179]),
    rhoM: pick([0, 0.2, 0.25, 1, 20, 60, 110, 170]),
    moonPhase: pick([0, 5, -45, 90, -135, 180]),
    k: pick([0.12, 0.2, 0.35, 0.8]),
    year: pick([1900, 1992, 1997.5, 2000.37, 2024.9]),
    dark: pick([false, false, true]),
    noMoon: pick([false, false, true]),
  });
}
// Every dark / noMoon pair on one fixed sky, and a NaN distance to the Sun.
const base: SkyInput = { altO: 12, altS: -6, altM: 25, rhoS: 40, rhoM: 70, moonPhase: 60, k: 0.25, year: 2010, dark: false, noMoon: false };
for (const dark of [false, true]) for (const noMoon of [false, true]) skyRow({ ...base, dark, noMoon });
skyRow({ ...base, rhoS: NaN });
skyRow({ ...base, rhoM: NaN });
skyRow({ ...base, altO: NaN });

const observers: Observer[] = [
  { age: 23, snellen: 1, binocular: true, mag: 1, aperture: 7, trans: 1 },
  { age: 36, snellen: 1, binocular: false, mag: 1, aperture: 7, trans: 1 },
  { age: 72, snellen: 0.6, binocular: true, mag: 1, aperture: 7, trans: 1 },
  { age: 12, snellen: 1.6, binocular: false, mag: 10, aperture: 50, trans: 0.8 },
];
const limiting_magnitude: number[][] = [];
// Brightness on both sides of the day/night vision switch (10^3.17 = 1479.1 nL), and odd values.
for (const b of [0, 1e-3, 0.5, 60, 180, 1000, 1479, 1479.2, 1e4, 3e5, 1e7, 1e9, 4e9, -1, NaN])
  for (const [k, x] of [[0.2, 1], [0.25, 5.6], [0.6, 38], [0, 1]]) for (const o of observers) for (const bv of [0, 0.65, 1.8, -0.3]) {
    const r = limitingMagnitude(b, k!, x!, o, bv);
    limiting_magnitude.push([b, k!, x!, o.age, o.snellen, +o.binocular, o.mag, o.aperture, o.trans, bv, r.mag, +r.scotopic]);
  }

save('heliacal_vis', { season_angle, extinction: extinction_rows, airmass: airmass_rows, sky_brightness, limiting_magnitude });
