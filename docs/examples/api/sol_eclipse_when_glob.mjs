import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string. 0 means "no such moment".
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  if (!jd) return '-';
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

// Names of the type bits that can appear in the returned flag.
function solarType(flag) {
  const names = [];
  if (flag & C.SE_ECL_TOTAL) names.push('total');
  if (flag & C.SE_ECL_ANNULAR) names.push('annular');
  if (flag & C.SE_ECL_ANNULAR_TOTAL) names.push('hybrid');
  if (flag & C.SE_ECL_PARTIAL) names.push('partial');
  if (flag & C.SE_ECL_CENTRAL) names.push('central');
  if (flag & C.SE_ECL_NONCENTRAL) names.push('non-central');
  return names.join(', ');
}

const start = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL);

// The next solar eclipse of any type (ifltype 0).
const any = eph.sol_eclipse_when_glob(start, C.SEFLG_SWIEPH, 0, false);
if (any.flag < 0) throw new Error(any.error);
console.log('Next solar eclipse:', solarType(any.flag));
console.log('  maximum     ', utc(any.data[0]));
console.log('  begins      ', utc(any.data[2]));
console.log('  ends        ', utc(any.data[3]));
console.log('  total from  ', utc(any.data[4]), 'to', utc(any.data[5]));
console.log('  central from', utc(any.data[6]), 'to', utc(any.data[7]));

// The next annular eclipse only.
const ann = eph.sol_eclipse_when_glob(start, C.SEFLG_SWIEPH, C.SE_ECL_ANNULAR, false);
console.log('Next annular eclipse:', utc(ann.data[0]), '-', solarType(ann.flag));

// The last eclipse before the start date (backwards search).
const prev = eph.sol_eclipse_when_glob(start, C.SEFLG_SWIEPH, 0, true);
console.log('Previous solar eclipse:', utc(prev.data[0]), '-', solarType(prev.flag));
