import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL);

// Order: longitude (east +), latitude (north +), height in metres.
eph.set_topo(77.59, 12.97, 920);

const geo = eph.calc_ut(jd, C.SE_MOON, 0).data[0];
const topo = eph.calc_ut(jd, C.SE_MOON, C.SEFLG_TOPOCTR).data[0];
console.log('Moon geocentric  ', geo.toFixed(4));
console.log('Moon topocentric ', topo.toFixed(4));
console.log('difference (arcmin)', ((topo - geo) * 60).toFixed(2));
