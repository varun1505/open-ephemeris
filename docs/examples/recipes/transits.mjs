import eph from 'open-ephemeris';
const C = eph.constants;
const start = eph.julday(2026, 11, 10, 0, C.SE_GREG_CAL);

const utc = (jd) => {
  const u = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  const p = (n) => String(n).padStart(2, '0');
  return `${u.year}-${p(u.month)}-${p(u.day)} ${p(u.hour)}:${p(u.minute)} UTC`;
};
const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

// 1. The Sun entering a tropical sign: the next March equinox (0° Aries).
const eq = eph.solcross_ut(0, start, C.SEFLG_SWIEPH);
if (eq.error) throw new Error(eq.error);
console.log('Sun enters Aries (equinox)     ', utc(eq.date));

// 2. Sidereal ingress: Makara Sankranti, the Sun entering sidereal Capricorn (270°).
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const sank = eph.solcross_ut(270, start, C.SEFLG_SWIEPH | C.SEFLG_SIDEREAL);
console.log('Makara Sankranti (Lahiri)      ', utc(sank.date));

// 3. The Moon through the next 12 tropical signs.
console.log('\nMoon ingresses:');
let t = start;
const now = eph.calc_ut(start, C.SE_MOON, 0).data[0];
for (let i = 1; i <= 12; i++) {
  const sign = (Math.floor(now / 30) + i) % 12;
  const r = eph.mooncross_ut(sign * 30, t, C.SEFLG_SWIEPH);
  if (r.error) throw new Error(r.error);
  console.log('  ', SIGNS[sign].padEnd(12), utc(r.date));
  t = r.date;
}

// 4. Heliocentric crossing: Mars passing heliocentric 0° Aries.
const mars = eph.helio_cross_ut(C.SE_MARS, 0, start, C.SEFLG_SWIEPH, 1);
if (mars.flag < 0) throw new Error(mars.error);
console.log('\nMars at heliocentric 0° Aries  ', utc(mars.date));

// 5. Any planet: there is no planet-cross function, so search day by day for a
//    sign change, then refine with bisection. This handles retrograde motion.
function ingresses(body, from, days) {
  const sign = (jd) => Math.floor(eph.calc_ut(jd, body, 0).data[0] / 30);
  const out = [];
  for (let d = from; d < from + days; d++) {
    const a = sign(d), b = sign(d + 1);
    if (a === b) continue;
    let lo = d, hi = d + 1;
    while (hi - lo > 1 / 1440) { // to one minute
      const mid = (lo + hi) / 2;
      if (sign(mid) === a) lo = mid; else hi = mid;
    }
    out.push([hi, SIGNS[b], (b - a + 12) % 12 === 1 ? 'direct' : 'retrograde']);
  }
  return out;
}
console.log('\nMercury sign changes, next 120 days:');
for (const [jd, sign, how] of ingresses(C.SE_MERCURY, start, 120)) {
  console.log('  ', sign.padEnd(12), utc(jd), how);
}
