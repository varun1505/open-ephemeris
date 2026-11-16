/**
 * Houses against the real sweph.
 *
 * houses_armc* take ARMC and obliquity directly, so they test the house
 * formulas alone: most systems agree to 1e-9 degrees. The dated functions
 * also depend on our sidereal time, nutation and Delta T; between 1900 and
 * 2030 those agree with sweph to a few milliarcseconds.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { ref, ours, C } from './ref.ts';

const SYSTEMS = 'BYXHCFAEDNGIiKUMPTOLQRSVW'.split('');
const LATS = [-89, -80, -70, -66.5, -60, -45, -30, -10, 0, 10, 30, 45, 60, 66.5, 70, 80, 89];
const EPSS = [23.4392911, 23.0, 24.2, 11];
const ARMCS = [0, 90, 180, 270, ...Array.from({ length: 28 }, (_, i) => 3.7 + 13 * i)];

/** Angle difference in degrees, folded to [0, 180]. */
const dd = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * Worst-case tolerance (degrees) per system for houses_armc. Measured:
 * - Placidus and Gauquelin: sweph's own iteration stops early near the polar
 *   circle (up to 4e-6 at |lat| = 66.5, below 1e-8 at |lat| <= 60).
 * - Sunshine with a circumpolar Sun: sweph keeps the semi-arc a hair off
 *   0 or 180 degrees, about 2e-9.
 * - Alcabitius at |lat| = 89: 2e-9 (steep semi-arcs).
 * - everything else is closed form and agrees to rounding.
 */
const TOL: Record<string, number> = { P: 5e-6, G: 5e-6, I: 5e-9, B: 5e-9 };
const tolFor = (h: string) => TOL[h] ?? 1e-9;

