import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL);
const gast = eph.sidtime(jd);
console.log('Greenwich sidereal time:', gast.toFixed(6), 'hours');

// Local sidereal time: add east longitude / 15.
const lon = 77.59; // Bangalore
console.log('Local sidereal time:', ((gast + lon / 15) % 24).toFixed(6), 'hours');

// sidtime0 with your own obliquity and nutation, in degrees.
const nut = eph.calc_ut(jd, C.SE_ECL_NUT, 0).data; // [true eps, mean eps, nut lon, nut obl]
console.log('sidtime0:', eph.sidtime0(jd, nut[0], nut[2]).toFixed(6), 'hours');
