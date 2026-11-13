import * as A from '../../src/api/time.ts';
import * as S from '../../src/api/settings.ts';
import { resetState } from '../../src/state.ts';
import { constants as K } from '../../src/constants.ts';
import { save, spread } from './lib.ts';

const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: (e as Error).message }; } };
const jds = [...spread(30, -2000000, 5000000), ...spread(50, 2305447.5, 2634166.5), 2441317.5, 2451545, 2457754.5, 2457753.999, 0, -0.5, 2299160.5, 2299159.5];
const cal: number[][] = [];
for (const y of [-13000, -4713, -1, 0, 1, 1582, 1600, 1900, 1972, 2000, 2016, 2024, 2100, 9999]) {
  for (const [m, d, h] of [[1, 1, 0], [2, 28, 12], [2, 29, 6.5], [2, 30, 0], [3, 1, 23.999], [10, 4, 0], [10, 10, 3], [10, 15, 0], [12, 31, 18], [13, 1, 0], [4, 31, 1], [0, 5, 0], [6, 0, 0], [6, 15.5, 0]]) cal.push([y, m!, d!, h!]);
}
cal.push([2000.5, 1, 1, 0], [NaN, 1, 1, 0], [2000, NaN, 1, 0], [2000, 1, 1, NaN]);

const utc: number[][] = [
  // Valid times, leap seconds included.
  [2016, 12, 31, 23, 59, 60], [2016, 12, 31, 23, 59, 60.5], [2016, 12, 31, 23, 59, 59.9], [2017, 1, 1, 0, 0, 0],
  [2015, 6, 30, 23, 59, 60], [2000, 1, 1, 12, 0, 0], [1972, 1, 1, 0, 0, 0], [1971, 12, 31, 23, 59, 59],
  [1972, 6, 30, 23, 59, 60], [1990, 8, 15, 4, 30, 0], [1800, 3, 4, 5, 6, 7.5], [2100, 2, 28, 23, 59, 59.999],
  [2024, 2, 29, 12, 34, 56.789], [1600, 1, 1, 0, 0, 60.5], [1960, 5, 5, 5, 5, 60.99], [-500, 3, 1, 6, 30, 15],
  [2024, 3, 20, 3, 6, 0], [2024, 3, 20, 3.5, 6.25, 0], [2024, 3, 20, NaN, 6, 0], [2024, 3, 20, 3, NaN, 0], [2024, 3, 20, 3, 6, NaN],
  // No leap second at that time.
  [2014, 6, 30, 23, 59, 60], [2016, 12, 31, 12, 0, 60], [2016, 12, 31, 5, 7, 60.125], [2016, 12, 31, 23, 58, 60.625],
  [2016, 12, 30, 23, 59, 60.375], [2000, 1, 1, 0, 0, 60.875], [2000, 1, 1, 9, 9, 60.005], [2000, 1, 1, 10, 10, 60.995],
  [2000, 1, 1, 1.5, 2.25, 60], [2020, 2, 2, NaN, 59, 60.5], [2020, 2, 2, 23, NaN, 60.5],
  // Invalid time.
  [2015, 6, 30, 23, 59, 61], [2000, 1, 1, 24, 0, 0], [2000, 1, 1, -1, 0, 0], [2000, 1, 1, 0, 60, 0], [2000, 1, 1, 0, -1, 0],
  [2000, 1, 1, 0, 0, -1], [2000, 1, 1, 0, 0, -0.001], [2000, 1, 1, 0, 0, -0.005], [2000, 1, 1, 0, 0, -0.015],
  [2000, 1, 1, 0, 0, -0.125], [2000, 1, 1, 0, 0, -1e-7], [2000, 1, 1, 0, 0, 61.125], [2000, 1, 1, 0, 0, 61.375],
  [2000, 1, 1, 0, 0, 61.625], [2000, 1, 1, 0, 0, 61.875], [2000, 1, 1, 0, 0, 61.005], [2000, 1, 1, 0, 0, 61.015],
  [2000, 1, 1, 0, 0, 100.125], [2000, 1, 1, 0, 0, 123456789.625], [2000, 1, 1, 0, 0, 99.995], [2000, 1, 1, 0, 0, 999.999],
  [2000, 1, 1, 0, 0, 1e21], [2000, 1, 1, 0, 0, 1.5e300], [2000, 1, 1, 0, 0, 123456789012345680000], [2000, 1, 1, 0, 0, Infinity],
  [2000, 1, 1, 0, 0, -Infinity], [2000, 1, 1, 0, 0, 562949953421312.125], [2000, 1, 1, 25.5, 61.25, 0], [2000, 1, 1, 1e21, 0, 0],
  [2000, 1, 1, -1.5e-7, 0, 0], [2000, 1, 1, 0, 1e-6, 62], [2000, 1, 1, 23.000001, 0, 0], [2000, 1, 1, Infinity, 0, 0], [2000, 1, 1, 0, -Infinity, 0],
  [2000, 1, 1, 123456789012345680000, 1.2345e25, 0], [2000, 1, 1, -0.00001234, 0, 0],
  // Invalid date.
  [2000, 2, 30, 0, 0, 0], [2001, 2, 29, 12, 0, 0], [2000, 13, 1, 0, 0, 0], [2000, 0, 1, 0, 0, 0], [2000, 4, 31, 0, 0, 0],
  [2000.5, 1, 1, 0, 0, 0], [2000, 1.25, 1, 0, 0, 0], [2000, 1, 1.5, 0, 0, 0], [NaN, 1, 1, 0, 0, 0], [2000, NaN, 1, 0, 0, 0],
  [2000, 1, NaN, 0, 0, 0], [1e21, 1, 1, 0, 0, 0], [1.5e22, 1, 1, 0, 0, 0], [2000, 1, 1e-7, 0, 0, 0], [2000, 1, 0.000001, 0, 0, 0],
  [2000, -0, 1, 0, 0, 0], [2000, 1, -5, 0, 0, 0], [1582, 10, 10, 0, 0, 0], [1900, 2, 29, 0, 0, 0], [2000, 1, 1.0000001, 0, 0, 0],
  [Infinity, 1, 1, 0, 0, 0], [2000, 1, 0.1 + 0.2, 0, 0, 0], [2000, 1, 5e-324, 0, 0, 0], [2000, 1, 1.7976931348623157e308, 0, 0, 0],
];

