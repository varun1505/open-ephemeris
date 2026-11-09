import eph from 'open-ephemeris';
const C = eph.constants;

const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const jd = eph.julday(2026, 11, 10, 12, C.SE_GREG_CAL);
const d = eph.day_of_week(jd);
console.log(d, names[d]);
