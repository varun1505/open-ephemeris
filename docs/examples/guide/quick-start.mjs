import eph from 'open-ephemeris';
const C = eph.constants;

// 15 August 1990, 10:00 in India (UTC+5:30) is 04:30 UTC.
const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];

const sun = eph.calc_ut(jd, C.SE_SUN, C.SEFLG_SPEED);
const moon = eph.calc_ut(jd, C.SE_MOON, C.SEFLG_SPEED);
const h = eph.houses(jd, 12.97, 77.59, 'P'); // Placidus houses for Bangalore

console.log('Sun longitude      ', sun.data[0].toFixed(4));
console.log('Moon longitude     ', moon.data[0].toFixed(4));
console.log('Ascendant          ', h.data.points[0].toFixed(4));
console.log('Midheaven (MC)     ', h.data.points[1].toFixed(4));
