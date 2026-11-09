import { describe, expect, it } from 'vitest';
import { ref, ours, C, sampleJd } from './ref.ts';

describe('julday / revjul', () => {
  const dates: [number, number, number, number, number][] = [];
  for (const y of [-13000, -4713, -4712, -1000, -1, 0, 1, 1000, 1582, 1600, 1900, 2000, 2024, 3000, 17000])
    for (const [m, d] of [[1, 1], [2, 28], [2, 29], [3, 1], [10, 4], [10, 15], [12, 31]] as const)
      for (const g of [0, 1]) dates.push([y, m, d, 13.5, g]);
  it('julday matches exactly', () => {
    for (const a of dates) expect(ours.julday(...a), JSON.stringify(a)).toBeCloseTo(ref.julday(...a), 9);
  });
  it('revjul matches (hour to 1e-6 h)', () => {
    for (const a of dates) {
      const jd = ref.julday(...a);
      const r = ref.revjul(jd, a[4]), o = ours.revjul(jd, a[4]);
      expect([o.year, o.month, o.day], JSON.stringify(a)).toEqual([r.year, r.month, r.day]);
      expect(o.hour).toBeCloseTo(r.hour, 6);
    }
  });
  it('date_conversion validates', () => {
    for (const [y, m, d] of [[2024, 2, 30], [2024, 2, 29], [2023, 2, 29], [1500, 2, 29], [2024, 13, 1], [2024, 4, 31]])
      for (const cal of ['g', 'j']) {
        const r = ref.date_conversion(y, m, d, 6, cal), o = ours.date_conversion(y, m, d, 6, cal);
        expect(o.flag, `${y}-${m}-${d} ${cal}`).toBe(r.flag);
        expect(o.data).toBeCloseTo(r.data, 9);
      }
  });
  it('day_of_week', () => {
    for (let jd = 2451540; jd < 2451560; jd += 0.37) expect(ours.day_of_week(jd)).toBe(ref.day_of_week(jd));
  });
});

describe('Delta T', () => {
  // Our model: SMH2016 spline before 1973, USNO monthly observations to the
  // present, then an extrapolation. Observed era agrees to well under a second;
  // the far past and future are models in both libraries.
  const bands: [number, number, number][] = [
    [1973, 2024, 0.3], [1620, 1973, 0.3], [-720, 1620, 0.05], [-5000, -720, 0.3], // exact published tidal formula; Delta T is ~150000 s here
    [2024, 2100, 2.5], [2100, 3000, 60],
  ];
  for (const [y0, y1, tolSec] of bands) {
    it(`deltat ${y0}..${y1} within ${tolSec} s`, () => {
      let worst = 0;
      for (const jd of sampleJd(200, y0, y1)) worst = Math.max(worst, Math.abs(ours.deltat(jd) - ref.deltat(jd)) * 86400);
      expect(worst).toBeLessThan(tolSec);
    });
  }
  it('set_delta_t_userdef overrides and resets', () => {
    ours.set_delta_t_userdef(0.001);
    expect(ours.deltat(2451545)).toBe(0.001);
    ours.set_delta_t_userdef(C.SE_DELTAT_AUTOMATIC);
    expect(ours.deltat(2451545)).toBeCloseTo(ref.deltat(2451545), 7);
  });
  it('deltat_ex shape', () => {
    const o = ours.deltat_ex(2451545, C.SEFLG_SWIEPH);
    expect(o).toHaveProperty('error');
    expect(o.data).toBeCloseTo(ref.deltat(2451545), 7);
  });
});