/** `full` is false for the second pass: only what depends on Delta T. */
function run(full: boolean) {
  const dt = (r: A.DateObject2) => [r.year, r.month, r.day, r.hour, r.minute, r.second];
  const tr = (r: { flag: number; error: string; data: number }) => ({ flag: r.flag, error: r.error, data: r.data });
  const tjds = [...spread(40, 2305447.5, 2634166.5), 2451545, 2451545.25, 2460000.75, 2415020.5];
  return {
    julday: !full ? [] : cal.flatMap(([y, m, d, h]) => [0, 1].map((g) => ({ in: [y, m, d, h, g], out: A.julday(y!, m!, d!, h!, g) }))),
    revjul: !full ? [] : jds.flatMap((jd) => [0, 1].map((g) => { const r = A.revjul(jd, g); return { in: [jd, g], out: [r.year, r.month, r.day, r.hour] }; })),
    dateConversion: !full ? [] : cal.flatMap(([y, m, d, h], i) => (i % 14 === 0 ? ['g', 'j', '', 'G', 'greg'] : ['g', 'j']).map((c) => { const r = A.date_conversion(y!, m!, d!, h!, c); return { in: [y, m, d, h], cal: c, flag: r.flag, data: r.data }; })),
    dayOfWeek: !full ? [] : jds.map((jd) => [jd, A.day_of_week(jd)]),
    deltat: jds.map((jd) => { const e = A.deltat_ex(jd, K.SEFLG_MOSEPH); return { in: jd, deltat: A.deltat(jd), exError: e.error, exData: e.data }; }),
    utcToJd: utc.flatMap((u) => [0, 1].map((g) => { const r = A.utc_to_jd(u[0]!, u[1]!, u[2]!, u[3]!, u[4]!, u[5]!, g); return { in: [...u, g], flag: r.flag, error: r.error, data: r.data }; })),
    jdToUtc: [...spread(40, 2441000, 2460000), 2457754.5007775, 2457754.5007660, 2457754.50078, 2457754.5, 2441317.5, 2400000.3, 2457204.5007776].flatMap((jd) => [0, 1].map((g) => (
      { in: [jd, g], et: dt(A.jdet_to_utc(jd, g)), ut: dt(A.jdut1_to_utc(jd, g)) }))),
    timeZone: !full ? [] : utc.slice(0, 18).flatMap((u) => [0, 5.5, -8, 12.75, -0.25].map((tz) => ({ in: [...u, tz], out: dt(A.utc_time_zone(u[0]!, u[1]!, u[2]!, u[3]!, u[4]!, u[5]!, tz)) }))),
    sidtime: tjds.map((t) => [t, A.sidtime(t)]),
    sidtime0: tjds.flatMap((t, i) => [[23.4392911, -0.0038], [23.5, 0.0049], [0, 0], [84381.406 / 3600, 1e-3 * i]].map(([eps, nut]) => ({ in: [t, eps, nut], out: A.sidtime0(t, eps!, nut!) }))),
    timeEqu: [...tjds, -3e6, 9e6].map((t) => ({ in: t, out: tryCall(() => tr(A.time_equ(t))) })),
    lmtToLat: [...tjds, 9e6].flatMap((t, i) => [0, 73.86, -180, 15 * i].map((lon) => ({ in: [t, lon], out: tryCall(() => tr(A.lmt_to_lat(t, lon))) }))),
    latToLmt: [...tjds, 9e6].flatMap((t, i) => [0, 73.86, -180, 15 * i].map((lon) => ({ in: [t, lon], out: tryCall(() => tr(A.lat_to_lmt(t, lon))) }))),
  };
}

resetState();
const auto = run(true);
S.set_delta_t_userdef(0.001);
const userDeltaT = run(false);
S.set_delta_t_userdef(K.SE_DELTAT_AUTOMATIC);
save('api_time', { auto, userDeltaT });
