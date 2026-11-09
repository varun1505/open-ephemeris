import eph from 'open-ephemeris';
const C = eph.constants;

// 15 August 1990, 04:30 UTC, Bangalore (12.97 N, 77.59 E).
const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];

const h = eph.houses(jd, 12.97, 77.59, 'P'); // Placidus
console.log('flag:', h.flag);
console.log('ascendant:', h.data.points[C.SE_ASC].toFixed(4));
console.log('MC:       ', h.data.points[C.SE_MC].toFixed(4));
h.data.houses.forEach((cusp, i) => console.log(`cusp ${i + 1}:`.padEnd(9), cusp.toFixed(4)));
