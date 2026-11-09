import eph from 'open-ephemeris';
const C = eph.constants;
const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];
const lat = 12.97, lon = 77.59;

const h = eph.houses_ex2(jd, 0, lat, lon, 'P');
console.log('flag', h.flag);
console.log('cusps ', h.data.houses.map((x) => x.toFixed(2)).join(' '));
const names = ['asc', 'mc', 'armc', 'vertex', 'equasc', 'coasc1', 'coasc2', 'polasc'];
h.data.points.forEach((p, i) => console.log(names[i].padEnd(7), p.toFixed(4)));

// The same chart from ARMC: sidereal time at the place, in degrees.
const armc = h.data.points[2];
const eps = eph.calc_ut(jd, C.SE_ECL_NUT, 0).data[0]; // true obliquity
const h2 = eph.houses_armc(armc, lat, eps, 'P');
console.log('\nfrom ARMC, asc', h2.data.points[0].toFixed(4));

// Which house is the Sun in? house_pos gives 1.0 to 12.999.
const sun = eph.calc_ut(jd, C.SE_SUN, 0).data;
const pos = eph.house_pos(armc, lat, eps, 'P', [sun[0], sun[1]]).data;
console.log('Sun house position', pos.toFixed(4), '-> house', Math.floor(pos));

// Sidereal whole-sign houses.
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const w = eph.houses_ex2(jd, C.SEFLG_SIDEREAL, lat, lon, 'W');
console.log('\nsidereal asc', w.data.points[0].toFixed(4));
console.log('whole-sign cusps', w.data.houses.join(' '));
