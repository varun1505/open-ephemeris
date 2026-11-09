import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ours } from './ref.ts';

/**
 * sweph keeps hidden state between heliacal calls in one process (results
 * depend on earlier calls with other atmospheres), so every reference value
 * here comes from a fresh Node process.
 */
const EPHE = fileURLToPath(new URL('./ephe/', import.meta.url));
function fresh(fn: string, ...args: unknown[]): any {
  const code = `const s=require('sweph'); s.set_ephe_path(${JSON.stringify(EPHE)});` +
    `process.stdout.write(JSON.stringify(s[${JSON.stringify(fn)}](...${JSON.stringify(args)})));`;
  return JSON.parse(execFileSync(process.execPath, ['-e', code], { cwd: fileURLToPath(new URL('..', import.meta.url)) }).toString());
}

const ATM: [number, number, number, number] = [1013.25, 15, 40, 0];
const OBS: [number, number, number, number, number, number] = [36, 1, 0, 0, 0, 0];

describe('vis_limit_mag', () => {
  // Twilight and dark-sky conditions at a few sites. The model uses only
  // published constants (Schaefer, Reijs), none fitted to sweph. Measured
  // over the 23 cases with the object up: median |difference| 0.27 mag,
  // 90th percentile 0.43 mag, max 0.53 mag. Our limit is on average about
  // 0.3 mag fainter than sweph's.
  const cases: [number, [number, number, number], string, number][] = [];
  const sites: [number, number, number][] = [[8, 47, 900], [31, 30, 100], [-70, -33, 500], [77, 13, 0]];
  let k = 0;
  for (const site of sites) {
    for (let h = 0; h < 24; h += 2) cases.push([2451545 + 37 * k++ + h / 24, site, ['venus', 'jupiter', 'mars'][k % 3]!, [0, 8192, 4096][k % 3]!]);
  }

  it('matches sweph within the model tolerance', { timeout: 120000 }, () => {
    const diffs: number[] = [];
    for (const [jd, geo, obj, flag] of cases) {
      const a = fresh('vis_limit_mag', jd, geo, ATM, OBS, obj, flag), b = ours.vis_limit_mag(jd, geo, ATM, OBS, obj, flag);
      expect(b.flag < 0, `${jd} ${obj}`).toBe(a.flag < 0);
      if (a.flag < 0) { expect(b.error).toBe(a.error); expect(b.data[0]).toBe(-100); continue; }
      // Geometry slots: altitudes and azimuths to a few hundredths of a degree.
      for (const i of [1, 3, 5]) expect(Math.abs(b.data[i]! - a.data[i]!), `slot ${i}`).toBeLessThan(0.1);
      expect(Math.abs(b.data[7]! - a.data[7]!), 'magnitude').toBeLessThan(0.01);
      diffs.push(Math.abs(b.data[0]! - a.data[0]!));
    }
    diffs.sort((x, y) => x - y);
    const median = diffs[diffs.length >> 1]!;
    const p90 = diffs[Math.floor(diffs.length * 0.9)]!;
    expect(median).toBeLessThan(0.3);
    expect(p90).toBeLessThan(0.5);
  });

  it('unknown object', () => {
    const r = ours.vis_limit_mag(2451545, [8, 47, 900], ATM, OBS, 'xyzzy', 0);
    expect(r.flag).toBe(-1);
    expect(r.error).toBe('star xyzzy not found');
  });
});

