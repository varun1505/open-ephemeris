import eph from 'open-ephemeris';
const C = eph.constants;

const tt = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL) + 69 / 86400; // roughly TT

// Distances from the Earth (geocentric) and from the Sun (heliocentric), in AU.
const geo = eph.orbit_max_min_true_distance(tt, C.SE_MARS, C.SEFLG_SWIEPH);
const hel = eph.orbit_max_min_true_distance(tt, C.SE_MARS, C.SEFLG_SWIEPH | C.SEFLG_HELCTR);
if (geo.flag < 0) throw new Error(geo.error);
console.log('Mars from the Earth: max', geo.data.max.toFixed(4), ' min', geo.data.min.toFixed(4), ' now', geo.data.true.toFixed(4));
console.log('Mars from the Sun:   max', hel.data.max.toFixed(4), ' min', hel.data.min.toFixed(4), ' now', hel.data.true.toFixed(4));
