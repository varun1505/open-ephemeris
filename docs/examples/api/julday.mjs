import eph from 'open-ephemeris';
const C = eph.constants;

// Hour is decimal: 13:45 is 13.75.
console.log(eph.julday(2000, 1, 1, 12, C.SE_GREG_CAL));
console.log(eph.julday(2024, 6, 21, 13.75, C.SE_GREG_CAL));
// Julian calendar date (before 1582 most historians use it).
console.log(eph.julday(1066, 10, 14, 0, C.SE_JUL_CAL));
