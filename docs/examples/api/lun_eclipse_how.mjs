import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

// Circumstances of the lunar eclipse of 7 Sept 2025, at its maximum, from Bangalore.
const bangalore = [77.59, 12.97, 920];
const start = eph.julday(2025, 9, 1, 0, C.SE_GREG_CAL);
const tmax = eph.lun_eclipse_when(start, C.SEFLG_SWIEPH, 0, false).data[0];

const h = eph.lun_eclipse_how(tmax, C.SEFLG_SWIEPH, bangalore);
console.log('Time:', utc(tmax), ' flag:', h.flag, ' total?', (h.flag & C.SE_ECL_TOTAL) !== 0);
console.log('Umbral magnitude:', h.data[0].toFixed(4));
console.log('Penumbral magnitude:', h.data[1].toFixed(4));
console.log('Moon azimuth:', h.data[4].toFixed(2), ' altitude:', h.data[5].toFixed(2));
console.log('Saros series:', h.data[9], ' member:', h.data[10]);