describe('houses_armc / houses_armc_ex2 against sweph', () => {
  for (const h of SYSTEMS) {
    it(`system ${h}: cusps, points and flags`, () => {
      let worst = 0;
      for (const lat of LATS) for (const eps of EPSS) for (const armc of ARMCS) {
        // 'i' (Makransky) picks other cusps above about 59 degrees: not reproduced.
        if (h === 'i' && Math.abs(lat) > 58) continue;
        // Pass the declination: sweph reads uninitialised memory without it
        // for Sunshine (and sometimes crashes on it).
        const r = ref.houses_armc(armc, lat, eps, h as any, 0);
        const o = ours.houses_armc(armc, lat, eps, h, 0);
        expect(o.flag, `${h} flag lat=${lat} eps=${eps} armc=${armc}`).toBe(r.flag);
        expect(o.data.houses.length).toBe(r.data.houses.length);
        // On a polar fallback only the first 12 Gauquelin values are set (sweph leaves garbage).
        const n = r.flag < 0 ? 12 : r.data.houses.length;
        for (let i = 0; i < n; i++) {
          const e = dd(o.data.houses[i]!, r.data.houses[i]!);
          worst = Math.max(worst, e);
          expect(e, `${h} cusp ${i + 1} lat=${lat} eps=${eps} armc=${armc}`).toBeLessThan(tolFor(h));
        }
        for (let i = 0; i < 8; i++) {
          // At latitude 0 the vertex and Munkasey co-ascendant use tan(90 deg):
          // which of the two answers comes out is a rounding accident.
          if (lat === 0 && (i === 3 || i === 6)) continue;
          expect(dd(o.data.points[i]!, r.data.points[i]!), `${h} point ${i} lat=${lat} armc=${armc}`).toBeLessThan(1e-9);
        }
      }
      expect(worst).toBeLessThan(tolFor(h));
    });
  }

  it('Sunshine systems with a Sun declination', () => {
    const D = Math.PI / 180;
    for (const h of ['I', 'i']) for (const dec of [-23.4, -15, -9, 9, 15, 23]) for (const lat of LATS) for (const armc of ARMCS) {
      if (h === 'i' && Math.abs(lat) > 58) continue;
      // |tan(lat) tan(dec)| == 1 to rounding is a sweph singularity (NaN or a fallback).
      const x = Math.abs(Math.tan(lat * D) * Math.tan(dec * D));
      if (Math.abs(x - 1) < 1e-9) continue;
      const r = ref.houses_armc(armc, lat, 23.44, h as any, dec);
      const o = ours.houses_armc(armc, lat, 23.44, h, dec);
      expect(o.flag, `${h} dec=${dec} lat=${lat} armc=${armc}`).toBe(r.flag);
      r.data.houses.forEach((c, i) =>
        expect(dd(o.data.houses[i]!, c), `${h} dec=${dec} lat=${lat} armc=${armc} cusp ${i + 1}`).toBeLessThan(5e-9));
    }
  });

  it('APC ignores the declination argument, other systems too', () => {
    for (const h of ['Y', 'P', 'R']) {
      const a = ours.houses_armc(34, 50, 23.44, h, 0), b = ours.houses_armc(34, 50, 23.44, h, 20);
      expect(b.data.houses).toEqual(a.data.houses);
    }
  });

  it('house system argument: lower case, unknown letters, extra characters', () => {
    for (let code = 32; code < 127; code++) {
      const ch = String.fromCharCode(code);
      if (ch === 'J' || ch === 'j') continue;
      const r = ref.houses_armc(34, 50, 23.44, ch, 0), o = ours.houses_armc(34, 50, 23.44, ch, 0);
      expect(o.data.houses.length, ch).toBe(r.data.houses.length);
      // Unknown letters fall back to Placidus, hence the Placidus tolerance.
      r.data.houses.forEach((c, i) => expect(dd(o.data.houses[i]!, c), `'${ch}' cusp ${i + 1}`).toBeLessThan(1e-7));
    }
    for (const s of ['', 'PX', 'Koch', 'g']) {
      const r = ref.houses_armc(34, 50, 23.44, s, 0), o = ours.houses_armc(34, 50, 23.44, s, 0);
      expect(o.data.houses.length, s).toBe(r.data.houses.length);
      r.data.houses.forEach((c, i) => expect(dd(o.data.houses[i]!, c), `'${s}'`).toBeLessThan(1e-7));
    }
  });

  it('polar circle: same systems fail, same error text, Porphyry cusps', () => {
    for (const h of SYSTEMS) for (const lat of [66.55, 66.5608, 66.57, -66.57, 75, -89.9]) {
      if (h === 'i') continue;
      const r = ref.houses_armc_ex2(34, lat, 23.44, h as any, 0), o = ours.houses_armc_ex2(34, lat, 23.44, h, 0);
      expect(o.flag, `${h} ${lat}`).toBe(r.flag);
      expect(o.error, `${h} ${lat}`).toBe(r.error);
    }
    // Zero obliquity: Placidus and Gauquelin give up with a different message.
    for (const h of ['P', 'G', 'K']) {
      const r = ref.houses_armc_ex2(34, 50, 0, h as any), o = ours.houses_armc_ex2(34, 50, 0, h);
      expect([o.flag, o.error], h).toEqual([r.flag, r.error]);
    }
  });

  it('Savard-A (J) is reported as not implemented', () => {
    const o = ours.houses_armc_ex2(34, 50, 23.44, 'J');
    expect(o.flag).toBe(-1);
    expect(o.error).toMatch(/not implemented/);
  });
});

