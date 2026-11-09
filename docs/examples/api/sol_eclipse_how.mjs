import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

// How did the 8 April 2024 eclipse look from Dallas, Texas, at 18:42 UTC?
const dallas = [-96.80, 32.78, 140]; // [longitude, latitude, metres]
const t = eph.julday(2024, 4, 8, 18 + 42 / 60, C.SE_GREG_CAL);

const h = eph.sol_eclipse_how(t, C.SEFLG_SWIEPH, dallas);
console.log('Visible:', (h.flag & C.SE_ECL_VISIBLE) !== 0, ' total:', (h.flag & C.SE_ECL_TOTAL) !== 0);
console.log('Fraction of Sun diameter covered:', h.data[0].toFixed(4));
console.log('Moon/Sun diameter ratio:', h.data[1].toFixed(4));
console.log('Fraction of Sun disc covered:', h.data[2].toFixed(4));
console.log('Sun azimuth:', h.data[4].toFixed(2), ' altitude:', h.data[5].toFixed(2));
console.log('Magnitude:', h.data[8].toFixed(4));
console.log('Saros series:', h.data[9], ' member:', h.data[10]);
