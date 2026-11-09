import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

// The next solar eclipse that can be seen from Bangalore after 1 Jan 2024.
const bangalore = [77.59, 12.97, 920];
const start = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL);

const e = eph.sol_eclipse_when_loc(start, C.SEFLG_SWIEPH, bangalore, false);
if (e.flag < 0) throw new Error(e.error);

const type = e.flag & C.SE_ECL_TOTAL ? 'total' : e.flag & C.SE_ECL_ANNULAR ? 'annular' : 'partial';
console.log('Type seen from Bangalore:', type);
console.log('  first contact ', utc(e.data[1]));
console.log('  maximum       ', utc(e.data[0]));
console.log('  fourth contact', utc(e.data[4]));
console.log('  maximum visible?', (e.flag & C.SE_ECL_MAX_VISIBLE) !== 0);
console.log('  magnitude', e.attributes[8].toFixed(3), ' disc covered', e.attributes[2].toFixed(3));
console.log('  Sun altitude at maximum', e.attributes[5].toFixed(1));
