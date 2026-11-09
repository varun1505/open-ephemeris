import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL);
console.log('automatic:', (eph.deltat(jd) * 86400).toFixed(2), 's');

// The value is in days. 70 seconds = 70 / 86400 days.
eph.set_delta_t_userdef(70 / 86400);
console.log('fixed:    ', (eph.deltat(jd) * 86400).toFixed(2), 's');

// Back to automatic.
eph.set_delta_t_userdef(C.SE_DELTAT_AUTOMATIC);
console.log('automatic:', (eph.deltat(jd) * 86400).toFixed(2), 's');