describe('houses_armc_ex2 speeds', () => {
  /**
   * Most systems: sweph's speeds are the derivative with obliquity fixed, and
   * ours agree to about 1e-8 relative. Placidus, Gauquelin and Koch use
   * sweph's "frozen pole" rule, Porphyry its sign quirk; both are copied.
   * Two kinds of case are left out: speeds above 5000 deg/day (Pullen SR and
   * APC near a degenerate quadrant, where both sides are numerically
   * meaningless) and, at |lat| >= 66.5, differences under 0.05 deg/day
   * (fast-changing speeds where the difference steps disagree).
   */
  const RAD = Math.PI / 180, SUN_DEC = 10;
  for (const h of SYSTEMS) {
    it(`system ${h}`, () => {
      let worst = 0;
      for (const lat of LATS) for (const armc of ARMCS) {
        if (h === 'i' && Math.abs(lat) > 58) continue;
        // Sunshine: tan(80) * tan(10) is 1, a sweph singularity. It gives a
        // fallback on macOS and NaN cusps on Linux.
        if (h === 'I' && Math.abs(Math.abs(Math.tan(lat * RAD) * Math.tan(SUN_DEC * RAD)) - 1) < 1e-9) continue;
        const r = ref.houses_armc_ex2(armc, lat, 23.44, h as any, SUN_DEC);
        const o = ours.houses_armc_ex2(armc, lat, 23.44, h, SUN_DEC);
        const n = r.flag < 0 ? 12 : r.data.housesSpeed.length;
        const all = [...r.data.housesSpeed.slice(0, n).map((v, i) => [v, o.data.housesSpeed[i]!]),
          ...r.data.pointsSpeed.map((v, i) => [v, o.data.pointsSpeed[i]!]).filter((_, i) => !(lat === 0 && (i === 3 || i === 6)))];
        for (const [a, b] of all) {
          if (Math.abs(a!) > 5000 || Number.isNaN(a)) continue;
          const abs = Math.abs(a! - b!);
          // Inside and at the polar circles the speeds change fast and the
          // two libraries' difference steps disagree by up to 0.03 deg/day.
          if (Math.abs(lat) >= 66.5 && abs < 0.05) continue;
          worst = Math.max(worst, abs / Math.max(1, Math.abs(a!)));
        }
      }
      expect(worst, `${h} worst relative speed error`).toBeLessThan(3e-5);
    });
  }
});

