import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];

// Sidereal houses: choose the ayanamsa first, then pass SEFLG_SIDEREAL.
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const tropical = eph.houses_ex(jd, 0, 12.97, 77.59, 'E');
const sidereal = eph.houses_ex(jd, C.SEFLG_SIDEREAL, 12.97, 77.59, 'E');

console.log('tropical ascendant:', tropical.data.points[0].toFixed(4));
console.log('sidereal ascendant:', sidereal.data.points[0].toFixed(4));
console.log('difference:        ', (tropical.data.points[0] - sidereal.data.points[0]).toFixed(4), '(the ayanamsa)');
