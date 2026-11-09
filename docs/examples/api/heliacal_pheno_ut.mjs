import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

// Observer in Cairo, and default sky and eye conditions.
const dgeo = [31.23, 30.04, 23];        // longitude, latitude, metres
const datm = [1013.25, 25, 40, 0];      // pressure hPa, temperature C, humidity %, visibility (0 = work it out)
const dobs = [36, 1, 0, 0, 0, 0];       // age, Snellen ratio, then 4 optics values (unused without SE_HELFLAG_OPTICAL_PARAMS)

// Details of Sirius at the start of its heliacal rising window.
const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);
const t = eph.heliacal_ut(start, dgeo, datm, dobs, 'Sirius', C.SE_HELIACAL_RISING, C.SEFLG_SWIEPH).data[0];

const p = eph.heliacal_pheno_ut(t, dgeo, datm, dobs, 'Sirius', C.SE_HELIACAL_RISING, C.SEFLG_SWIEPH);
if (p.flag < 0) throw new Error(p.error);
const d = p.data;
console.log('Time                      ', utc(t));
console.log('Sirius altitude (topo)    ', d[0].toFixed(2));
console.log('Sirius apparent altitude  ', d[1].toFixed(2));
console.log('Sirius azimuth            ', d[3].toFixed(2));
console.log('Sun altitude              ', d[4].toFixed(2));
console.log('Arcus visionis (ARCV)     ', d[7].toFixed(2));
console.log('Extinction coefficient k  ', d[10].toFixed(3));
console.log('Sirius magnitude          ', d[20].toFixed(2));
console.log('Sirius rise / Sun rise    ', utc(d[21]), '/', utc(d[22]));
console.log('Lag (days)                ', d[23].toFixed(4));
