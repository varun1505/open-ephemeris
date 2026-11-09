import eph from 'open-ephemeris';
const C = eph.constants;

const jdUt = eph.julday(2024, 3, 1, 0, C.SE_GREG_CAL);
const jdTt = jdUt + eph.deltat(jdUt);

// Where is the Earth, seen from Mars?
const r = eph.calc_pctr(jdTt, C.SE_EARTH, C.SE_MARS, C.SEFLG_SPEED);
console.log('flag     ', r.flag);
console.log('longitude', r.data[0].toFixed(4));
console.log('distance ', r.data[2].toFixed(4), 'AU');
