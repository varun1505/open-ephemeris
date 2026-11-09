import eph from 'open-ephemeris';
const C = eph.constants;

console.log(eph.get_ayanamsa_name(C.SE_SIDM_LAHIRI));
console.log(eph.get_ayanamsa_name(C.SE_SIDM_KRISHNAMURTI));
console.log(eph.get_ayanamsa_name(C.SE_SIDM_TRUE_CITRA));
