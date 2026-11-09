import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL);
const flags = C.SEFLG_SIDEREAL | C.SEFLG_SPEED;

// 1. A built-in mode. t0 and ayan_t0 are ignored: pass 0.
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
console.log('Lahiri       Sun:', eph.calc_ut(jd, C.SE_SUN, flags).data[0].toFixed(4));

eph.set_sid_mode(C.SE_SIDM_RAMAN, 0, 0);
console.log('Raman        Sun:', eph.calc_ut(jd, C.SE_SUN, flags).data[0].toFixed(4));

// 2. Your own ayanamsa: 23.5 degrees at J2000 (JD 2451545.0, TT).
//    It then grows with precession.
eph.set_sid_mode(C.SE_SIDM_USER, 2451545.0, 23.5);
console.log('User         aya:', eph.get_ayanamsa_ex_ut(jd, 0).data.toFixed(4));
console.log('User         Sun:', eph.calc_ut(jd, C.SE_SUN, flags).data[0].toFixed(4));

// 3. Same, but t0 given in UT: add SE_SIDBIT_USER_UT to the mode.
eph.set_sid_mode(C.SE_SIDM_USER | C.SE_SIDBIT_USER_UT, 2451545.0, 23.5);
console.log('User (UT t0) aya:', eph.get_ayanamsa_ex_ut(jd, 0).data.toFixed(4));

// The setting stays until you change it. Tropical again:
console.log('Tropical     Sun:', eph.calc_ut(jd, C.SE_SUN, C.SEFLG_SPEED).data[0].toFixed(4));
