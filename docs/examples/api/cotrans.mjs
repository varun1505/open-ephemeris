import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(2024, 3, 20, 12, 0, 0, C.SE_GREG_CAL).data[1];
const eps = eph.calc_ut(jd, C.SE_ECL_NUT, 0).data[0]; // true obliquity

// Ecliptic to equatorial: pass the obliquity as a NEGATIVE number.
const sun = eph.calc_ut(jd, C.SE_SUN, C.SEFLG_SPEED).data;
const equ = eph.cotrans([sun[0], sun[1], sun[2]], -eps);
console.log('Sun ecliptic  lon/lat:', sun[0].toFixed(4), sun[1].toFixed(4));
console.log('Sun equatorial RA/dec:', equ[0].toFixed(4), equ[1].toFixed(4));

// Check against calc_ut with SEFLG_EQUATORIAL.
const direct = eph.calc_ut(jd, C.SE_SUN, C.SEFLG_EQUATORIAL).data;
console.log('calc_ut EQUATORIAL:   ', direct[0].toFixed(4), direct[1].toFixed(4));

// Equatorial back to ecliptic: positive obliquity.
const back = eph.cotrans(equ, eps);
console.log('back to ecliptic:     ', back[0].toFixed(4), back[1].toFixed(4));

// cotrans_sp also turns the daily speeds.
const sp = eph.cotrans_sp(sun, -eps);
console.log('RA speed, dec speed (deg/day):', sp[3].toFixed(4), sp[4].toFixed(4));
