import { afterAll, describe, expect, it } from 'vitest';
import { ref, ours, C, arcsec, both, sampleJd } from './ref.ts';

/**
 * Worst-case agreement with sweph (Swiss Ephemeris files) over 1900-2100,
 * measured with the Astronomy Engine backend. These limits are about the
 * engine's accuracy, not the API: a more precise engine tightens them.
 * [lon/RA arcsec, lat/dec arcsec, speed arcsec/day]
 */
const TOL: Record<number, [number, number, number]> = {
  0: [3, 3, 0.5], 1: [5, 3, 4], 2: [15, 10, 4], 3: [20, 12, 2], 4: [14, 13, 1], 5: [13, 14, 0.5],
  6: [16, 25, 0.5], 7: [14, 22, 0.5], 8: [22, 18, 0.5], 9: [11, 4, 0.5],
  10: [0.5, 0.5, 0.5], 11: [25, 10, 70], 12: [1, 1, 0.5], 13: [800, 300, 3000],
};
const BODIES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const S = C.SEFLG_SPEED;
const FLAGSETS: [string, number][] = [
  ['default', S], ['no speed', 0], ['sidereal', S | C.SEFLG_SIDEREAL], ['equatorial', S | C.SEFLG_EQUATORIAL],
  ['j2000', S | C.SEFLG_J2000], ['nonut', S | C.SEFLG_NONUT], ['truepos', S | C.SEFLG_TRUEPOS],
  ['noaberr', S | C.SEFLG_NOABERR], ['nogdefl', S | C.SEFLG_NOGDEFL], ['topocentric', S | C.SEFLG_TOPOCTR],
  ['equatorial sidereal', S | C.SEFLG_EQUATORIAL | C.SEFLG_SIDEREAL], ['j2000 sidereal', S | C.SEFLG_J2000 | C.SEFLG_SIDEREAL],
  ['moshier flag', S | C.SEFLG_MOSEPH], ['icrs', S | C.SEFLG_ICRS],
];
const JDS = sampleJd(60);

afterAll(() => { both('set_sid_mode', 0, 0, 0); });

describe('calc_ut vs sweph', () => {
  both('set_sid_mode', C.SE_SIDM_LAHIRI, 0, 0);
  both('set_topo', 73.86, 18.52, 560);
  for (const [name, flag] of FLAGSETS) {
    it(`${name}: flags, longitude, latitude, distance, speeds`, () => {
      both('set_sid_mode', C.SE_SIDM_LAHIRI, 0, 0);
      // With SEFLG_MOSEPH the reference uses its own, less precise Moshier model.
      const k = flag & C.SEFLG_MOSEPH ? 1.6 : 1;
      for (const b of BODIES) {
        const [tl, tb, ts] = TOL[b]!.map((x) => x * k) as [number, number, number];
        // Topocentric Moon speed includes the observer's rotation; looser.
        const tsp = flag & C.SEFLG_TOPOCTR && b === 1 ? 30 : ts;
        for (const jd of JDS) {
          const r = ref.calc_ut(jd, b, flag), o = ours.calc_ut(jd, b, flag);
          const at = `${name} body ${b} jd ${jd}`;
          expect(o.flag, at).toBe(r.flag);
          expect(o.error, at).toBe('');
          expect(Math.abs(arcsec(o.data[0], r.data[0])), at + ' lon').toBeLessThan(tl);
          expect(Math.abs(o.data[1] - r.data[1]) * 3600, at + ' lat').toBeLessThan(tb);
          expect(Math.abs(o.data[2] - r.data[2]) / r.data[2], at + ' dist').toBeLessThan(b === 13 ? 1e-2 : b === 11 ? 3e-4 : 1e-4);
          if (flag & S) {
            expect(Math.abs(o.data[3] - r.data[3]) * 3600, at + ' lon speed').toBeLessThan(tsp);
            expect(Math.abs(o.data[4] - r.data[4]) * 3600, at + ' lat speed').toBeLessThan(tsp);
          } else {
            expect(o.data.slice(3)).toEqual([0, 0, 0]);
          }
        }
      }
    });
  }
});

