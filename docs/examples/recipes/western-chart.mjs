import eph from 'open-ephemeris';
const C = eph.constants;

// Birth: 15 August 1990, 10:00 IST (UTC+5:30), Bangalore.
const place = { lat: 12.97, lon: 77.59 };
const utc = eph.utc_time_zone(1990, 8, 15, 10, 0, 0, 5.5);
const jd = eph.utc_to_jd(utc.year, utc.month, utc.day, utc.hour, utc.minute, utc.second, C.SE_GREG_CAL).data[1];

const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

// 12°34'56" Leo style.
function zodiac(lon) {
  const s = eph.split_deg(lon, C.SE_SPLIT_DEG_ZODIACAL | C.SE_SPLIT_DEG_ROUND_SEC);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(s.degree)}°${p(s.minute)}'${p(s.second)}" ${SIGNS[s.sign]}`;
}

// Houses first: we need ARMC and the obliquity to place planets in houses.
const h = eph.houses_ex2(jd, 0, place.lat, place.lon, 'P');
if (h.flag < 0) throw new Error(h.error);
const armc = h.data.points[2];
const eps = eph.calc_ut(jd, C.SE_ECL_NUT, 0).data[0];

const bodies = [
  ['Sun', C.SE_SUN], ['Moon', C.SE_MOON], ['Mercury', C.SE_MERCURY], ['Venus', C.SE_VENUS],
  ['Mars', C.SE_MARS], ['Jupiter', C.SE_JUPITER], ['Saturn', C.SE_SATURN], ['Uranus', C.SE_URANUS],
  ['Neptune', C.SE_NEPTUNE], ['Pluto', C.SE_PLUTO], ['North Node', C.SE_TRUE_NODE], ['Lilith', C.SE_MEAN_APOG],
];

console.log('Body        Position              House  Retro');
for (const [name, id] of bodies) {
  const r = eph.calc_ut(jd, id, C.SEFLG_SPEED);
  if (r.flag < 0) throw new Error(`${name}: ${r.error}`);
  const [lon, lat, , speed] = r.data;
  const house = Math.floor(eph.house_pos(armc, place.lat, eps, 'P', [lon, lat]).data);
  console.log(name.padEnd(11), zodiac(lon).padEnd(21), String(house).padStart(5), speed < 0 ? '  R' : '');
}

console.log('\nAscendant  ', zodiac(h.data.points[0]));
console.log('Midheaven  ', zodiac(h.data.points[1]));
console.log('\nCusps (Placidus)');
h.data.houses.forEach((c, i) => console.log(String(i + 1).padStart(2), zodiac(c)));
