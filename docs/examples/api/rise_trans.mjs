import eph from 'open-ephemeris';
const C = eph.constants;

const geopos = [77.59, 12.97, 920]; // Bangalore: longitude, latitude, metres
// Start the search at 00:00 UTC on 15 August 1990.
const start = eph.utc_to_jd(1990, 8, 15, 0, 0, 0, C.SE_GREG_CAL).data[1];

const show = (label, r) => {
  if (r.flag === -2) return console.log(label.padEnd(22), 'none:', r.error);
  const u = eph.jdut1_to_utc(r.data, C.SE_GREG_CAL);
  const hh = String(u.hour).padStart(2, '0'), mm = String(u.minute).padStart(2, '0');
  console.log(label.padEnd(22), `${u.year}-${u.month}-${u.day} ${hh}:${mm} UTC`);
};

const rs = (ipl, rsmi) => eph.rise_trans(start, ipl, null, C.SEFLG_SWIEPH, rsmi, geopos, 0, 0);

show('sunrise', rs(C.SE_SUN, C.SE_CALC_RISE));
show('sun at meridian', rs(C.SE_SUN, C.SE_CALC_MTRANSIT));
show('sunset', rs(C.SE_SUN, C.SE_CALC_SET));
show('civil dusk (-6°)', rs(C.SE_SUN, C.SE_CALC_SET | C.SE_BIT_CIVIL_TWILIGHT));
show('sunrise, Hindu rule', rs(C.SE_SUN, C.SE_CALC_RISE | C.SE_BIT_HINDU_RISING));
show('moonrise', rs(C.SE_MOON, C.SE_CALC_RISE));

// A star: pass its name and any body number.
show('Sirius rises', eph.rise_trans(start, 0, 'Sirius', C.SEFLG_SWIEPH, C.SE_CALC_RISE, geopos, 0, 0));

// Midsummer at 78° N: the Sun does not set.
const svalbard = [15.6, 78.2, 0];
const june = eph.utc_to_jd(2024, 6, 21, 0, 0, 0, C.SE_GREG_CAL).data[1];
const r = eph.rise_trans(june, C.SE_SUN, null, C.SEFLG_SWIEPH, C.SE_CALC_SET, svalbard, 0, 0);
console.log('Svalbard sunset in June: flag', r.flag, '-', r.error);
