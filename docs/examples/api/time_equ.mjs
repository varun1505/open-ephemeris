import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.julday(2024, 11, 3, 12, C.SE_GREG_CAL);
const e = eph.time_equ(jd);
console.log('equation of time:', (e.data * 1440).toFixed(2), 'minutes');

// Local mean time to local apparent (sundial) time and back, at 77.59 E.
const lmt = jd;
const lat = eph.lmt_to_lat(lmt, 77.59).data;
const back = eph.lat_to_lmt(lat, 77.59).data;
console.log('LAT - LMT:', ((lat - lmt) * 1440).toFixed(2), 'minutes');
console.log('round trip error:', ((back - lmt) * 86400).toFixed(3), 'seconds');
