import eph from 'open-ephemeris';
const C = eph.constants;

console.log(eph.revjul(2460483.072917, C.SE_GREG_CAL));
console.log(eph.revjul(2110700.5, C.SE_JUL_CAL));
// A whole-number JD is noon. A JD ending in .5 is midnight.
console.log(eph.revjul(2451545.0, C.SE_GREG_CAL));
