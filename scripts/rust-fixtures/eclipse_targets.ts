/** Targets shared by the eclipse fixture scripts. The Rust tests rebuild them from `spec`. */
import { DEG, type Vec3 } from '../../src/core/math.ts';
import { PLANET_RADIUS, SUN_TARGET, type Target } from '../../src/core/eclipse-geom.ts';
import { julday } from '../../src/core/time.ts';

/**
 * A made-up star near Regulus that drifts slowly, so the Moon occults it in
 * some years. The Rust tests use the same formula.
 */
export function synthDir(tt: number): Vec3 {
  const ra = (152.093 + 3.8e-5 * (tt - 2451545)) * DEG, dec = (11.967 - 1.3e-5 * (tt - 2451545)) * DEG;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}

export const planet = (ipl: number): Target => ({ ipl, star: null, radius: PLANET_RADIUS[ipl] ?? 0 });
export const SYNTH: Target = { ipl: -1, star: 'Synth', radius: 0, starDir: synthDir };
/** Same direction under another name: must not share cache entries with SYNTH. */
export const SYNTH2: Target = { ipl: -1, star: 'Other', radius: 0, starDir: (tt) => synthDir(tt + 40000) };
/** An empty star name counts as "no star". */
export const SUN_EMPTY: Target = { ipl: 0, star: '', radius: 696000 };

/** What the Rust test needs to rebuild a target: [ipl, star name or null, radius, 0 none / 1 synthDir / 2 shifted synthDir]. */
export const spec = (t: Target): unknown[] => [t.ipl, t.star, t.radius, t === SYNTH ? 1 : t === SYNTH2 ? 2 : 0];

export const TARGETS: Target[] = [
  SUN_TARGET, planet(2), planet(3), planet(4), planet(5), planet(6), planet(7), planet(8), planet(9),
  planet(10), planet(11), planet(12), SYNTH, SYNTH2, SUN_EMPTY,
];

const jd = (y: number, m: number, d: number, h: number) => julday(y, m, d, h, 1);
/** Solar eclipses, about the UT of greatest eclipse. */
export const ECLIPSES: [string, number][] = [
  ['1999-08-11 total', jd(1999, 8, 11, 11.05)],
  ['2017-08-21 total', jd(2017, 8, 21, 18.43)],
  ['2024-04-08 total', jd(2024, 4, 8, 18.29)],
  ['2023-10-14 annular', jd(2023, 10, 14, 18.0)],
  ['2013-11-03 hybrid', jd(2013, 11, 3, 12.77)],
  ['2018-07-13 partial south', jd(2018, 7, 13, 3.02)],
  ['2022-10-25 partial north', jd(2022, 10, 25, 11.0)],
  ['2011-01-04 partial north', jd(2011, 1, 4, 8.85)],
  ['2014-04-29 annular non-central', jd(2014, 4, 29, 6.06)],
  ['1967-11-02 total non-central', jd(1967, 11, 2, 5.63)],
];
