import { afterEach, describe, expect, it } from 'vitest';
import { ref, ours, C, HAS_SE_FILES } from './ref.ts';

const ephe = new URL('./ephe/', import.meta.url).pathname;
const restore = () => {
  for (const L of [ref, ours]) {
    L.close();
    if (HAS_SE_FILES) L.set_ephe_path(ephe);
    L.set_tid_acc(C.SE_TIDAL_AUTOMATIC);
  }
};

describe('settings', () => {
  afterEach(restore);

  it('set_tid_acc changes Delta T before 1955 as in sweph', () => {
    for (const t of [-23.8946, -25.58, -25.82, -26, -28]) {
      for (const y of [500, 1000, 1500, 1700, 1900, 1950, 1960, 2000]) {
        const jd = ref.julday(y, 1, 1, 0, C.SE_GREG_CAL);
        ref.set_tid_acc(t); ours.set_tid_acc(t);
        const a = ref.deltat(jd) * 86400, b = ours.deltat(jd) * 86400;
        // Same tolerance as the default Delta T model (0.1 s), scaled for old dates.
        const tol = y < 1000 ? 2 : y < 1600 ? 0.5 : 0.1;
        expect(Math.abs(a - b), `tidacc ${t} year ${y}: ${a} vs ${b}`).toBeLessThan(tol);
      }
    }
  });

  it('close() resets the sidereal mode', () => {
    for (const L of [ref, ours]) { L.set_sid_mode(C.SE_SIDM_RAMAN, 0, 0); L.close(); }
    if (HAS_SE_FILES) { ref.set_ephe_path(ephe); ours.set_ephe_path(ephe); }
    const a = ref.get_ayanamsa_ex_ut(2451545, C.SEFLG_SIDEREAL).data;
    const b = ours.get_ayanamsa_ex_ut(2451545, C.SEFLG_SIDEREAL).data;
    expect(Math.abs(a - b) * 3600).toBeLessThan(0.01);
  });

  it('SEFLG_TOPOCTR without set_topo fails, except for nodes and apogees', () => {
    for (const L of [ref, ours]) L.close();
    if (HAS_SE_FILES) { ref.set_ephe_path(ephe); ours.set_ephe_path(ephe); }
    for (const ipl of [0, 1, 4, 10, 11, 12, 13, 21, 22]) {
      const a = ref.calc_ut(2451545, ipl, C.SEFLG_TOPOCTR);
      const b = ours.calc_ut(2451545, ipl, C.SEFLG_TOPOCTR);
      expect(b.flag < 0, `body ${ipl}`).toBe(a.flag < 0);
      if (a.flag < 0) expect(b.error).toBe(a.error);
    }
  });
});
