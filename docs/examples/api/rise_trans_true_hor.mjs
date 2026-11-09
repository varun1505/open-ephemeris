import eph from 'open-ephemeris';
const C = eph.constants;

const geopos = [77.59, 12.97, 920];
const start = eph.utc_to_jd(1990, 8, 15, 0, 0, 0, C.SE_GREG_CAL).data[1];
const fmt = (jd) => { const u = eph.jdut1_to_utc(jd, C.SE_GREG_CAL); return `${u.hour}:${String(u.minute).padStart(2, '0')}:${String(Math.floor(u.second)).padStart(2, '0')} UTC`; };

// A ridge to the east makes the horizon 2 degrees high.
const flat = eph.rise_trans(start, C.SE_SUN, null, C.SEFLG_SWIEPH, C.SE_CALC_RISE, geopos, 0, 0);
const hill = eph.rise_trans_true_hor(start, C.SE_SUN, null, C.SEFLG_SWIEPH, C.SE_CALC_RISE, geopos, 0, 0, 2);
console.log('sunrise over a flat horizon:', fmt(flat.data));
console.log('sunrise over a 2° ridge:    ', fmt(hill.data));