describe('houses / houses_ex / houses_ex2 against sweph (dates)', () => {
  const jds: number[] = [];
  // 1900..2030, where Delta T is observed and both libraries agree.
  for (let i = 0; i < 40; i++) jds.push(2415020.5 + 47482 * ((i * 0.6180339887) % 1));
  const places: [number, number][] = [[50.1, 8.7], [-33.9, 18.4], [28.6, 77.2], [64.1, -21.9], [0, 0], [-54.8, -68.3], [40.7, -74]];
  /** Arcseconds. Measured worst: 0.006". Set with margin. */
  const TOL_AS = 0.02;

  const compare = (flag: number, h: string, label: string, tolAs = TOL_AS) => {
    let worst = 0;
    for (const jd of jds) for (const [lat, lon] of places) {
      const r = ref.houses_ex2(jd, flag, lat, lon, h as any), o = ours.houses_ex2(jd, flag, lat, lon, h);
      expect(o.flag, `${label} ${jd} ${lat}`).toBe(r.flag);
      const k = flag & C.SEFLG_RADIANS ? 180 / Math.PI : 1;
      const n = r.flag < 0 ? 12 : r.data.houses.length;
      for (let i = 0; i < n; i++) worst = Math.max(worst, dd(r.data.houses[i]! * k, o.data.houses[i]! * k) * 3600);
      for (let i = 0; i < 8; i++) {
        if (lat === 0 && (i === 3 || i === 6)) continue; // tan(90 deg), see above
        worst = Math.max(worst, dd(r.data.points[i]! * k, o.data.points[i]! * k) * 3600);
      }
      for (let i = 0; i < n; i++) {
        const a = r.data.housesSpeed[i]!, b = o.data.housesSpeed[i]!;
        if (Math.abs(a) < 5000) expect(Math.abs(a - b), `${label} speed ${i}`).toBeLessThan(1e-3 * Math.max(1, Math.abs(a)));
      }
      const p = ref.houses_ex(jd, flag, lat, lon, h as any), q = ours.houses_ex(jd, flag, lat, lon, h);
      expect(q.data.houses).toEqual(o.data.houses);
      expect(q.flag).toBe(p.flag);
    }
    expect(worst, `${label} worst arcsec`).toBeLessThan(tolAs);
  };

  it('houses() is houses_ex with flag 0', () => {
    for (const jd of jds.slice(0, 8)) {
      const r = ref.houses(jd, 50, 10, 'K'), o = ours.houses(jd, 50, 10, 'K');
      r.data.houses.forEach((c, i) => expect(dd(o.data.houses[i]!, c) * 3600).toBeLessThan(TOL_AS));
      expect(o.data.houses).toEqual(ours.houses_ex(jd, 0, 50, 10, 'K').data.houses);
    }
  });

  for (const h of ['P', 'K', 'G', 'R', 'C', 'B', 'W', 'Y', 'T', 'M', 'H', 'U']) {
    it(`tropical ${h}`, () => compare(0, h, `trop ${h}`));
  }
  it('G inside the polar circle returns 12 cusps, as sweph does', () => {
    for (const lat of [60, 67, 80, -75]) {
      const r = ref.houses_ex2(2451545, 0, lat, 0, 'G'), o = ours.houses_ex2(2451545, 0, lat, 0, 'G');
      expect(o.flag).toBe(r.flag);
      expect(o.data.houses.length, `lat ${lat}`).toBe(r.data.houses.length);
      expect(o.data.housesSpeed.length, `lat ${lat}`).toBe(r.data.housesSpeed.length);
      expect(ours.houses(2451545, lat, 0, 'G').data.houses.length).toBe(ref.houses(2451545, lat, 0, 'G').data.houses.length);
      r.data.houses.forEach((c, i) => expect(dd(o.data.houses[i]!, c) * 3600).toBeLessThan(TOL_AS));
    }
  });
  it('Sunshine: uses the apparent declination of the Sun', () => {
    // Our Sun declination differs from sweph's by up to 0.9", and Sunshine
    // cusps can magnify that a lot, so check the rule instead: the dated
    // result equals houses_armc with our ARMC, obliquity and Sun declination,
    // and with sweph's declination fed in we match sweph's cusps.
    for (const jd of jds.slice(0, 10)) for (const [lat, lon] of places) for (const h of ['I', 'i']) {
      if (h === 'i' && Math.abs(lat) > 58) continue;
      const r = ref.houses_ex2(jd, 0, lat, lon, h);
      const dec = ref.calc_ut(jd, C.SE_SUN, C.SEFLG_EQUATORIAL).data[1];
      const o = ours.houses_armc(r.data.points[2]!, lat, ref.calc_ut(jd, C.SE_ECL_NUT, 0).data[0], h, dec);
      r.data.houses.forEach((c, i) => expect(dd(o.data.houses[i]!, c), `${h} ${jd} ${lat} cusp ${i + 1}`).toBeLessThan(1e-8));
    }
  });
  it('SEFLG_NONUT uses mean sidereal time and mean obliquity', () => compare(C.SEFLG_NONUT, 'P', 'nonut'));
  it('SEFLG_RADIANS: cusps and points in radians, speeds in degrees', () => compare(C.SEFLG_RADIANS, 'P', 'radians'));

  describe('sidereal', () => {
    afterAll(() => { ref.set_sid_mode(0, 0, 0); ours.set_sid_mode(0, 0, 0); });
    const modes: [string, number][] = [
      ['Lahiri', C.SE_SIDM_LAHIRI], ['Fagan-Bradley', C.SE_SIDM_FAGAN_BRADLEY], ['Raman', C.SE_SIDM_RAMAN],
      ['Krishnamurti', C.SE_SIDM_KRISHNAMURTI], ['True Citra', C.SE_SIDM_TRUE_CITRA],
    ];
    for (const [name, mode] of modes) {
      it(`${name}: ayanamsa with nutation subtracted (without, under SEFLG_NONUT)`, () => {
        ref.set_sid_mode(mode, 0, 0); ours.set_sid_mode(mode, 0, 0);
        compare(C.SEFLG_SIDEREAL, 'P', `${name}`, 0.03);
        // True Citra: 0.021" from the ayanamsa module (star position).
        compare(C.SEFLG_SIDEREAL | C.SEFLG_NONUT, 'O', `${name} nonut`, 0.03);
        // Whole sign and 1=Aries are laid out on the sidereal zodiac.
        compare(C.SEFLG_SIDEREAL, 'W', `${name} W`);
        compare(C.SEFLG_SIDEREAL, 'N', `${name} N`);
      });
    }
    it('J2000 / J1900 / B1950 work on the ecliptic of their epoch', () => {
      for (const mode of [C.SE_SIDM_J2000, C.SE_SIDM_J1900, C.SE_SIDM_B1950]) {
        ref.set_sid_mode(mode, 0, 0); ours.set_sid_mode(mode, 0, 0);
        compare(C.SEFLG_SIDEREAL, 'P', `mode ${mode}`);
      }
    });
    it('SE_SIDBIT_ECL_T0: houses on the ecliptic of the epoch', () => {
      // 0.5": the ayanamsa at t0 for Fagan-Bradley differs by 0.41" (ayanamsa module).
      // Avoid the year after the epoch, where sweph's result jumps by up to 2*dpsi.
      for (const mode of [C.SE_SIDM_LAHIRI, C.SE_SIDM_FAGAN_BRADLEY, C.SE_SIDM_J1900, C.SE_SIDM_B1950]) {
        ref.set_sid_mode(mode | C.SE_SIDBIT_ECL_T0, 0, 0); ours.set_sid_mode(mode | C.SE_SIDBIT_ECL_T0, 0, 0);
        compare(C.SEFLG_SIDEREAL, 'P', `ecl_t0 ${mode}`, 0.5);
      }
    });
  });
});

