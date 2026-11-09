import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(2024, 1, 1, 0, 0, 0, C.SE_GREG_CAL).data[1];

// By traditional name. A prefix is enough for fixstar / fixstar_ut.
const spica = eph.fixstar_ut('Spica', jd, C.SEFLG_SPEED);
console.log(spica.name, 'flag', spica.flag);
console.log('  longitude', spica.data[0].toFixed(4), 'latitude', spica.data[1].toFixed(4));
console.log('  speed', spica.data[3].toExponential(3), 'degrees per day');

// Over 100 years the longitude grows by about 1.4 degrees (precession).
const later = eph.fixstar_ut('Spica', jd + 36525, 0);
console.log('  in 100 years:', later.data[0].toFixed(4));

console.log(eph.fixstar_ut('Aldeb', jd, 0).name);       // prefix
console.log(eph.fixstar_ut(',alTau', jd, 0).name);      // Bayer designation

// Sidereal (Lahiri): Spica sits near 0° Libra = 180°.
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
console.log('Spica, Lahiri sidereal:', eph.fixstar_ut('Spica', jd, C.SEFLG_SIDEREAL).data[0].toFixed(4));

// fixstar takes a TT Julian day instead of UT.
const tt = jd + eph.deltat(jd);
console.log('same result with fixstar(TT):', eph.fixstar('Spica', tt, C.SEFLG_SIDEREAL).data[0].toFixed(4));

// Unknown star.
console.log(eph.fixstar_ut('Nosuchstar', jd, 0));
