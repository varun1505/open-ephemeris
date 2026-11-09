import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string.
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

// The next three times the Moon reaches tropical longitude 0 (enters Aries).
let t = start;
for (let i = 0; i < 3; i++) {
  const r = eph.mooncross_ut(0, t, C.SEFLG_SWIEPH);
  if (r.error) throw new Error(r.error);
  console.log('Moon at 0 Aries', utc(r.date));
  t = r.date + 1; // move past this crossing before searching again
}
