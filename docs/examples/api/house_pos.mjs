import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];
const lon = 77.59, lat = 12.97;
const armc = eph.degnorm(eph.sidtime(jd) * 15 + lon);
const eps = eph.calc_ut(jd, C.SE_ECL_NUT, 0).data[0];

const moon = eph.calc_ut(jd, C.SE_MOON, 0).data; // [longitude, latitude, ...]
const pos = eph.house_pos(armc, lat, eps, 'P', [moon[0], moon[1]]);
console.log('Moon longitude:', moon[0].toFixed(4));
console.log('house position:', pos.data.toFixed(4));
console.log('so the Moon is in house', Math.floor(pos.data), 'and', ((pos.data % 1) * 100).toFixed(0) + '% of the way through it');
