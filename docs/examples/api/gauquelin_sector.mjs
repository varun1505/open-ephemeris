import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];
const geopos = [77.59, 12.97, 920]; // longitude, latitude, metres

// Method 0: from the ecliptic position. Method 3: from rise and set times, with refraction.
const m0 = eph.gauquelin_sector(jd, C.SE_MARS, null, C.SEFLG_SWIEPH, 0, geopos, 0, 0);
const m3 = eph.gauquelin_sector(jd, C.SE_MARS, null, C.SEFLG_SWIEPH, 3, geopos, 1013.25, 15);
console.log('Mars sector, method 0:', m0.data.toFixed(4));
console.log('Mars sector, method 3:', m3.data.toFixed(4));
