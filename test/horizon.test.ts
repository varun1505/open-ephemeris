/**
 * azalt, azalt_rev, refrac, refrac_extended, rise_trans, rise_trans_true_hor
 * against sweph. Imports only the horizon and settings APIs, so other
 * modules' work in progress cannot break these tests.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as horizon from '../src/api/horizon.ts';
import * as settings from '../src/api/settings.ts';

const require = createRequire(import.meta.url);
const ref = require('sweph') as typeof import('sweph');
const C = ref.constants;
const EPHE = fileURLToPath(new URL('./ephe/', import.meta.url));
ref.set_ephe_path(EPHE);
const ours = { ...horizon, ...settings };
/** Star rise times need sweph's star file for reference values. */
const HAS_STARS = existsSync(EPHE + 'sefstars.txt');

type Geo = [number, number, number];
const report: string[] = [];
afterAll(() => { console.log('\n' + report.join('\n')); });

const angDiff = (a: number, b: number) => {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return Math.abs(d);
};

describe('refrac', () => {
  it('matches sweph on a grid of altitudes, pressures and temperatures', () => {
    let worst = 0;
    for (let h = -3; h <= 120; h += 0.0731) for (const [p, t] of [[1013.25, 15], [0, 10], [700, -20], [1050, 35], [1010, 10]]) {
      for (const f of [C.SE_TRUE_TO_APP, C.SE_APP_TO_TRUE]) {
        const a = ref.refrac(h, p!, t!, f), b = ours.refrac(h, p!, t!, f);
        worst = Math.max(worst, Math.abs(a - b));
      }
    }
    report.push(`refrac: worst ${(worst * 3600).toExponential(2)}"`);
    expect(worst).toBeLessThan(1e-9);
  });

  it('cut-offs near the horizon and the zenith', () => {
    for (const h of [-0.6, -0.574, -0.5, 0, 0.3, 0.4830739, 0.49, 89.9, 89.923, 89.95, 90, 90.5])
      for (const f of [0, 1]) expect(ours.refrac(h, 1010, 10, f), `h=${h} f=${f}`).toBeCloseTo(ref.refrac(h, 1010, 10, f), 10);
  });
});

describe('refrac_extended', () => {
  it('matches sweph on a grid incl. observer heights and lapse rates', () => {
    let worst = 0, worstDip = 0;
    for (let h = -3; h <= 120; h += 0.0911) for (const [p, t] of [[1013.25, 15], [0, 10], [700, -20], [1050, 35]])
      for (const g of [0, 10, 1000, 4000]) for (const l of [0.0065, 0, 0.01]) for (const f of [0, 1]) {
        const a = ref.refrac_extended(h, g, p!, t!, l, f), b = ours.refrac_extended(h, g, p!, t!, l, f);
        worst = Math.max(worst, Math.abs(a.data - b.data), ...a.extended.slice(0, 3).map((x, i) => Math.abs(x - b.extended[i]!)));
        worstDip = Math.max(worstDip, Math.abs(a.extended[3] - b.extended[3]));
      }
    report.push(`refrac_extended: worst ${(worst * 3600).toFixed(4)}", dip ${(worstDip * 3600).toExponential(2)}"`);
    // sweph's true-to-apparent iteration stops early near 0.4 deg; the rest agrees to rounding.
    expect(worst).toBeLessThan(1e-5);
    expect(worstDip).toBeLessThan(1e-9);
  });

  it('returns the same shape and the dip for negative heights (NaN)', () => {
    const a = ref.refrac_extended(10, -100, 1013.25, 15, 0.0065, 1), b = ours.refrac_extended(10, -100, 1013.25, 15, 0.0065, 1);
    expect(b.extended.length).toBe(4);
    expect(Number.isNaN(b.extended[3])).toBe(Number.isNaN(a.extended[3]));
  });
});

