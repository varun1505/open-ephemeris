import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

// Where is the centre of the shadow at the maximum of the 8 April 2024 eclipse?
const start = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL);
const e = eph.sol_eclipse_when_glob(start, C.SEFLG_SWIEPH, 0, false);
const tmax = e.data[0];

const w = eph.sol_eclipse_where(tmax, C.SEFLG_SWIEPH);
console.log('Time:', utc(tmax));
console.log('Central line point: lon', w.data[0].toFixed(3), 'lat', w.data[1].toFixed(3));
console.log('Magnitude there:', w.attributes[8].toFixed(4));
console.log('Fraction of solar diameter covered:', w.attributes[0].toFixed(4));
console.log('Total?', (w.flag & C.SE_ECL_TOTAL) !== 0);
