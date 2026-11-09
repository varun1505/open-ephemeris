import { describe, expect, it } from 'vitest';
import { ref, ours, C, sampleJd, arcsec, both } from './ref.ts';
import { state } from '../src/state.ts';

const PLANETS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

describe('pheno', () => {
  // Tolerances per slot from measurement over 1900-2100. Phase angle and
  // elongation follow the engine's position error (8-35"), magnitudes the
  // phase-angle error.
  const tol: Record<number, [number, number, number, number, number, number]> = {
    0: [0, 0, 0, 2e-5, 1e-4, 0],
    1: [3e-3, 3e-5, 3e-3, 5e-5, 2e-3, 1e-4],
    2: [0.015, 1e-4, 5e-3, 2e-7, 2e-3, 0],
    3: [0.01, 1e-4, 6e-3, 2e-6, 1e-3, 0],
    4: [5e-3, 3e-5, 6e-3, 1e-6, 5e-4, 0],
    5: [2e-3, 3e-6, 5e-3, 2e-6, 5e-4, 0],
    6: [1e-3, 1e-6, 6e-3, 1e-6, 2e-3, 0],
    7: [5e-4, 2e-7, 6e-3, 1e-7, 5e-4, 0],
    8: [5e-4, 1e-7, 8e-3, 1e-7, 5e-4, 0],
    9: [3e-4, 1e-7, 4e-3, 1e-8, 5e-4, 0],
  };
  for (const p of PLANETS) {
    it(`body ${p}: every slot within tolerance, 1900-2100`, () => {
      const err = [0, 0, 0, 0, 0, 0];
      for (const jd of sampleJd(120)) {
        const a = ref.pheno_ut(jd, p, C.SEFLG_SWIEPH), b = ours.pheno_ut(jd, p, C.SEFLG_SWIEPH);
        expect(b.flag).toBe(a.flag);
        a.data.forEach((x, i) => { err[i] = Math.max(err[i]!, Math.abs(x - b.data[i]!)); });
      }
      err.forEach((e, i) => expect(e, `slot ${i}`).toBeLessThanOrEqual(tol[p]![i]! + 1e-12));
    });
  }

  it('Moon magnitude near new moon follows the crescent law', () => {
    for (let i = 0; i < 60; i++) {
      const jd = 2451549 + i * 0.1;
      expect(ours.pheno(jd, 1, 2).data[4]).toBeCloseTo(ref.pheno(jd, 1, 2).data[4], 2);
    }
  });

  it('flag bits as sweph reports them', () => {
    const jd = 2451545;
    for (const f of [0, 1, 2, 4, 8, 16, 32, 64, 256, 512, 1024, 2048, 4096, 8192, 16384, 65536, 2 | 16 | 32 | 512 | 1024]) {
      expect(ours.pheno(jd, 4, f).flag, `flag ${f}`).toBe(ref.pheno(jd, 4, f).flag);
    }
  });

  it('nodes, apogees and Earth give the same placeholder slots', () => {
    for (const p of [10, 11, 12, 13, 14]) {
      const a = ref.pheno(2451545, p, 2).data, b = ours.pheno(2451545, p, 2).data;
      [0, 1, 3, 4, 5].forEach((i) => expect(b[i]).toBeCloseTo(a[i]!, 9));
      // Elongation of the true node and osculating apogee follows the engine.
      expect(Math.abs(b[2]! - a[2]!)).toBeLessThan(0.05);
    }
  });

  it('topocentric Moon parallax and missing topo error', () => {
    const e = ours.pheno(2451545, 1, C.SEFLG_SWIEPH | C.SEFLG_TOPOCTR);
    expect(e.flag).toBe(-1);
    expect(e.error).toBe(ref.pheno(2451545, 1, C.SEFLG_SWIEPH | C.SEFLG_TOPOCTR).error);
    both('set_topo', 77, 13, 900);
    try {
      const a = ref.pheno(2451545, 1, 2 | C.SEFLG_TOPOCTR), b = ours.pheno(2451545, 1, 2 | C.SEFLG_TOPOCTR);
      expect(b.flag).toBe(a.flag);
      expect(Math.abs(b.data[5]! - a.data[5]!)).toBeLessThan(5e-3);
    } finally {
      // set_topo cannot be undone in sweph; reset ours only.
      state.topo = null;
    }
  });

  it('bad body numbers fail like sweph', () => {
    expect(ours.pheno(2451545, -5, 2)).toEqual(ref.pheno(2451545, -5, 2));
  });
});

