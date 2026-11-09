import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string.
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

// The Sun enters each tropical sign: 0 = Aries (March equinox), 90 = Cancer, ...
for (const [sign, lon] of [['Aries', 0], ['Cancer', 90], ['Libra', 180], ['Capricorn', 270]]) {
  const r = eph.solcross_ut(lon, start, C.SEFLG_SWIEPH);
  if (r.error) throw new Error(r.error);
  console.log('Sun enters', sign.padEnd(10), utc(r.date));
}

// Sidereal: with set_sid_mode and SEFLG_SIDEREAL, longitudes are sidereal.
// This gives the Lahiri Mesha sankranti (Sun enters sidereal Aries).
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const mesha = eph.solcross_ut(0, start, C.SEFLG_SWIEPH | C.SEFLG_SIDEREAL);
console.log('Mesha sankranti (Lahiri)', utc(mesha.date));

// solcross takes and returns TT instead of UT.
const tt = eph.solcross(0, start, C.SEFLG_SWIEPH).date;
console.log('Equinox in TT, JD', tt.toFixed(6));
