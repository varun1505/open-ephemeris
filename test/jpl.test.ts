/**
 * The JPL engine (createJplEngine) against sweph with its full .se1 files.
 * Needs test/jpl/de440s.bsp from
 * https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/
 * and the Swiss Ephemeris files in test/ephe/. Skipped without them, and
 * when testing the TypeScript reference (OE_IMPL=ts), which has no JPL engine.
 */
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ref, ours, C, arcsec, sampleJd, HAS_SE_FILES } from './ref.ts';

const file = new URL('./jpl/de440s.bsp', import.meta.url);
const api = ours as typeof ours & {
  createJplEngine?: (bytes: Uint8Array) => Parameters<typeof ours.setEngine>[0];
};
const run = existsSync(file) && HAS_SE_FILES && typeof api.createJplEngine === 'function';

const GEOMETRIC = C.SEFLG_SWIEPH | C.SEFLG_SPEED | C.SEFLG_J2000 | C.SEFLG_EQUATORIAL | C.SEFLG_XYZ
  | C.SEFLG_TRUEPOS | C.SEFLG_NOABERR | C.SEFLG_NOGDEFL;

describe.runIf(run)('JPL engine (DE440s)', () => {
  beforeAll(() => {
    ours.setEngine(api.createJplEngine!(readFileSync(file)));
  });
  afterAll(() => {
    ours.setEngine(ours.createAstronomyEngine());
  });

  it('reports the file and its range', () => {
    const e = ours.getEngine();
    expect(e.name).toMatch(/^jpl:/);
    expect(e.bodies.size).toBe(11);
    // DE440s covers 1849-12 to 2150-01.
    expect(e.range[0]).toBeGreaterThan(ref.julday(1849, 12, 1, 0, 1));
    expect(e.range[0]).toBeLessThan(ref.julday(1850, 1, 1, 0, 1));
    expect(e.range[1]).toBeGreaterThan(ref.julday(2150, 1, 1, 0, 1));
    expect(e.range[1]).toBeLessThan(ref.julday(2150, 2, 1, 0, 1));
  });

  // sweph's files come from DE431, so a small difference stays (worst seen: Moon 0.007").
  it('gives the same geometric positions as sweph, within 0.01"', () => {
    for (const jd of sampleJd(400, 1900, 2100)) {
      for (const b of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
        const flags = b === 0 || b === 1 ? GEOMETRIC : GEOMETRIC | C.SEFLG_HELCTR;
        const r = ref.calc(jd, b, flags).data;
        const o = ours.calc(jd, b, flags).data;
        // The offset, as an angle seen from the centre (the Sun, or the Earth for the Sun and Moon).
        const off = Math.hypot(o[0]! - r[0]!, o[1]! - r[1]!, o[2]! - r[2]!) / Math.hypot(r[0]!, r[1]!, r[2]!);
        expect(off * 206264.806, `body ${b} at ${jd}`).toBeLessThan(0.01);
      }
    }
  });

  it('gives apparent longitudes within 0.05" of sweph, away from the Sun', () => {
    for (const jd of sampleJd(400, 1900, 2100)) {
      const sun = ref.calc(jd, 0, C.SEFLG_SWIEPH).data[0]!;
      for (const b of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
        const r = ref.calc(jd, b, C.SEFLG_SWIEPH | C.SEFLG_SPEED).data;
        // Close to the Sun, the core bends light differently from sweph (up to 0.7").
        if (b > 1 && Math.abs(arcsec(r[0]!, sun)) < 5 * 3600) continue;
        const o = ours.calc(jd, b, C.SEFLG_SWIEPH | C.SEFLG_SPEED).data;
        expect(Math.abs(arcsec(o[0]!, r[0]!)), `body ${b} at ${jd}`).toBeLessThan(0.05);
        expect(Math.abs(o[1]! - r[1]!) * 3600, `body ${b} lat at ${jd}`).toBeLessThan(0.05);
      }
    }
  });

  it('fails outside the dates of the file, as sweph does', () => {
    for (const year of [1700, 2200]) {
      const r = ours.calc_ut(ref.julday(year, 1, 1, 0, 1), 4, C.SEFLG_SWIEPH);
      expect(r.flag).toBe(-1);
      expect(r.error).toMatch(/outside the engine's range/);
    }
  });

  it('switches back to the built-in engine', () => {
    ours.setEngine(ours.createAstronomyEngine());
    expect(ours.getEngine().name).toBe('astronomy-engine');
    ours.setEngine(api.createJplEngine!(readFileSync(file)));
  });

  it('rejects a file that is not SPK', () => {
    expect(() => api.createJplEngine!(new Uint8Array(4096))).toThrow(/not an SPK file/);
  });
});