describe('house_pos', () => {
  /**
   * House units (1 = one house). Measured worst 3e-8: sweph nudges bodies by
   * a milliarcsecond in some systems. Polich-Page near the poles, Koch inside
   * the polar circles and Krusinski at latitude exactly 0 have rare sweph
   * branch choices we do not copy; those inputs are left out.
   */
  const lats = [-80, -60, -45, -30, -10, 0.5, 10, 30, 45, 60, 80];
  const RAD = Math.PI / 180, SUN_DEC = 10;
  for (const h of SYSTEMS) {
    it(`system ${h}`, () => {
      let worst = 0;
      const per = h === 'G' ? 36 : 12;
      // Sunshine house_pos uses the Sun declination of the last Sunshine
      // house call (global state in sweph); set it the same on both sides.
      ref.houses_armc(0, 0, 23.44, 'I', 10); ours.houses_armc(0, 0, 23.44, 'I', 10);
      for (const lat of lats) for (const armc of [5, 42, 116, 190, 264, 338]) for (let lon = 3; lon < 360; lon += 29) for (const b of [0, -7, 15]) {
        if (h === 'T' && Math.abs(lat) > 50) continue;
        if (h === 'K' && Math.abs(lat) > 66) continue;
        // Sunshine with a Sun that never rises or sets: sweph's house_pos
        // takes branches we do not copy.
        if ((h === 'I' || h === 'i') && Math.abs(lat) >= 80) continue;
        const r = ref.house_pos(armc, lat, 23.44, h as any, [lon, b]);
        const o = ours.house_pos(armc, lat, 23.44, h, [lon, b]);
        expect(o.error, `${h} lat=${lat} armc=${armc} lon=${lon} b=${b}`).toBe(r.error);
        let e = Math.abs(o.data - r.data);
        e = Math.min(e, Math.abs(e - per));
        worst = Math.max(worst, e);
        expect(e, `${h} lat=${lat} armc=${armc} lon=${lon} b=${b} ref=${r.data} ours=${o.data}`).toBeLessThan(1e-7);
      }
      expect(worst).toBeLessThan(1e-7);
    });
  }

  it('Sunshine house_pos follows the last Sunshine declination', () => {
    for (const dec of [-20, 0, 15]) {
      ref.houses_armc(5, 50, 23.44, 'I', dec); ours.houses_armc(5, 50, 23.44, 'I', dec);
      ref.houses_armc(5, 50, 23.44, 'P'); ours.houses_armc(5, 50, 23.44, 'P'); // does not reset it
      for (const lon of [3, 77, 150, 260]) {
        expect(Math.abs(ours.house_pos(5, 50, 23.44, 'I', [lon, 2]).data - ref.house_pos(5, 50, 23.44, 'I', [lon, 2]).data)).toBeLessThan(1e-7);
      }
    }
  });

  it('a body on a cusp sits at the whole house number', () => {
    for (const h of ['A', 'P', 'K', 'R', 'C', 'O']) {
      const c = ours.houses_armc(34, 50, 23.44, h).data.houses;
      c.forEach((x, i) => expect(ours.house_pos(34, 50, 23.44, h, [x, 0]).data).toBeCloseTo(i + 1, 6));
    }
  });
});

