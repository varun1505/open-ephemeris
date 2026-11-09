import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];
const lon = 77.59, lat = 12.97;

// ARMC = local sidereal time in degrees.
const armc = eph.degnorm(eph.sidtime(jd) * 15 + lon);
// True obliquity of the ecliptic: calc_ut with body SE_ECL_NUT, slot 0.
const eps = eph.calc_ut(jd, C.SE_ECL_NUT, 0).data[0];

const a = eph.houses_armc(armc, lat, eps, 'P');
const b = eph.houses(jd, lat, lon, 'P');
console.log('ARMC:', armc.toFixed(4), 'obliquity:', eps.toFixed(4));
console.log('ascendant from houses_armc:', a.data.points[0].toFixed(4));
console.log('ascendant from houses:     ', b.data.points[0].toFixed(4));
