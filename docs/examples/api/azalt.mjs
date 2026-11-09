import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];
const geopos = [77.59, 12.97, 920];

const sun = eph.calc_ut(jd, C.SE_SUN, 0).data; // ecliptic longitude, latitude, distance
const [az, trueAlt, appAlt] = eph.azalt(jd, C.SE_ECL2HOR, geopos, 0, 15, [sun[0], sun[1], sun[2]]);
console.log('azimuth (from south, westward):', az.toFixed(4));
console.log('azimuth (from north, eastward):', eph.degnorm(az + 180).toFixed(4));
console.log('true altitude:    ', trueAlt.toFixed(4));
console.log('apparent altitude:', appAlt.toFixed(4), '(with refraction)');

// From equatorial coordinates instead.
const equ = eph.calc_ut(jd, C.SE_SUN, C.SEFLG_EQUATORIAL).data;
console.log('same, from RA/dec:', eph.azalt(jd, C.SE_EQU2HOR, geopos, 0, 15, [equ[0], equ[1], equ[2]])[0].toFixed(4));
