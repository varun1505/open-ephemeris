import eph from 'open-ephemeris';
const C = eph.constants;

// Local time to UTC. The time zone is in hours east of Greenwich.
// India is UTC+5:30, so pass 5.5.
const utc = eph.utc_time_zone(1990, 8, 15, 10, 0, 0, 5.5);
console.log('10:00 IST is UTC', utc);

// Then UTC to a Julian day. data[1] is UT: pass it to every *_ut function.
const t = eph.utc_to_jd(utc.year, utc.month, utc.day, utc.hour, utc.minute, utc.second, C.SE_GREG_CAL);
if (t.flag < 0) throw new Error(t.error);
console.log('Julian day (UT)', t.data[1]);

// New York in winter is UTC-5. Its offset is negative.
console.log('23:30 EST is UTC', eph.utc_time_zone(2024, 12, 31, 23, 30, 0, -5));

// The other way: UTC to local time. Pass the offset with its sign flipped.
const back = eph.jdut1_to_utc(t.data[1], C.SE_GREG_CAL);
const local = eph.utc_time_zone(back.year, back.month, back.day, back.hour, back.minute, back.second, -5.5);
console.log('Back to IST', local);

// A helper that rounds to the nearest second for display.
function fmt(d) {
  const total = Math.round(d.hour * 3600 + d.minute * 60 + d.second);
  const p = (n) => String(n).padStart(2, '0');
  // Rounding up to 24:00:00 is left alone here; real code should roll the date.
  return `${d.year}-${p(d.month)}-${p(d.day)} ${p(Math.floor(total / 3600))}:${p(Math.floor(total / 60) % 60)}:${p(total % 60)}`;
}
console.log('Formatted', fmt(local));
