import eph from 'open-ephemeris';
const C = eph.constants;

// calc takes a TT (Terrestrial Time) Julian day, not UT.
const jdUt = eph.julday(2000, 1, 1, 12, C.SE_GREG_CAL);
const jdTt = jdUt + eph.deltat(jdUt);

const viaTt = eph.calc(jdTt, C.SE_SUN, 0).data[0];
const viaUt = eph.calc_ut(jdUt, C.SE_SUN, 0).data[0];
console.log('calc    (TT):', viaTt.toFixed(6));
console.log('calc_ut (UT):', viaUt.toFixed(6));

// A missing body gives flag -1 and an error message.
const bad = eph.calc(jdTt, C.SE_CHIRON, 0);
console.log('Chiron flag:', bad.flag);
console.log('Chiron error:', bad.error);
