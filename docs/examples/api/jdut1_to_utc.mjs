import eph from 'open-ephemeris';
const C = eph.constants;

const [jdTt, jdUt] = eph.utc_to_jd(2024, 6, 21, 8, 30, 0, C.SE_GREG_CAL).data;
console.log(eph.jdut1_to_utc(jdUt, C.SE_GREG_CAL));
console.log(eph.jdet_to_utc(jdTt, C.SE_GREG_CAL));

// Seconds come back with floating-point noise. Round them for display.
const u = eph.jdut1_to_utc(jdUt, C.SE_GREG_CAL);
const d = new Date(Date.UTC(u.year, u.month - 1, u.day, u.hour, u.minute, Math.round(u.second)));
console.log(d.toISOString());