describe('get_orbital_elements', () => {
  // Relative tolerance on lengths/periods, absolute degrees on angles.
  // Osculating elements amplify the engine's velocity error (~1e-4).
  const rel = [0, 10, 11, 12, 13, 15, 16];
  for (const p of [1, 2, 3, 4, 5, 6, 7, 8, 9, 14]) {
    it(`body ${p}`, () => {
      const errs = new Array(17).fill(0);
      for (const jd of sampleJd(25)) {
        const a = ref.get_orbital_elements(jd, p, 2), b = ours.get_orbital_elements(jd, p, 2);
        expect(b.flag).toBe(a.flag);
        for (let i = 0; i < 17; i++) {
          let d = Math.abs(a.data[i]! - b.data[i]!);
          if ([3, 4, 5, 6, 7, 8, 9].includes(i)) d = Math.abs(arcsec(a.data[i]!, b.data[i]!)) / 3600;
          if (rel.includes(i)) d /= Math.abs(a.data[i]!) || 1;
          errs[i] = Math.max(errs[i], d);
        }
      }
      expect(errs[0], 'a').toBeLessThan(1e-3);
      expect(errs[1], 'e').toBeLessThan(1e-3);
      expect(errs[2], 'i').toBeLessThan(0.02);
      expect(errs[9], 'mean longitude').toBeLessThan(0.03);
      expect(errs[11], 'daily motion').toBeLessThan(1.5e-3);
      expect(errs[12], 'tropical period').toBeLessThan(1.5e-3);
      expect(errs[15], 'q').toBeLessThan(1.5e-3);
      expect(errs[16], 'Q').toBeLessThan(1.5e-3);
      // The Earth's node and perihelion are ill-defined (i ~ 0) on the J2000 ecliptic.
      if (p !== 14) {
        expect(errs[3], 'node').toBeLessThan(1);
        expect(errs[5], 'lon of perihelion').toBeLessThan(6);
      }
    });
  }

  it('ignores flags and refuses non-orbiting bodies', () => {
    const jd = 2451545;
    expect(ours.get_orbital_elements(jd, 4, 2 | 2048 | 8).data).toEqual(ours.get_orbital_elements(jd, 4, 2).data);
    for (const p of [0, 10, 11, 12, 13]) {
      const a = ref.get_orbital_elements(jd, p, 2), b = ours.get_orbital_elements(jd, p, 2);
      expect(b.flag).toBe(-1);
      expect(b.error).toBe(a.error);
    }
  });
});

describe('orbit_max_min_true_distance', () => {
  for (const f of [2, 2 | 8]) {
    it(`flag ${f}: all bodies`, () => {
      for (const p of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 14]) {
        for (const jd of sampleJd(4)) {
          const a = ref.orbit_max_min_true_distance(jd, p, f), b = ours.orbit_max_min_true_distance(jd, p, f);
          expect(b.flag).toBe(a.flag);
          expect(Math.abs(b.data.max - a.data.max) / a.data.max, `max ${p}`).toBeLessThan(1e-3);
          expect(Math.abs(b.data.min - a.data.min) / (a.data.min || 1), `min ${p}`).toBeLessThan(1e-3);
          expect(Math.abs(b.data.true - a.data.true) / (a.data.true || 1), `true ${p}`).toBeLessThan(1e-4);
        }
      }
    });
  }
  it('error for nodes', () => {
    const a = ref.orbit_max_min_true_distance(2451545, 10, 2), b = ours.orbit_max_min_true_distance(2451545, 10, 2);
    expect(b.flag).toBe(a.flag);
    expect(b.error).toBe(a.error);
  });
});