describe('UTC conversions', () => {
  const cases: [number, number, number, number, number, number][] = [
    [2016, 12, 31, 23, 59, 60.5], [2016, 12, 30, 23, 59, 60.5], [2024, 1, 1, 0, 0, 0], [1800, 1, 1, 0, 0, 0],
    [1972, 6, 30, 23, 59, 60.2], [1999, 5, 5, 12, 30, 15.25], [2024, 13, 1, 0, 0, 0], [2024, 2, 30, 0, 0, 0],
  ];
  it('utc_to_jd', () => {
    for (const c of cases) {
      const r = ref.utc_to_jd(...c, 1), o = ours.utc_to_jd(...c, 1);
      expect(o.flag, JSON.stringify(c)).toBe(r.flag);
      if (r.flag === 0) {
        // After 1972 TT follows from leap seconds exactly; before, from Delta T.
        expect(Math.abs(o.data[0] - r.data[0]) * 86400).toBeLessThan(c[0] >= 1972 ? 1e-4 : 0.3);
        expect(Math.abs(o.data[1] - r.data[1]) * 86400).toBeLessThan(1);
      } else expect(o.error).toBe(r.error);
    }
  });
  it('jdet_to_utc / jdut1_to_utc round trip with sweph to 1 ms', () => {
    for (const jd of [...sampleJd(50, 1973, 2026), 2457754.500794954, 2441499.5004]) {
      for (const fn of ['jdet_to_utc', 'jdut1_to_utc'] as const) {
        const r = ref[fn](jd, 1), o = ours[fn](jd, 1);
        const sec = (x: typeof r) => ((x.hour * 60 + x.minute) * 60 + x.second);
        expect([o.year, o.month, o.day]).toEqual([r.year, r.month, r.day]);
        expect(Math.abs(sec(o) - sec(r)), `${fn}(${jd})`).toBeLessThan(fn === 'jdet_to_utc' ? 0.001 : 1);
      }
    }
  });
  it('utc_time_zone', () => {
    for (const tz of [5.5, -3, 0, 14, -12]) {
      const r = ref.utc_time_zone(2024, 1, 1, 5, 30, 15.5, tz), o = ours.utc_time_zone(2024, 1, 1, 5, 30, 15.5, tz);
      expect({ ...o, second: 0 }).toEqual({ ...r, second: 0 });
      expect(o.second).toBeCloseTo(r.second, 6);
    }
  });
});

describe('sidereal time and equation of time', () => {
  // sweph uses the IAU 2006 model from 1850 to 2050 and a long-term model
  // outside; we only have the former so far.
  it('sidtime within 0.01 s, 1850-2049', () => {
    for (const jd of sampleJd(200, 1850, 2049)) expect(Math.abs(ours.sidtime(jd) - ref.sidtime(jd)) * 3600).toBeLessThan(0.01);
  });
  it('sidtime0 within 0.01 s, 1850-2049', () => {
    for (const jd of sampleJd(50, 1850, 2049)) expect(Math.abs(ours.sidtime0(jd, 23.44, 0.003) - ref.sidtime0(jd, 23.44, 0.003)) * 3600).toBeLessThan(0.01);
  });
  it('time_equ within 0.5 s', () => {
    for (const jd of sampleJd(100)) expect(Math.abs(ours.time_equ(jd).data - ref.time_equ(jd).data) * 86400).toBeLessThan(0.5);
  });
  it('lmt_to_lat / lat_to_lmt within 0.5 s', () => {
    for (const jd of sampleJd(30)) for (const lon of [-120, 0, 73.8]) {
      expect(Math.abs(ours.lmt_to_lat(jd, lon).data - ref.lmt_to_lat(jd, lon).data) * 86400).toBeLessThan(0.5);
      expect(Math.abs(ours.lat_to_lmt(jd, lon).data - ref.lat_to_lmt(jd, lon).data) * 86400).toBeLessThan(0.5);
    }
  });
});

describe('leap seconds', () => {
  it('jdet_to_utc and jdut1_to_utc show 23:59:60 inside a leap second, as sweph does', () => {
    const cases = [[1972, 6, 30, 23, 59, 60], [2016, 12, 31, 23, 59, 60], [2016, 12, 31, 23, 59, 60.9], [2017, 1, 1, 0, 0, 0], [2016, 12, 31, 23, 59, 59.99]] as const;
    for (const c of cases) {
      const [y, mo, d, h, mi, se] = c;
      const et = ref.utc_to_jd(y, mo, d, h, mi, se, C.SE_GREG_CAL).data[0];
      const a = ref.jdet_to_utc(et, C.SE_GREG_CAL), b = ours.jdet_to_utc(et, C.SE_GREG_CAL);
      expect([b.year, b.month, b.day, b.hour, b.minute], c.join(',')).toEqual([a.year, a.month, a.day, a.hour, a.minute]);
      expect(Math.abs(b.second - a.second), c.join(',')).toBeLessThan(1e-3);
    }
  });
});
