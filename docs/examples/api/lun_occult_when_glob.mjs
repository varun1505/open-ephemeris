import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

// The next time the Moon covers Saturn, somewhere on Earth.
const sat = eph.lun_occult_when_glob(start, C.SE_SATURN, null, C.SEFLG_SWIEPH, 0, false);
if (sat.flag < 0) throw new Error(sat.error);
console.log('Saturn occultation');
console.log('  begins ', utc(sat.data[2]));
console.log('  maximum', utc(sat.data[0]));
console.log('  ends   ', utc(sat.data[3]));

// A fixed star: pass ipl 0 and the star name.
const reg = eph.lun_occult_when_glob(start, 0, 'Regulus', C.SEFLG_SWIEPH, 0, false);
console.log('Regulus occultation maximum:', reg.flag < 0 ? reg.error : utc(reg.data[0]));
