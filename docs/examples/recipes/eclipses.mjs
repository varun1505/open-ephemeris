import eph from 'open-ephemeris';
const C = eph.constants;

// Eclipses visible from Mumbai (UTC+5:30), searching from 10 November 2026.
const place = [72.88, 19.08, 14]; // longitude, latitude, metres
const tz = 5.5;
const start = eph.julday(2026, 11, 10, 0, C.SE_GREG_CAL);

const local = (jd) => {
  if (!jd) return '-'; // 0 means "does not happen" (or not visible)
  const u = eph.jdut1_to_utc(jd + tz / 24, C.SE_GREG_CAL);
  const p = (n) => String(n).padStart(2, '0');
  return `${u.year}-${p(u.month)}-${p(u.day)} ${p(u.hour)}:${p(u.minute)}`;
};

// The flag is a set of bits. Pick out the eclipse type.
function solarType(flag) {
  if (flag & C.SE_ECL_TOTAL) return 'total';
  if (flag & C.SE_ECL_ANNULAR) return 'annular';
  if (flag & C.SE_ECL_ANNULAR_TOTAL) return 'hybrid';
  return 'partial';
}
function lunarType(flag) {
  if (flag & C.SE_ECL_TOTAL) return 'total';
  if (flag & C.SE_ECL_PARTIAL) return 'partial';
  return 'penumbral';
}

// Next solar eclipse that can be seen from this place.
const sol = eph.sol_eclipse_when_loc(start, C.SEFLG_SWIEPH, place, false);
if (sol.flag < 0) throw new Error(sol.error);
console.log('Next solar eclipse seen from Mumbai:', solarType(sol.flag));
console.log('  first contact  ', local(sol.data[1]));
console.log('  maximum        ', local(sol.data[0]));
console.log('  last contact   ', local(sol.data[4]));
console.log('  magnitude      ', sol.attributes[8].toFixed(3), '(share of the Sun\'s diameter covered)');
console.log('  obscuration    ', (sol.attributes[2] * 100).toFixed(1) + '% of the Sun\'s area');
console.log('  saros series   ', sol.attributes[9], 'member', sol.attributes[10]);

// Next lunar eclipse that can be seen from this place.
const lun = eph.lun_eclipse_when_loc(start, C.SEFLG_SWIEPH, place, false);
if (lun.flag < 0) throw new Error(lun.error);
console.log('\nNext lunar eclipse seen from Mumbai:', lunarType(lun.flag));
console.log('  penumbral start', local(lun.data[6]));
console.log('  partial start  ', local(lun.data[2]));
console.log('  total start    ', local(lun.data[4]));
console.log('  maximum        ', local(lun.data[0]));
console.log('  total end      ', local(lun.data[5]));
console.log('  partial end    ', local(lun.data[3]));
console.log('  penumbral end  ', local(lun.data[7]));
console.log('  umbral magnitude', lun.attributes[0].toFixed(3));

// Where on Earth is the next total solar eclipse? Search the whole globe.
const glob = eph.sol_eclipse_when_glob(start, C.SEFLG_SWIEPH, C.SE_ECL_TOTAL, false);
const where = eph.sol_eclipse_where(glob.data[0], C.SEFLG_SWIEPH);
console.log('\nNext total solar eclipse anywhere:', local(glob.data[0]), 'IST');
console.log('  greatest eclipse at lon', where.data[0].toFixed(2), 'lat', where.data[1].toFixed(2));