describe('nod_aps', () => {
  const keys = ['ascending', 'descending', 'perihelion', 'aphelion'] as const;
  /** Worst errors [lon/ra arcsec, lat arcsec, dist relative] across the four points. */
  function compare(p: number, flags: number, method: number, n = 8) {
    const w = [0, 0, 0, 0, 0, 0];
    for (const jd of sampleJd(n)) {
      const a = ref.nod_aps(jd, p, flags, method), b = ours.nod_aps(jd, p, flags, method);
      expect(b.flag).toBe(a.flag);
      for (const k of keys) {
        const x = a.data[k], y = b.data[k];
        if (flags & C.SEFLG_XYZ) {
          for (let i = 0; i < 3; i++) w[i] = Math.max(w[i]!, Math.abs(x[i]! - y[i]!));
        } else {
          w[0] = Math.max(w[0]!, Math.abs(arcsec(x[0]!, y[0]!)));
          w[1] = Math.max(w[1]!, Math.abs(x[1]! - y[1]!) * 3600);
          w[2] = Math.max(w[2]!, Math.abs(x[2]! - y[2]!) / (Math.abs(x[2]!) || 1));
        }
        if (flags & C.SEFLG_SPEED) {
          w[3] = Math.max(w[3]!, Math.abs(x[3]! - y[3]!) / Math.max(1, Math.abs(x[3]!)));
          w[4] = Math.max(w[4]!, Math.abs(x[4]! - y[4]!));
        }
      }
    }
    return w;
  }

  it('mean method, planets and Moon: within a few arcseconds', () => {
    for (const p of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const w = compare(p, C.SEFLG_SWIEPH, C.SE_NODBIT_MEAN);
      expect(w[0], `lon ${p}`).toBeLessThan(8);
      expect(w[1], `lat ${p}`).toBeLessThan(5);
      expect(w[2], `dist ${p}`).toBeLessThan(1e-4);
    }
  });

  it('mean method across flag combinations', () => {
    const fl = [C.SEFLG_HELCTR, C.SEFLG_BARYCTR, C.SEFLG_EQUATORIAL, C.SEFLG_NONUT, C.SEFLG_TRUEPOS,
      C.SEFLG_NOABERR, C.SEFLG_SIDEREAL, C.SEFLG_RADIANS, C.SEFLG_SPEED];
    for (const f of fl) {
      for (const p of [1, 4, 6]) {
        const w = compare(p, C.SEFLG_SWIEPH | f, C.SE_NODBIT_MEAN, 5);
        const unit = f === C.SEFLG_RADIANS ? 3600 * 180 / Math.PI : 1;
        expect(w[0]! / unit, `flag ${f} body ${p} lon`).toBeLessThan(10);
        expect(w[2], `flag ${f} body ${p} dist`).toBeLessThan(1e-4);
        // sweph's apsis speeds differ from the true rate of change by up to
        // ~4% for planets (its own finite differences disagree too); the
        // apsis latitude-speed quirk is copied.
        if (f === C.SEFLG_SPEED) {
          expect(w[3], 'lon speed').toBeLessThan(0.1);
          expect(w[4], 'lat speed').toBeLessThan(0.02);
        }
      }
    }
  });

  it('XYZ output', () => {
    const w = compare(4, C.SEFLG_SWIEPH | C.SEFLG_XYZ, C.SE_NODBIT_MEAN, 5);
    expect(Math.max(w[0]!, w[1]!, w[2]!)).toBeLessThan(1e-4);
  });

  it('second focus (FOPOINT) with mean elements', () => {
    for (const p of [2, 3, 4, 5]) {
      const w = compare(p, C.SEFLG_SWIEPH, C.SE_NODBIT_MEAN | C.SE_NODBIT_FOPOINT, 5);
      expect(w[0]).toBeLessThan(15);
      expect(w[2]).toBeLessThan(1e-3);
    }
  });

  // Osculating points amplify the engine's velocity error; measured worst
  // cases are 10" (Moon nodes) to ~0.5 degree (Uranus nodes).
  it('osculating methods: within the engine-limited tolerance', () => {
    for (const method of [C.SE_NODBIT_OSCU, C.SE_NODBIT_OSCU_BAR]) {
      for (const p of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const w = compare(p, C.SEFLG_SWIEPH, method, 6);
        // Neptune's orbit is nearly circular, so its apsides are poorly defined.
        const lim = p === 8 ? 80000 : p >= 5 && method === 4 ? 60000 : p === 7 ? 8000 : 1300;
        expect(w[0], `method ${method} body ${p}`).toBeLessThan(lim);
      }
    }
  });

  it('refused bodies and missing topo', () => {
    for (const p of [10, 11, 12, 13, -1, 40]) {
      const a = ref.nod_aps(2451545, p, 2, 1), b = ours.nod_aps(2451545, p, 2, 1);
      expect(b.flag).toBe(-1);
      expect(b.error).toBe(a.error);
    }
    expect(ours.nod_aps(2451545, 4, 2 | C.SEFLG_TOPOCTR, 1).error).toBe('geographic position has not been set');
  });

  it('nod_aps_ut is nod_aps at TT', () => {
    const ut = 2451545.3;
    const a = ref.nod_aps_ut(ut, 4, 2, 1).data.ascending, b = ours.nod_aps_ut(ut, 4, 2, 1).data.ascending;
    expect(Math.abs(arcsec(a[0]!, b[0]!))).toBeLessThan(5);
  });
});