describe('heliacal_ut', () => {
  // Event dates depend on fractions of a magnitude in the limit, so a day
  // or two of difference is expected. Measured over these 30 events: 12 on
  // the same day, 23 within 1 day, 28 within 2 days; the worst are Mars
  // evening last at 13N (6 and 7 days).
  const events: [string, number, [number, number, number]][] = [
    ['venus', 1, [8, 47, 900]], ['venus', 2, [8, 47, 900]], ['venus', 3, [31, 30, 100]], ['venus', 4, [31, 30, 100]],
    ['mercury', 1, [8, 47, 900]], ['mercury', 3, [31, 30, 100]],
    ['mars', 2, [77, 13, 900]], ['jupiter', 1, [8, 47, 900]], ['saturn', 2, [-70, -33, 500]],
    ['moon', 3, [8, 47, 900]], ['moon', 4, [31, 30, 100]], ['moon', 3, [-70, -33, 500]],
    ['sirius', 1, [31, 30, 100]], ['sirius', 2, [8, 47, 900]], ['aldebaran', 1, [77, 13, 900]],
  ];

  it('event dates near sweph (most within a day or two)', { timeout: 300000 }, () => {
    const days: number[] = [];
    for (const [obj, ev, geo] of events) {
      for (const jd of [2451545, 2455197]) {
        const a = fresh('heliacal_ut', jd, geo, ATM, OBS, obj, ev, 0), b = ours.heliacal_ut(jd, geo, ATM, OBS, obj, ev, 0);
        expect(b.flag, `${obj} ${ev}`).toBe(a.flag);
        const d = Math.abs(b.data[0] - a.data[0]);
        days.push(d);
        expect(d, `${obj} ${ev} ${jd}`).toBeLessThan(8);
        // The three times are ordered and on the same day.
        expect(b.data[0]).toBeLessThanOrEqual(b.data[1]);
        expect(b.data[1]).toBeLessThanOrEqual(b.data[2]);
        expect(b.data[2] - b.data[0]).toBeLessThan(0.3);
      }
    }
    const sameDay = days.filter((d) => d < 0.25).length;
    expect(sameDay / days.length).toBeGreaterThan(0.35);
    expect(days.filter((d) => d < 1.1).length / days.length).toBeGreaterThan(0.73);
    expect(days.filter((d) => d < 2.1).length / days.length).toBeGreaterThan(0.9);
  });

  it('errors and refusals match sweph', () => {
    const geo: [number, number, number] = [8, 47, 900];
    for (const [obj, ev] of [['mars', 3], ['mars', 4], ['jupiter', 5], ['sirius', 6], ['moon', 1], ['moon', 2], ['moon', 5],
      ['sun', 1], ['xyzzy', 1], ['venus', 7]] as const) {
      const a = fresh('heliacal_ut', 2451545, geo, ATM, OBS, obj, ev, 0), b = ours.heliacal_ut(2451545, geo, ATM, OBS, obj, ev, 0);
      expect(b.flag, `${obj} ${ev}`).toBe(a.flag);
      expect(b.error, `${obj} ${ev}`).toBe(a.error);
    }
  });

  it('NO_DETAILS returns only the start', () => {
    const r = ours.heliacal_ut(2451545, [8, 47, 900], ATM, OBS, 'jupiter', 1, 1024);
    expect(r.flag).toBe(0);
    expect(r.data[1]).toBe(0);
    expect(r.data[2]).toBe(0);
  });
});

describe('heliacal_pheno_ut', () => {
  it('geometry and magnitude slots', { timeout: 60000 }, () => {
    for (const [jd, obj] of [[2451545 + 18 / 24, 'venus'], [2451545.3, 'sirius'], [2451552.7, 'moon']] as const) {
      const geo: [number, number, number] = [8, 47, 900];
      const a = fresh('heliacal_pheno_ut', jd, geo, ATM, OBS, obj, 1, 0), b = ours.heliacal_pheno_ut(jd, geo, ATM, OBS, obj, 1, 0);
      expect(b.flag).toBe(a.flag);
      // AltO, AppAltO, GeoAltO, AziO, AltS, AziS, TAVact, ARCVact, DAZact, ARCLact.
      for (let i = 0; i <= 9; i++) expect(Math.abs(b.data[i]! - a.data[i]!), `${obj} slot ${i}`).toBeLessThan(0.1);
      // Extinction: published scale heights (Rayleigh 8.2 km, aerosol 1.5 km)
      // give about 0.02 mag/air mass less than sweph at this 900 m site.
      expect(Math.abs(b.data[10]! - a.data[10]!), 'kact').toBeLessThan(0.03);
      expect(Math.abs(b.data[20]! - a.data[20]!), 'Magn').toBeLessThan(0.05);
    }
  });
});