describe('azalt / azalt_rev', () => {
  // Sidereal time from the frames module drifts from sweph's after ~2040
  // (about 2" by 2050), so the tight checks stay within 1900-2030.
  const jds = [2415020.3, 2451545.1, 2460000.7, 2462500.9];
  const places: Geo[] = [[10, 50, 0], [77.2, 28.6, 200], [-70, -33, 3000], [0, 89.9, 0], [151, -34, 50]];
  it('azalt matches sweph (both directions, refraction, pressure estimate)', () => {
    let worstAz = 0, worstAlt = 0, worstApp = 0;
    for (const jd of jds) for (const g of places) for (const [p, t] of [[1013.25, 15], [0, 0], [0, 20], [800, -10]])
      for (const flag of [C.SE_ECL2HOR, C.SE_EQU2HOR]) for (const [x, y] of [[0, 0], [100, 20], [200, -60], [300, 85], [45, -0.3]]) {
        const a = ref.azalt(jd, flag, g, p!, t!, [x!, y!, 1]), b = ours.azalt(jd, flag, g, p!, t!, [x!, y!, 1]);
        expect(b.length).toBe(3);
        if (Math.abs(a[1]) < 89.99) worstAz = Math.max(worstAz, angDiff(a[0], b[0]) * Math.cos(a[1] * Math.PI / 180));
        worstAlt = Math.max(worstAlt, Math.abs(a[1] - b[1]));
        worstApp = Math.max(worstApp, Math.abs(a[2] - b[2]));
      }
    report.push(`azalt: worst az ${(worstAz * 3600).toFixed(4)}" alt ${(worstAlt * 3600).toFixed(4)}" app ${(worstApp * 3600).toFixed(4)}"`);
    expect(worstAz * 3600).toBeLessThan(0.05);
    expect(worstAlt * 3600).toBeLessThan(0.05);
    expect(worstApp * 3600).toBeLessThan(0.1);
  });

  it('lapse rate from set_lapse_rate moves the refraction cut-off', () => {
    const g: Geo = [10, 50, 1500];
    for (const lr of [0.0065, 0.02, 0]) {
      ref.set_lapse_rate(lr); ours.set_lapse_rate(lr);
      for (const dec of [-12, -12.5, -13, -13.5]) {
        const a = ref.azalt(2460000.7, C.SE_EQU2HOR, g, 0, 10, [0, dec, 1]), b = ours.azalt(2460000.7, C.SE_EQU2HOR, g, 0, 10, [0, dec, 1]);
        expect(b[2]).toBeCloseTo(a[2], 4);
      }
    }
    ref.set_lapse_rate(0.0065); ours.set_lapse_rate(0.0065);
  });

  it('azalt_rev matches sweph and round-trips with azalt', () => {
    let worst = 0, worstTrip = 0;
    for (const jd of jds) for (const g of places) for (const flag of [C.SE_HOR2ECL, C.SE_HOR2EQU])
      for (const [az, alt] of [[0, 0], [90, 30], [180, -20], [270, 60], [33, 89.5], [123, -89]]) {
        const a = ref.azalt_rev(jd, flag, g, [az!, alt!]), b = ours.azalt_rev(jd, flag, g, [az!, alt!]);
        expect(b.length).toBe(a.length);
        if (Math.abs(a[1]) < 89.9) worst = Math.max(worst, angDiff(a[0], b[0]) * Math.cos(a[1] * Math.PI / 180));
        worst = Math.max(worst, Math.abs(a[1] - b[1]));
        const back = ours.azalt(jd, flag, g, 1013.25, 15, [b[0], b[1], 1]);
        if (Math.abs(alt!) < 89.9) worstTrip = Math.max(worstTrip, angDiff(back[0], az!) * Math.cos(alt! * Math.PI / 180));
        worstTrip = Math.max(worstTrip, Math.abs(back[1] - alt!));
      }
    report.push(`azalt_rev: worst ${(worst * 3600).toFixed(4)}", round trip ${(worstTrip * 3600).toExponential(2)}"`);
    expect(worst * 3600).toBeLessThan(0.05);
    expect(worstTrip * 3600).toBeLessThan(1e-6);
  });
});

// --- rise and set ---------------------------------------------------------------------------

