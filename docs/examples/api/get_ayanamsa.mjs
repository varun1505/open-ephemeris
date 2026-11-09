import eph from 'open-ephemeris';
const C = eph.constants;

eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const jdUt = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL);
const jdTt = jdUt + eph.deltat(jdUt);

// Mean ayanamsa: no nutation.
console.log('get_ayanamsa_ut   ', eph.get_ayanamsa_ut(jdUt).toFixed(6));
console.log('get_ayanamsa      ', eph.get_ayanamsa(jdTt).toFixed(6));

// True ayanamsa: includes nutation. This is the value SEFLG_SIDEREAL uses.
console.log('get_ayanamsa_ex_ut', eph.get_ayanamsa_ex_ut(jdUt, C.SEFLG_SWIEPH));
console.log('get_ayanamsa_ex   ', eph.get_ayanamsa_ex(jdTt, C.SEFLG_SWIEPH));

// With SEFLG_NONUT the _ex functions return the mean value.
console.log('NONUT             ', eph.get_ayanamsa_ex_ut(jdUt, C.SEFLG_NONUT).data.toFixed(6));
