import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];
const geopos = [77.59, 12.97, 920];

// Which point of the sky is due east (azimuth 270 from south) at 30° altitude?
const [lon, lat] = eph.azalt_rev(jd, C.SE_HOR2ECL, geopos, [270, 30]);
console.log('ecliptic longitude', lon.toFixed(4), 'latitude', lat.toFixed(4));
const [ra, dec] = eph.azalt_rev(jd, C.SE_HOR2EQU, geopos, [270, 30]);
console.log('right ascension   ', ra.toFixed(4), 'declination', dec.toFixed(4));
