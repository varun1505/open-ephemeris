import { afterAll, describe, expect, it } from 'vitest';
import { ref, ours, C, arcsec, both, sampleJd } from './ref.ts';

const STAR_MODES = new Set([17, 27, 28, 29, 30, 31, 32, 33, 35, 36, 39, 40]);
afterAll(() => both('set_sid_mode', 0, 0, 0));

describe('ayanamsa modes 0-46', () => {
  for (let mode = 0; mode < 47; mode++) {
    const star = STAR_MODES.has(mode);
    // Precession-based: exact model match. Star-based: limited by the engine's
    // Earth velocity (aberration) and the star catalogue; looser in antiquity.
    const [tolModern, tolAncient] = star ? [0.1, 2] : [0.01, 0.01];
    it(`mode ${mode} (${ref.get_ayanamsa_name(mode)})`, () => {
      both('set_sid_mode', mode, 0, 0);
      expect(ours.get_ayanamsa_name(mode)).toBe(ref.get_ayanamsa_name(mode));
      for (const [y0, y1, tol] of [[1000, 3000, tolModern], [-3000, 1000, tolAncient]] as const) {
        for (const jd of sampleJd(40, y0, y1)) {
          const d = arcsec(ours.get_ayanamsa_ut(jd), ref.get_ayanamsa_ut(jd));
          expect(Math.abs(d), `mode ${mode} jd ${jd}`).toBeLessThan(tol);
          const e = arcsec(ours.get_ayanamsa(jd), ref.get_ayanamsa(jd));
          expect(Math.abs(e)).toBeLessThan(tol);
        }
      }
    });
  }
});

describe('ayanamsa variants', () => {
  it('get_ayanamsa_ex adds nutation unless NONUT, and reports flags', () => {
    both('set_sid_mode', C.SE_SIDM_LAHIRI, 0, 0);
    for (const jd of sampleJd(30)) for (const f of [0, C.SEFLG_SWIEPH, C.SEFLG_MOSEPH, C.SEFLG_NONUT, C.SEFLG_SWIEPH | C.SEFLG_NONUT]) {
      const r = ref.get_ayanamsa_ex(jd, f), o = ours.get_ayanamsa_ex(jd, f);
      expect(o.flag).toBe(r.flag);
      expect(Math.abs(arcsec(o.data, r.data))).toBeLessThan(0.01);
      const ru = ref.get_ayanamsa_ex_ut(jd, f), ou = ours.get_ayanamsa_ex_ut(jd, f);
      expect(Math.abs(arcsec(ou.data, ru.data))).toBeLessThan(0.01);
    }
  });
  it('user-defined ayanamsa (SE_SIDM_USER), TT and UT epochs', () => {
    for (const bits of [0, C.SE_SIDBIT_USER_UT]) {
      both('set_sid_mode', C.SE_SIDM_USER | bits, 2415020.5, 22.5);
      for (const jd of sampleJd(20, 1000, 3000)) {
        expect(Math.abs(arcsec(ours.get_ayanamsa_ut(jd), ref.get_ayanamsa_ut(jd)))).toBeLessThan(0.05);
      }
    }
  });
  it('get_ayanamsa_name throws for non-predefined modes, like sweph', () => {
    for (const m of [99, 255, 47]) {
      expect(() => ref.get_ayanamsa_name(m)).toThrow(TypeError);
      expect(() => ours.get_ayanamsa_name(m)).toThrow(TypeError);
    }
  });
  it('an invalid mode falls back to Fagan/Bradley', () => {
    both('set_sid_mode', C.SE_SIDM_LAHIRI, 0, 0);
    both('set_sid_mode', 99, 0, 0);
    expect(ours.get_ayanamsa(2451545)).toBeCloseTo(ref.get_ayanamsa(2451545), 8);
  });
});