describe('calc output modes', () => {
  it('radians and xyz', () => {
    for (const b of [0, 1, 4]) for (const jd of JDS.slice(0, 20)) {
      const r = ref.calc_ut(jd, b, S | C.SEFLG_RADIANS), o = ours.calc_ut(jd, b, S | C.SEFLG_RADIANS);
      expect(o.flag).toBe(r.flag);
      expect(Math.abs(o.data[0] - r.data[0]) * 206265).toBeLessThan(TOL[b]![0]);
      const rx = ref.calc_ut(jd, b, S | C.SEFLG_XYZ), ox = ours.calc_ut(jd, b, S | C.SEFLG_XYZ);
      expect(ox.flag).toBe(rx.flag);
      const len = Math.hypot(rx.data[0], rx.data[1], rx.data[2]);
      for (let i = 0; i < 3; i++) expect(Math.abs(ox.data[i]! - rx.data[i]!) / len).toBeLessThan(TOL[b]![0] / 206265 * 1.5);
    }
  });
  it('heliocentric and barycentric planets', () => {
    for (const f of [S | C.SEFLG_HELCTR, S | C.SEFLG_BARYCTR]) for (const b of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 14]) {
      for (const jd of JDS.slice(0, 20)) {
        const r = ref.calc_ut(jd, b, f), o = ours.calc_ut(jd, b, f);
        expect(o.flag, `${f} ${b}`).toBe(r.flag);
        if (r.data[2] === 0) { expect(o.data[2]).toBe(0); continue; }
        // The barycentric Sun is within 0.01 AU of the origin, so compare positions, not angles.
        if (b === 0) {
          const v = (d: number[]) => [d[2]! * Math.cos(d[1]! * Math.PI / 180) * Math.cos(d[0]! * Math.PI / 180), d[2]! * Math.cos(d[1]! * Math.PI / 180) * Math.sin(d[0]! * Math.PI / 180), d[2]! * Math.sin(d[1]! * Math.PI / 180)];
          const a = v(o.data), c = v(r.data);
          expect(Math.hypot(a[0]! - c[0]!, a[1]! - c[1]!, a[2]! - c[2]!)).toBeLessThan(1e-5);
          continue;
        }
        expect(Math.abs(arcsec(o.data[0], r.data[0])), `${f} ${b} ${jd}`).toBeLessThan(30);
      }
    }
  });
  it('Earth geocentric and Sun heliocentric are all zeros', () => {
    expect(ours.calc_ut(2451545, 14, S).data).toEqual(ref.calc_ut(2451545, 14, S).data);
    expect(ours.calc_ut(2451545, 0, S | C.SEFLG_HELCTR).data).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it('SE_ECL_NUT: obliquity and nutation', () => {
    for (const jd of JDS) {
      const r = ref.calc_ut(jd, C.SE_ECL_NUT, 0), o = ours.calc_ut(jd, C.SE_ECL_NUT, 0);
      for (let i = 0; i < 4; i++) expect(Math.abs(o.data[i]! - r.data[i]!) * 3600).toBeLessThan(0.002);
    }
  });
  it('calc (TT) equals calc_ut shifted by Delta T', () => {
    for (const jd of JDS.slice(0, 10)) {
      const r = ref.calc(jd, 1, S), o = ours.calc(jd, 1, S);
      expect(Math.abs(arcsec(o.data[0], r.data[0]))).toBeLessThan(TOL[1]![0]);
    }
  });
  it('sidereal with SE_SIDBIT_ECL_T0', () => {
    for (const m of [C.SE_SIDM_LAHIRI, C.SE_SIDM_RAMAN, C.SE_SIDM_FAGAN_BRADLEY]) {
      both('set_sid_mode', m | C.SE_SIDBIT_ECL_T0, 0, 0);
      for (const b of [0, 1, 4, 10]) for (const jd of JDS.slice(0, 15)) {
        const r = ref.calc_ut(jd, b, S | C.SEFLG_SIDEREAL), o = ours.calc_ut(jd, b, S | C.SEFLG_SIDEREAL);
        expect(Math.abs(arcsec(o.data[0], r.data[0]))).toBeLessThan(TOL[b]![0]);
        expect(Math.abs(o.data[1] - r.data[1]) * 3600).toBeLessThan(TOL[b]![1]);
      }
    }
    both('set_sid_mode', 0, 0, 0);
  });
});

describe('fictitious bodies 40-54', () => {
  // Our orbits come from the published elements cited in
  // src/core/fictitious.ts, not from sweph, so they differ from sweph's
  // values. Each tolerance is set just above the worst difference measured
  // (25 dates per range): [longitude " 1800-2200, relative distance
  // 1800-2200, longitude " 1000-3000].
  const tol: Record<number, [number, number, number]> = {
    // Neely 1980, in the fixed 1900.0 frame with rigorous precession; sweph
    // follows the same elements but reduces them to date differently.
    40: [30, 4e-6, 110], 41: [25, 3e-6, 80], 42: [20, 2e-6, 65], 43: [65, 5e-5, 230],
    44: [15, 1e-6, 50], 45: [15, 1e-6, 50], 46: [15, 1e-6, 45], 47: [12, 1e-6, 40],
    // Still fitted: no published elements found for Transpluto and Nibiru.
    48: [8, 1e-5, 10], 49: [3, 4e-6, 8],
    // Harrington 1988: same elements as sweph.
    50: [1, 2e-7, 1],
    // Le Verrier 1846 and Adams 1846 (hypothesis II): about 6' and 2'.
    51: [400, 4e-4, 1400], 52: [120, 3e-4, 750],
    // Lowell 1915: about half a degree.
    53: [1900, 3e-3, 1900],
    // Pickering: still fitted. No published Pickering orbit matches the
    // conventional one (see src/core/fictitious.ts).
    54: [20, 5e-5, 90],
  };
  it('positions within the per-body tolerance (1800-2200) and identical flags', () => {
    for (const f of [S, S | C.SEFLG_HELCTR, S | C.SEFLG_EQUATORIAL, S | C.SEFLG_SIDEREAL]) {
      both('set_sid_mode', C.SE_SIDM_LAHIRI, 0, 0);
      for (let b = 40; b <= 54; b++) for (const jd of sampleJd(25, 1800, 2200)) {
        const r = ref.calc_ut(jd, b, f), o = ours.calc_ut(jd, b, f);
        // sweph reports SWIEPH or MOSEPH here depending on whether its planet
        // file happens to be open already; compare the other bits.
        expect(o.flag & ~7, `${b} ${f}`).toBe(r.flag & ~7);
        expect(Math.abs(arcsec(o.data[0], r.data[0])), `${b} ${f} ${jd}`).toBeLessThan(tol[b]![0]);
        expect(Math.abs(o.data[2] - r.data[2]) / r.data[2], `${b} ${f} ${jd}`).toBeLessThan(tol[b]![1]);
      }
    }
  });
  it('within the per-body tolerance over AD 1000-3000', () => {
    for (let b = 40; b <= 54; b++) for (const jd of sampleJd(25, 1000, 3000)) {
      expect(Math.abs(arcsec(ours.calc(jd, b, S).data[0], ref.calc(jd, b, S).data[0])), `${b} ${jd}`).toBeLessThan(tol[b]![2]);
    }
  });
  it('55+ are unknown, like sweph without a seorbel.txt entry', () => {
    const r = ref.calc_ut(2451545, 55, S), o = ours.calc_ut(2451545, 55, S);
    expect(o.flag).toBe(-1);
    expect(o.error).toBe(r.error);
  });
});

describe('interpolated apogee and perigee (21, 22)', () => {
  // Fitted series, valid 1800-2400 (the perigee swings by +-25 degrees).
  const cases: [number, number, number, number, number][] = [
    // body, y0, y1, lon", lat"
    [21, 1800, 2150, 80, 30], [21, 2150, 2400, 130, 30], [22, 1800, 2150, 400, 120], [22, 2150, 2400, 1100, 170],
  ];
  for (const [b, y0, y1, tl, tb] of cases) it(`body ${b} ${y0}-${y1}`, () => {
    for (const jd of sampleJd(150, y0, y1)) {
      const r = ref.calc_ut(jd, b, S), o = ours.calc_ut(jd, b, S);
      expect(o.flag).toBe(r.flag);
      expect(Math.abs(arcsec(o.data[0], r.data[0])), `${b} ${jd}`).toBeLessThan(tl);
      expect(Math.abs(o.data[1] - r.data[1]) * 3600).toBeLessThan(tb);
      expect(Math.abs(o.data[2] - r.data[2]) / r.data[2]).toBeLessThan(2e-4);
    }
  });
});

describe('calc_pctr', () => {
  it('planet seen from another planet', () => {
    for (const [ipl, ctr] of [[4, 0], [0, 4], [5, 4], [1, 3], [3, 5]]) for (const jd of JDS.slice(0, 15)) {
      const r = ref.calc_pctr(jd, ipl!, ctr!, S), o = ours.calc_pctr(jd, ipl!, ctr!, S);
      expect(o.flag, `${ipl} from ${ctr}`).toBe(r.flag);
      expect(Math.abs(arcsec(o.data[0], r.data[0])), `${ipl} from ${ctr} ${jd}`).toBeLessThan(40);
    }
  });
});

describe('errors and names', () => {
  it('unsupported bodies return flag -1 with a message, like a missing ephemeris file', () => {
    for (const b of [10433, 99]) {
      const o = ours.calc_ut(2451545, b, S);
      expect(o.flag).toBe(-1);
      expect(o.error.length).toBeGreaterThan(0);
      expect(o.data).toEqual([0, 0, 0, 0, 0, 0]);
    }
  });
  it('error messages for illegal and unknown bodies', () => {
    for (const b of [23, 39, 55, 99, -2, 1000]) expect(ours.calc_ut(2451545, b, S).error, String(b)).toBe(ref.calc_ut(2451545, b, S).error);
  });
  it('get_planet_name', () => {
    for (const b of [-1, ...Array.from({ length: 23 }, (_, i) => i), 40, 48, 54, 55, 99, 10433]) {
      expect(ours.get_planet_name(b), String(b)).toBe(ref.get_planet_name(b));
    }
  });
});
