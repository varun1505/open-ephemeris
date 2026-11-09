import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];

const h = eph.houses_ex2(jd, 0, 12.97, 77.59, 'K'); // Koch
console.log('flag:', h.flag, 'error:', JSON.stringify(h.error));
console.log('ascendant:', h.data.points[0].toFixed(4), 'moving', h.data.pointsSpeed[0].toFixed(2), 'degrees per day');
console.log('MC:       ', h.data.points[1].toFixed(4), 'moving', h.data.pointsSpeed[1].toFixed(2), 'degrees per day');
console.log('cusp 2:   ', h.data.houses[1].toFixed(4), 'moving', h.data.housesSpeed[1].toFixed(2), 'degrees per day');

// Placidus has no answer inside the polar circles.
const polar = eph.houses_ex2(jd, 0, 70, 25, 'P');
console.log('Placidus at 70 N: flag', polar.flag, '-', polar.error);
