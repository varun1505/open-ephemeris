import eph from 'open-ephemeris';
const C = eph.constants;

const r = eph.utc_to_jd(2024, 6, 21, 8, 30, 0, C.SE_GREG_CAL);
if (r.flag < 0) throw new Error(r.error);
const [jdTt, jdUt] = r.data;
console.log('TT:', jdTt);
console.log('UT:', jdUt);

// Bad input is reported, not thrown.
console.log(eph.utc_to_jd(2024, 6, 21, 8, 30, 60, C.SE_GREG_CAL));
