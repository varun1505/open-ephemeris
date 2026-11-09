import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

// Where on Earth is the Saturn occultation central at its maximum?
const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);
const tmax = eph.lun_occult_when_glob(start, C.SE_SATURN, null, C.SEFLG_SWIEPH, 0, false).data[0];

const w = eph.lun_occult_where(tmax, C.SE_SATURN, null, C.SEFLG_SWIEPH);
console.log('Time:', utc(tmax), ' flag:', w.flag);
console.log('Central point: lon', w.data[0].toFixed(2), 'lat', w.data[1].toFixed(2));
console.log('Moon diameter / Saturn diameter:', w.attributes[1].toFixed(1));
console.log('Saturn altitude there:', w.attributes[5].toFixed(1));
