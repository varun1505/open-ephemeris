import eph from 'open-ephemeris';
const C = eph.constants;
const jd = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

const bodies = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 21, 22, 40, 48, 10433];
for (const b of bodies) {
  const r = eph.calc_ut(jd, b, 0);
  const result = r.flag < 0 ? `error: ${r.error.split('\n')[0]}` : r.data[0].toFixed(4);
  console.log(String(b).padStart(5), eph.get_planet_name(b).padEnd(26), result);
}