const PLACES: Geo[] = [
  [10, 50, 0], [77.2, 28.6, 200], [-70.6, -33.4, 500], [18.95, 69.65, 0], [0, 0, 0], [151.2, -33.9, 0],
  [-122.4, 37.8, 0], [25, 78.2, 0], [-58, -62, 0], [139.7, 35.7, 2000],
];
const DATES = [2451545.3, 2455000.7, 2458850.5, 2460000.1, 2460480.9, 2462000.4, 2470000.2, 2440000.6];
const BITS: Array<[string, number]> = [
  ['rise', C.SE_CALC_RISE], ['set', C.SE_CALC_SET], ['mtransit', C.SE_CALC_MTRANSIT], ['itransit', C.SE_CALC_ITRANSIT],
  ['center', C.SE_CALC_RISE | C.SE_BIT_DISC_CENTER], ['bottom', C.SE_CALC_SET | C.SE_BIT_DISC_BOTTOM],
  ['norefr', C.SE_CALC_RISE | C.SE_BIT_NO_REFRACTION], ['civil', C.SE_CALC_RISE | C.SE_BIT_CIVIL_TWILIGHT],
  ['nautic', C.SE_CALC_SET | C.SE_BIT_NAUTIC_TWILIGHT], ['astro', C.SE_CALC_RISE | C.SE_BIT_ASTRO_TWILIGHT],
  ['hindu', C.SE_CALC_RISE | C.SE_BIT_HINDU_RISING], ['fixed', C.SE_CALC_SET | C.SE_BIT_FIXED_DISC_SIZE],
  ['geoctr', C.SE_CALC_RISE | C.SE_BIT_GEOCTR_NO_ECL_LAT], ['rise|set', 3], ['none', 0],
];

function compareRise(label: string, bodies: number[], star: string | null, limit: number, bits = BITS, places = PLACES, dates = DATES) {
  let worst = 0, where = '', n = 0;
  for (const jd of dates) for (const g of places) for (const ipl of bodies) for (const [nm, b] of bits) {
    const a = ref.rise_trans(jd, ipl, star, C.SEFLG_SWIEPH, b, g, 1013.25, 15);
    const o = ours.rise_trans(jd, ipl, star, C.SEFLG_SWIEPH, b, g, 1013.25, 15);
    expect(o.flag, `${label} ${nm} ipl=${ipl} jd=${jd} geo=${g}`).toBe(a.flag);
    if (a.flag === 0) {
      const d = Math.abs(a.data - o.data) * 86400;
      n++;
      if (d > worst) { worst = d; where = `${nm} ipl=${ipl} jd=${jd} geo=${g}`; }
    } else {
      expect(o.data).toBe(a.data);
      expect(o.error).toBe(a.error);
    }
  }
  report.push(`rise_trans ${label}: ${n} events, worst ${worst.toFixed(2)} s (${where})`);
  expect(worst).toBeLessThan(limit);
}

