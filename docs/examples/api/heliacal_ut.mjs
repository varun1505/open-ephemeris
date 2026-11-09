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

const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

// Heliacal rising of Sirius: the first morning it can be seen before sunrise.
const sirius = eph.heliacal_ut(start, dgeo, datm, dobs, 'Sirius', C.SE_HELIACAL_RISING, C.SEFLG_SWIEPH);
if (sirius.flag < 0) throw new Error(sirius.error);
console.log('Sirius first visible  ', utc(sirius.data[0]));
console.log('  best moment         ', utc(sirius.data[1]));
console.log('  last moment that day', utc(sirius.data[2]));

// Venus: last evening it is seen before it passes the Sun.
const venus = eph.heliacal_ut(start, dgeo, datm, dobs, 'venus', C.SE_EVENING_LAST, C.SEFLG_SWIEPH);
console.log('Venus evening last    ', venus.flag < 0 ? venus.error : utc(venus.data[0]));
