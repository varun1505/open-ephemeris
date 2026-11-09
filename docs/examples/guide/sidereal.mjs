import eph from 'open-ephemeris';
const C = eph.constants;
const jd = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

// Ayanamsa values for a few common modes.
for (const mode of [C.SE_SIDM_LAHIRI, C.SE_SIDM_RAMAN, C.SE_SIDM_KRISHNAMURTI, C.SE_SIDM_FAGAN_BRADLEY, C.SE_SIDM_TRUE_CITRA]) {
  eph.set_sid_mode(mode, 0, 0);
  const aya = eph.get_ayanamsa_ex_ut(jd, 0).data;
  console.log(String(mode).padStart(3), eph.get_ayanamsa_name(mode).padEnd(28), aya.toFixed(6));
}

// Tropical and sidereal Sun.
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const tropical = eph.calc_ut(jd, C.SE_SUN, 0).data[0];
const sidereal = eph.calc_ut(jd, C.SE_SUN, C.SEFLG_SIDEREAL).data[0];
console.log('\nSun tropical', tropical.toFixed(6), ' sidereal', sidereal.toFixed(6), ' difference', (tropical - sidereal).toFixed(6));

// Your own ayanamsa: 23.5 degrees on 1 January 2000 at 12:00 TT.
eph.set_sid_mode(C.SE_SIDM_USER, 2451545.0, 23.5);
console.log('User mode, 2000-01-01:', eph.get_ayanamsa(2451545.0).toFixed(6));
console.log('User mode, 2025-01-01:', eph.get_ayanamsa_ut(jd).toFixed(6));
