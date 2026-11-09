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

// How faint a star could you see from Cairo, looking at Sirius, at 20:00 UTC on 1 Jan 2025?
const t = eph.julday(2025, 1, 1, 20, C.SE_GREG_CAL);

const v = eph.vis_limit_mag(t, dgeo, datm, dobs, 'Sirius', C.SEFLG_SWIEPH);
if (v.flag < 0) throw new Error(v.error);
const [limit, altO, aziO, altS, aziS, altM, aziM, mag] = v.data;
console.log('Faintest visible magnitude there:', limit.toFixed(2));
console.log('Sirius magnitude:', mag.toFixed(2), '->', mag < limit ? 'visible' : 'not visible');
console.log('Sirius alt/az:', altO.toFixed(2), aziO.toFixed(2));
console.log('Sun alt/az:', altS.toFixed(2), aziS.toFixed(2), ' Moon alt/az:', altM.toFixed(2), aziM.toFixed(2));
console.log('Night vision used (flag 1)?', v.flag === 1);

// A body below the horizon gives flag -2.
const low = eph.vis_limit_mag(eph.julday(2025, 1, 1, 8, C.SE_GREG_CAL), dgeo, datm, dobs, 'Sirius', C.SEFLG_SWIEPH);
console.log('At 08:00 UTC:', low.flag, low.error);