describe('house_name', () => {
  it('every character, empty and long strings', () => {
    for (let code = 32; code < 127; code++) {
      const ch = String.fromCharCode(code);
      expect(ours.house_name(ch), ch).toBe(ref.house_name(ch));
    }
    for (const s of ['', 'PX', 'Pa', 'ii', 'iK']) expect(ours.house_name(s)).toBe(ref.house_name(s));
  });
});

describe('argument checks match the binding', () => {
  const same = (f: (lib: any) => unknown) => {
    let a = '', b = '';
    try { f(ref); } catch (e) { a = `${(e as Error).constructor.name}: ${(e as Error).message}`; }
    try { f(ours); } catch (e) { b = `${(e as Error).constructor.name}: ${(e as Error).message}`; }
    expect(b).toBe(a);
    expect(a).not.toBe('');
  };
  it('houses family', () => {
    same((l) => l.houses());
    same((l) => l.houses(1, 2, 3));
    same((l) => l.houses('x', 2, 3, 'P'));
    same((l) => l.houses(1, 'x', 3, 'P'));
    same((l) => l.houses(1, 2, 'x', 'P'));
    same((l) => l.houses(1, 2, 3, 4));
    same((l) => l.houses(1, 2, 3, null));
    for (const fn of ['houses_ex', 'houses_ex2']) {
      same((l) => l[fn]());
      same((l) => l[fn](1, 0, 2, 3));
      same((l) => l[fn]('x', 0, 2, 3, 'P'));
      same((l) => l[fn](1, 'x', 2, 3, 'P'));
      same((l) => l[fn](1, 0, 'x', 3, 'P'));
      same((l) => l[fn](1, 0, 2, 'x', 'P'));
      same((l) => l[fn](1, 0, 2, 3, 5));
    }
    for (const fn of ['houses_armc', 'houses_armc_ex2']) {
      same((l) => l[fn]());
      same((l) => l[fn]('x', 2, 3, 'P'));
      same((l) => l[fn](1, 'x', 3, 'P'));
      same((l) => l[fn](1, 2, 'x', 'P'));
      same((l) => l[fn](1, 2, 3, 4));
    }
  });
  it('house_name, house_pos, gauquelin_sector', () => {
    same((l) => l.house_name());
    same((l) => l.house_name(1));
    same((l) => l.house_pos());
    same((l) => l.house_pos('x', 2, 3, 'P', [1, 2]));
    same((l) => l.house_pos(1, 'x', 3, 'P', [1, 2]));
    same((l) => l.house_pos(1, 2, 'x', 'P', [1, 2]));
    same((l) => l.house_pos(1, 2, 3, 4, [1, 2]));
    same((l) => l.house_pos(1, 2, 3, 'P', 5));
    same((l) => l.house_pos(1, 2, 3, 'P', [1]));
    same((l) => l.house_pos(1, 2, 3, 'P', ['a', 'b']));
    same((l) => l.gauquelin_sector());
    same((l) => l.gauquelin_sector(1, 0, null, 0, 0, [1, 2, 3], 0));
    same((l) => l.gauquelin_sector('x', 0, null, 0, 0, [1, 2, 3], 0, 0));
    same((l) => l.gauquelin_sector(1, 'x', null, 0, 0, [1, 2, 3], 0, 0));
    same((l) => l.gauquelin_sector(1, 0, 5, 0, 0, [1, 2, 3], 0, 0));
    same((l) => l.gauquelin_sector(1, 0, undefined, 0, 0, [1, 2, 3], 0, 0));
    same((l) => l.gauquelin_sector(1, 0, null, 'x', 0, [1, 2, 3], 0, 0));
    same((l) => l.gauquelin_sector(1, 0, null, 0, 'x', [1, 2, 3], 0, 0));
    same((l) => l.gauquelin_sector(1, 0, null, 0, 0, [1, 2], 0, 0));
    same((l) => l.gauquelin_sector(1, 0, null, 0, 0, [1, 2, 3], 'x', 0));
    same((l) => l.gauquelin_sector(1, 0, null, 0, 0, [1, 2, 3], 0, 'x'));
  });
  it('extra arguments are ignored; a non-number declination counts as 0', () => {
    expect(ours.houses_armc(1, 2, 3, 'I', 'x' as any).data).toEqual(ours.houses_armc(1, 2, 3, 'I', 0).data);
    expect(ours.house_pos(1, 50, 23, 'P', [1, 2, 3] as any).data).toBe(ours.house_pos(1, 50, 23, 'P', [1, 2]).data);
  });
});

