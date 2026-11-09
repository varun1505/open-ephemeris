import eph from 'open-ephemeris';
const C = eph.constants;

// julday: a calendar date and a decimal hour. No checks.
const jd = eph.julday(2000, 1, 1, 12, C.SE_GREG_CAL);
console.log('julday 2000-01-01 12:00   ', jd);

// utc_to_jd: checks the date and handles leap seconds. Returns [TT, UT].
const r = eph.utc_to_jd(2000, 1, 1, 12, 0, 0, C.SE_GREG_CAL);
console.log('utc_to_jd flag            ', r.flag);
console.log('  data[0] TT              ', r.data[0]);
console.log('  data[1] UT              ', r.data[1]);

// Delta T = TT - UT, in days. Multiply by 86400 for seconds.
console.log('Delta T in 2000 (seconds) ', (eph.deltat(jd) * 86400).toFixed(2));
console.log('Delta T in 1900 (seconds) ', (eph.deltat(eph.julday(1900, 1, 1, 0, 1)) * 86400).toFixed(2));
console.log('Delta T in 1000 (seconds) ', (eph.deltat(eph.julday(1000, 1, 1, 0, 0)) * 86400).toFixed(0));

// Back from a Julian day to a date.
console.log('revjul                    ', eph.revjul(2460000.25, C.SE_GREG_CAL));
console.log('jdut1_to_utc              ', eph.jdut1_to_utc(2460000.25, C.SE_GREG_CAL));

// A bad date is caught by utc_to_jd, not by julday.
console.log('utc_to_jd 2023-02-29      ', eph.utc_to_jd(2023, 2, 29, 0, 0, 0, C.SE_GREG_CAL));
