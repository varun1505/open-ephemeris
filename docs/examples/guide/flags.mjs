import eph from 'open-ephemeris';
const C = eph.constants;
const jd = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

const show = (label, flags, body = C.SE_MARS) => {
  const r = eph.calc_ut(jd, body, flags);
  const d = r.data.map((x) => x.toFixed(6).padStart(12));
  console.log(label.padEnd(22), d.join(''), r.error ? `  (${r.error})` : '');
};

console.log('Mars, 2025-01-01 00:00 UT. Slots 0 to 5:');
show('0 (default)', 0);
show('SPEED', C.SEFLG_SPEED);
show('EQUATORIAL', C.SEFLG_SPEED | C.SEFLG_EQUATORIAL);
show('J2000', C.SEFLG_SPEED | C.SEFLG_J2000);
show('NONUT', C.SEFLG_SPEED | C.SEFLG_NONUT);
show('TRUEPOS', C.SEFLG_SPEED | C.SEFLG_TRUEPOS);
show('HELCTR', C.SEFLG_SPEED | C.SEFLG_HELCTR);
show('XYZ', C.SEFLG_SPEED | C.SEFLG_XYZ);
show('RADIANS', C.SEFLG_SPEED | C.SEFLG_RADIANS);

eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
show('SIDEREAL (Lahiri)', C.SEFLG_SPEED | C.SEFLG_SIDEREAL);

console.log('\nThe Moon from the Earth\'s centre and from Bangalore:');
eph.set_topo(77.59, 12.97, 920);
show('geocentric', C.SEFLG_SPEED, C.SE_MOON);
show('TOPOCTR', C.SEFLG_SPEED | C.SEFLG_TOPOCTR, C.SE_MOON);