describe('gauquelin_sector', () => {
  const jds: number[] = [];
  for (let i = 0; i < 12; i++) jds.push(2433282.5 + 30000 * ((i * 0.6180339887) % 1));
  /**
   * Sector units. Methods 0 and 1 follow the body's position, 2 to 5 its
   * rise and set times; both follow our ephemeris. Measured worst 1.7e-4
   * (Mars, about 1.5 arcsec of position).
   */
  for (const meth of [0, 1, 2, 3, 4, 5]) {
    it(`method ${meth}`, () => {
      let worst = 0;
      for (const jd of jds) for (const ipl of [C.SE_SUN, C.SE_MOON, C.SE_MARS, C.SE_JUPITER]) for (const [lon, lat] of [[10, 50], [-70, -33], [140, 10]]) {
        const r = ref.gauquelin_sector(jd, ipl, null, C.SEFLG_SWIEPH, meth, [lon, lat, 0], 1013.25, 15);
        const o = ours.gauquelin_sector(jd, ipl, null, C.SEFLG_SWIEPH, meth, [lon, lat, 0], 1013.25, 15);
        expect(o.flag, `${meth} ${jd} ${ipl}`).toBe(r.flag);
        let e = Math.abs(r.data - o.data);
        e = Math.min(e, Math.abs(e - 36));
        worst = Math.max(worst, e);
      }
      expect(worst).toBeLessThan(5e-4);
    });
  }
  it('fixed stars by name', () => {
    for (const meth of [0, 1, 2, 3]) for (const star of ['Aldebaran', 'Sirius', 'Spica']) {
      const r = ref.gauquelin_sector(2451545.3, 0, star, C.SEFLG_SWIEPH, meth, [10, 50, 0], 1013.25, 15);
      const o = ours.gauquelin_sector(2451545.3, 0, star, C.SEFLG_SWIEPH, meth, [10, 50, 0], 1013.25, 15);
      expect(o.flag, `${star} ${meth}`).toBe(r.flag);
      expect(Math.abs(o.data - r.data), `${star} ${meth}`).toBeLessThan(5e-4);
    }
  });
  it('circumpolar body: methods 0/1 still work, rise/set methods fail like sweph', () => {
    for (const meth of [0, 1, 2, 3, 4, 5]) for (const jd of [2451716.5, 2451900.5]) {
      const r = ref.gauquelin_sector(jd, C.SE_SUN, null, C.SEFLG_SWIEPH, meth, [10, 80, 0], 1013.25, 15);
      const o = ours.gauquelin_sector(jd, C.SE_SUN, null, C.SEFLG_SWIEPH, meth, [10, 80, 0], 1013.25, 15);
      expect([o.flag, o.error], `${meth} ${jd}`).toEqual([r.flag, r.error]);
      expect(Math.abs(o.data - r.data)).toBeLessThan(5e-4);
    }
  });
  it('invalid method', () => {
    const r = ref.gauquelin_sector(2451545, 0, null, 2, 6, [10, 50, 0], 0, 0);
    const o = ours.gauquelin_sector(2451545, 0, null, 2, 6, [10, 50, 0], 0, 0);
    expect([o.flag, o.error]).toEqual([r.flag, r.error]);
  });
});
