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

// The next total lunar eclipse.
const e = eph.lun_eclipse_when(start, C.SEFLG_SWIEPH, C.SE_ECL_TOTAL, false);
if (e.flag < 0) throw new Error(e.error);
console.log('Total lunar eclipse');
console.log('  penumbral start', utc(e.data[6]));
console.log('  partial start  ', utc(e.data[2]));
console.log('  total start    ', utc(e.data[4]));
console.log('  maximum        ', utc(e.data[0]));
console.log('  total end      ', utc(e.data[5]));
console.log('  partial end    ', utc(e.data[3]));
console.log('  penumbral end  ', utc(e.data[7]));

// Any type: penumbral, partial or total (ifltype 0).
let t = start;
for (let i = 0; i < 4; i++) {
  const r = eph.lun_eclipse_when(t, C.SEFLG_SWIEPH, 0, false);
  const kind = r.flag & C.SE_ECL_TOTAL ? 'total' : r.flag & C.SE_ECL_PARTIAL ? 'partial' : 'penumbral';
  console.log(utc(r.data[0]), kind);
  t = r.data[0];
}
