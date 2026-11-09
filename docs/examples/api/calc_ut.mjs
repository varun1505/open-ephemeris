import eph from 'open-ephemeris';
const C = eph.constants;

// 15 August 1990, 04:30 UTC
const jd = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL).data[1];

const r = eph.calc_ut(jd, C.SE_MARS, C.SEFLG_SPEED);
if (r.flag < 0) throw new Error(r.error);

const [lon, lat, dist, lonSpeed] = r.data;
console.log('flag     ', r.flag);
console.log('longitude', lon.toFixed(4));
console.log('latitude ', lat.toFixed(4));
console.log('distance ', dist.toFixed(6), 'AU');
console.log('speed    ', lonSpeed.toFixed(4), 'deg/day');
console.log('retrograde?', lonSpeed < 0);
