import eph from 'open-ephemeris';

// Local time to UTC: pass the zone offset in hours (India is +5.5).
console.log(eph.utc_time_zone(1990, 8, 15, 10, 0, 0, 5.5));
// UTC to local time: pass the negative offset.
console.log(eph.utc_time_zone(1990, 8, 15, 4, 30, 0, -5.5));
