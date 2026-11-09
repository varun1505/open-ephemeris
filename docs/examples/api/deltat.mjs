import eph from 'open-ephemeris';
const C = eph.constants;

for (const year of [1900, 1950, 2000, 2025]) {
  const jd = eph.julday(year, 1, 1, 0, C.SE_GREG_CAL);
  const days = eph.deltat(jd);
  console.log(year, (days * 86400).toFixed(2), 'seconds');
}
console.log(eph.deltat_ex(eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL), C.SEFLG_SWIEPH));
