import eph from 'open-ephemeris';
const C = eph.constants;

// London on 21 June 2025. British Summer Time is UTC+1.
const place = [-0.1276, 51.5072, 11]; // longitude, latitude, metres
const tz = 1;
const midnight = eph.julday(2025, 6, 21, 0, C.SE_GREG_CAL) - tz / 24; // local midnight in UT

function next(body, event) {
  const r = eph.rise_trans(midnight, body, null, C.SEFLG_SWIEPH, event, place, 1013.25, 15);
  if (r.flag === -2) return 'none (body stays up or stays down)';
  if (r.flag < 0) throw new Error(r.error);
  const u = eph.jdut1_to_utc(r.data + tz / 24, C.SE_GREG_CAL);
  const p = (n) => String(n).padStart(2, '0');
  return `${u.year}-${p(u.month)}-${p(u.day)} ${p(u.hour)}:${p(u.minute)}:${p(Math.floor(u.second))}`;
}

console.log('Sunrise          ', next(C.SE_SUN, C.SE_CALC_RISE));
console.log('Solar noon       ', next(C.SE_SUN, C.SE_CALC_MTRANSIT));
console.log('Sunset           ', next(C.SE_SUN, C.SE_CALC_SET));
console.log('Civil dusk ends  ', next(C.SE_SUN, C.SE_CALC_SET | C.SE_BIT_CIVIL_TWILIGHT));
console.log('Moonrise         ', next(C.SE_MOON, C.SE_CALC_RISE));
console.log('Moonset          ', next(C.SE_MOON, C.SE_CALC_SET));

// Near the poles the Sun may not set at all.
const tromso = [18.96, 69.65, 0];
const r = eph.rise_trans(midnight, C.SE_SUN, null, C.SEFLG_SWIEPH, C.SE_CALC_SET, tromso, 1013.25, 15);
console.log('\nTromsø sunset flag', r.flag, '(-2 means the Sun does not set)');
