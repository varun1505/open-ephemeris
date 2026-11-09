import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string.
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

// Next time Mars reaches heliocentric longitude 0 (dir >= 0 searches forward).
const next = eph.helio_cross_ut(C.SE_MARS, 0, start, C.SEFLG_SWIEPH, 1);
if (next.flag < 0) throw new Error(next.error);
console.log('Mars at heliocentric 0, next    ', utc(next.date));

// Previous time (dir < 0 searches backward).
const prev = eph.helio_cross_ut(C.SE_MARS, 0, start, C.SEFLG_SWIEPH, -1);
console.log('Mars at heliocentric 0, previous', utc(prev.date));

// The Sun and Moon have no heliocentric orbit of their own: flag is -1.
const bad = eph.helio_cross_ut(C.SE_MOON, 0, start, C.SEFLG_SWIEPH, 1);
console.log('Moon:', bad.flag, bad.error);
