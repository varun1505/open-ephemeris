import eph from 'open-ephemeris';
const C = eph.constants;

const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

// Plain degrees, minutes, seconds.
console.log(eph.split_deg(77.5946, C.SE_SPLIT_DEG_ROUND_SEC));

// Zodiac sign and degree within the sign.
const z = eph.split_deg(142.1051, C.SE_SPLIT_DEG_ZODIACAL | C.SE_SPLIT_DEG_ROUND_SEC);
console.log(z);
console.log(`${z.degree}°${z.minute}'${z.second}" ${SIGNS[z.sign]}`);

// Nakshatra (27 parts of 13°20') and degree within it.
const n = eph.split_deg(48.6327, C.SE_SPLIT_DEG_NAKSHATRA | C.SE_SPLIT_DEG_ROUND_SEC);
console.log(n, '-> nakshatra index', n.sign, '(0 = Ashwini, 3 = Rohini)');

// KEEP_SIGN stops rounding from pushing 29°59'59.7" into the next sign.
console.log(eph.split_deg(59.99999, C.SE_SPLIT_DEG_ZODIACAL | C.SE_SPLIT_DEG_ROUND_SEC));
console.log(eph.split_deg(59.99999, C.SE_SPLIT_DEG_ZODIACAL | C.SE_SPLIT_DEG_ROUND_SEC | C.SE_SPLIT_DEG_KEEP_SIGN));