describe('rise_trans', () => {
  it('Sun: all event types and modifier bits', () => compareRise('Sun', [C.SE_SUN], null, 2));
  it('Moon: all event types and modifier bits', () => compareRise('Moon', [C.SE_MOON], null, 3));
  // Planet times inherit the engine's planet positions (up to ~15" from sweph's).
  it('planets and the mean node', () => compareRise('planets', [2, 3, 4, 5, 6, 7, 8, 9, 10], null, 30,
    BITS.filter(([n]) => ['rise', 'set', 'mtransit', 'itransit', 'center', 'hindu'].includes(n!)), PLACES.slice(0, 7), DATES.slice(0, 4)));
  it.skipIf(!HAS_STARS)('fixed stars, incl. circumpolar and never-rising ones', () => {
    // Near the pole a tiny difference in right ascension becomes seconds:
    // sweph's own Polaris transits sit 0.2-4.5 s off hour angle 0.
    for (const s of ['Sirius', 'Spica', 'Aldebaran', 'Polaris', 'Canopus', 'Regulus', 'Antares', 'Vega']) {
      compareRise(`star ${s}`, [0], s, s === 'Polaris' ? 6 : 2,
        BITS.filter(([n]) => ['rise', 'set', 'mtransit', 'itransit', 'center', 'norefr'].includes(n!)), PLACES, DATES.slice(0, 4));
    }
  });

  it('polar day and night return -2 like sweph', () => {
    const g: Geo = [18.95, 69.65, 0];
    let checked = 0;
    for (let d = 0; d < 60; d += 1.37) {
      const jd = 2459930.5 + d;
      for (const b of [1, 2, 4]) {
        const a = ref.rise_trans(jd, 0, null, 2, b, g, 1013.25, 15), o = ours.rise_trans(jd, 0, null, 2, b, g, 1013.25, 15);
        expect(o.flag, `jd=${jd} b=${b}`).toBe(a.flag);
        if (a.flag === 0) expect(Math.abs(o.data - a.data) * 86400).toBeLessThan(5);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('pressure 0 (estimated from height), temperatures and elevations', () => {
    let worst = 0;
    for (const [p, t] of [[0, 15], [0, 0], [500, 15], [1013.25, -20], [1013.25, 35]]) for (const el of [0, 2000, 4000])
      for (const ipl of [0, 1]) for (const b of [1, 2]) {
        const g: Geo = [10, 50, el];
        const a = ref.rise_trans(2460000, ipl, null, 2, b, g, p!, t!), o = ours.rise_trans(2460000, ipl, null, 2, b, g, p!, t!);
        expect(o.flag).toBe(a.flag);
        worst = Math.max(worst, Math.abs(a.data - o.data) * 86400);
      }
    report.push(`rise_trans pressure/temperature/elevation: worst ${worst.toFixed(2)} s`);
    expect(worst).toBeLessThan(2);
  });

  it.skipIf(!HAS_STARS)('errors: unknown star, unknown body, empty star name means planet', () => {
    const g: Geo = [10, 50, 0];
    for (const [ipl, star] of [[0, 'Nonexistent'], [99, null], [0, '']] as Array<[number, string | null]>) {
      const a = ref.rise_trans(2460000, ipl, star, 2, 1, g, 1013.25, 15), o = ours.rise_trans(2460000, ipl, star, 2, 1, g, 1013.25, 15);
      expect(o.flag).toBe(a.flag);
      if (a.flag === 0) expect(Math.abs(o.data - a.data) * 86400).toBeLessThan(2);
      else expect(o.data).toBe(0);
    }
    expect(ours.rise_trans(2460000, 0, 'Nonexistent', 2, 1, g, 1013.25, 15).error).toBe('star Nonexistent not found');
  });
});

describe('rise_trans_true_hor', () => {
  it('local horizon heights above and below the dip', () => {
    let worst = 0;
    for (const el of [0, 1000]) for (const hh of [0, 1e-9, -1e-9, 0.5, 2, 10, -0.3, -0.6, -0.9, -2, 5])
      for (const ipl of [0, 1]) for (const b of [1, 2, 1 | 256, 2 | 512]) {
        const g: Geo = [10, 50, el];
        const a = ref.rise_trans_true_hor(2460000, ipl, null, 2, b, g, 1013.25, 15, hh);
        const o = ours.rise_trans_true_hor(2460000, ipl, null, 2, b, g, 1013.25, 15, hh);
        expect(o.flag, `el=${el} hh=${hh} ipl=${ipl} b=${b}`).toBe(a.flag);
        if (a.flag === 0) worst = Math.max(worst, Math.abs(a.data - o.data) * 86400);
      }
    report.push(`rise_trans_true_hor: worst ${worst.toFixed(2)} s`);
    expect(worst).toBeLessThan(2);
  });

  it('sets the topocentric position as a side effect, like sweph', async () => {
    const { state } = await import('../src/state.ts');
    ours.rise_trans(2460000, 1, null, 2, 1, [20, 30, 100], 1013.25, 15);
    expect(state.topo).toEqual({ lon: 20, lat: 30, alt: 100 });
  });
});
