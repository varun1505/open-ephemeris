import * as T from '../../src/core/time.ts';
import { state, resetState } from '../../src/state.ts';
import { save, spread } from './lib.ts';

const jds = [...spread(60, -2000000, 5000000), ...spread(120, 2305447.5, 2634166.5), 2441317.5, 2451545, 2457754.5, 2457753.999, 0, -0.5];
const cal: number[][] = [];
for (const y of [-13000, -4713, -4001, -4000, -1, 0, 1, 1582, 1600, 1900, 1972, 2000, 2016, 2024, 2400, 9999]) {
  for (const [m, d, h] of [[1, 1, 0], [2, 28, 12], [2, 29, 6.5], [3, 1, 23.999], [10, 4, 0], [10, 15, 0], [12, 31, 18]]) cal.push([y, m!, d!, h!]);
}
const utc: number[][] = [
  [2016, 12, 31, 23, 59, 60], [2016, 12, 31, 23, 59, 60.5], [2016, 12, 31, 23, 59, 59.9], [2017, 1, 1, 0, 0, 0],
  [2015, 6, 30, 23, 59, 60], [2015, 6, 30, 23, 59, 61], [2014, 6, 30, 23, 59, 60], [2000, 1, 1, 12, 0, 0],
  [1972, 1, 1, 0, 0, 0], [1971, 12, 31, 23, 59, 59], [1972, 6, 30, 23, 59, 60], [1990, 8, 15, 4, 30, 0],
  [1800, 3, 4, 5, 6, 7.5], [2100, 2, 28, 23, 59, 59.999], [2024, 2, 29, 12, 34, 56.789], [2016, 12, 31, 12, 0, 60],
];

function run() {
  return {
    julday: cal.flatMap(([y, m, d, h]) => [0, 1].map((g) => ({ in: [y, m, d, h, g], out: T.julday(y!, m!, d!, h!, g) }))),
    revjul: jds.flatMap((jd) => [0, 1].map((g) => { const r = T.revjul(jd, g); return { in: [jd, g], out: [r.year, r.month, r.day, r.hour] }; })),
    deltaTYear: [...spread(200, -3000, 4000), ...spread(100, 1900, 2100), -720, 400, 1952.4, 1955, 1973, 1973.0833333333333, 2500, 2026, 2030].map((y) => ({ in: y, out: T.deltaTSecondsForYear(y) })),
    deltat: jds.map((jd) => ({ in: jd, out: [T.deltat(jd), T.utToTt(jd), T.ttToUt(jd), T.dayOfWeek(jd)] })),
    utcToJd: utc.flatMap((u) => [0, 1].map((g) => { const r = T.utcToJd(u[0]!, u[1]!, u[2]!, u[3]!, u[4]!, u[5]!, g); return { in: [...u, g], out: r ? [r.et, r.ut] : null }; })),
    jdToUtc: [...spread(80, 2441000, 2460000), 2457754.5007775, 2457754.5007660, 2457754.50078, 2457754.5, 2441317.5, 2400000.3, 2457204.5007776].flatMap((jd) => [0, 1].map((g) => {
      const a = T.jdetToUtc(jd, g), b = T.jdut1ToUtc(jd, g);
      const f = (r: T.DateTime) => [r.year, r.month, r.day, r.hour, r.minute, r.second];
      return { in: [jd, g], et: f(a), ut: f(b) };
    })),
    timeZone: utc.flatMap((u) => [0, 5.5, -8, 12.75, -0.25].map((tz) => {
      const r = T.utcTimeZone(u[0]!, u[1]!, u[2]!, u[3]!, u[4]!, u[5]!, tz);
      return { in: [...u, tz], out: [r.year, r.month, r.day, r.hour, r.minute, r.second] };
    })),
  };
}

resetState();
const base = run();
state.tidAcc = -23.8946;
const tid = run();
state.tidAcc = 999999;
const auto = run();
resetState();
state.deltaTUserDef = 0.0007;
const user = run();
resetState();
save('time', { default: base, tid, auto, user });
