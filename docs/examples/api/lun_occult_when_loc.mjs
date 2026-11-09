import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

// The next occultation of Venus by the Moon visible from Bangalore.
const bangalore = [77.59, 12.97, 920];
const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

const o = eph.lun_occult_when_loc(start, C.SE_VENUS, null, C.SEFLG_SWIEPH, bangalore, false);
if (o.flag < 0) throw new Error(o.error);
console.log('Venus disappears', utc(o.data[1]));
console.log('Venus reappears ', utc(o.data[4]));
console.log('Maximum         ', utc(o.data[0]));
console.log('In daylight at start?', (o.flag & C.SE_ECL_OCC_BEG_DAYLIGHT) !== 0);
console.log('Venus altitude at maximum:', o.attributes[5].toFixed(1));
