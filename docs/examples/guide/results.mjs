import eph from 'open-ephemeris';
const C = eph.constants;
const jd = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

// A call that works.
const mars = eph.calc_ut(jd, C.SE_MARS, C.SEFLG_SPEED);
console.log('Mars:', mars);

// A call that fails: the default engine has no asteroid data.
const chiron = eph.calc_ut(jd, C.SE_CHIRON, C.SEFLG_SPEED);
console.log('Chiron:', chiron);

// The pattern to use everywhere.
function position(body) {
  const r = eph.calc_ut(jd, body, C.SEFLG_SPEED);
  if (r.flag < 0) throw new Error(r.error);
  return r.data[0];
}
console.log('Venus longitude:', position(C.SE_VENUS).toFixed(4));

// Wrong argument types throw a TypeError straight away.
try {
  eph.houses(jd, '12.97', 77.59, 'P');
} catch (e) {
  console.log('TypeError:', e.message);
}
