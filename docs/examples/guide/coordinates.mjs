import eph from 'open-ephemeris';
const C = eph.constants;
const jd = eph.utc_to_jd(2025, 3, 1, 14, 0, 0, C.SE_GREG_CAL).data[1];
const place = [77.59, 12.97, 920]; // Bangalore: longitude, latitude, metres

// Ecliptic: longitude and latitude along the Sun's path.
const ecl = eph.calc_ut(jd, C.SE_MOON, 0).data;
console.log('Ecliptic    lon', ecl[0].toFixed(4), ' lat', ecl[1].toFixed(4));

// Equatorial: right ascension and declination, along the Earth's equator.
const equ = eph.calc_ut(jd, C.SE_MOON, C.SEFLG_EQUATORIAL).data;
console.log('Equatorial  RA ', equ[0].toFixed(4), ' dec', equ[1].toFixed(4),
  ` (RA in hours: ${(equ[0] / 15).toFixed(4)})`);

// Horizontal: azimuth and altitude for one place.
const [az, trueAlt, appAlt] = eph.azalt(jd, C.SE_ECL2HOR, place, 1013.25, 25, ecl);
console.log('Horizontal  az ', az.toFixed(4), ' alt', trueAlt.toFixed(4), ' apparent alt', appAlt.toFixed(4));
console.log('Compass bearing (from north):', ((az + 180) % 360).toFixed(4));
