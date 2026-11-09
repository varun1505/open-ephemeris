import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

// The next lunar eclipse visible from Bangalore after 1 Jan 2025.
const bangalore = [77.59, 12.97, 920];
const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

const e = eph.lun_eclipse_when_loc(start, C.SEFLG_SWIEPH, bangalore, false);
if (e.flag < 0) throw new Error(e.error);
const kind = e.flag & C.SE_ECL_TOTAL ? 'total' : e.flag & C.SE_ECL_PARTIAL ? 'partial' : 'penumbral';
console.log('Seen from Bangalore:', kind);
console.log('  maximum   ', utc(e.data[0]));
console.log('  total     ', utc(e.data[4]), 'to', utc(e.data[5]));
console.log('  moonrise  ', utc(e.data[8]), ' moonset', utc(e.data[9]));
console.log('  whole totality visible?', (e.flag & C.SE_ECL_2ND_VISIBLE) !== 0 && (e.flag & C.SE_ECL_3RD_VISIBLE) !== 0);
console.log('  umbral magnitude', e.attributes[0].toFixed(3));
console.log('  saros', e.attributes[9], 'member', e.attributes[10]);
