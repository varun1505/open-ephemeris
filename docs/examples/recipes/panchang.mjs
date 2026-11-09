import eph from 'open-ephemeris';
const C = eph.constants;

// Panchang for 14 January 2025 in Bangalore (UTC+5:30).
const place = [77.59, 12.97, 920]; // longitude, latitude, metres
const tz = 5.5;
const [Y, M, D] = [2025, 1, 14];

// Local midnight as a UT Julian day. rise_trans searches forward from here.
const midnight = eph.julday(Y, M, D, 0, C.SE_GREG_CAL) - tz / 24;

// The Hindu day starts at sunrise. SE_BIT_HINDU_RISING uses the disc centre,
// no refraction, as many panchangs do. Drop it for the usual upper-limb sunrise.
const rise = eph.rise_trans(midnight, C.SE_SUN, null, C.SEFLG_SWIEPH,
  C.SE_CALC_RISE | C.SE_BIT_HINDU_RISING, place, 0, 0);
if (rise.flag !== 0) throw new Error(rise.error || 'no sunrise on this day');
const t = rise.data;

const TITHIS = ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi', 'Saptami',
  'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi'];
const NAKSHATRAS = ['Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu',
  'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati',
  'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana',
  'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'];
const YOGAS = ['Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda', 'Sukarma',
  'Dhriti', 'Shula', 'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana', 'Vajra', 'Siddhi',
  'Vyatipata', 'Variyana', 'Parigha', 'Shiva', 'Siddha', 'Sadhya', 'Shubha', 'Shukla', 'Brahma',
  'Indra', 'Vaidhriti'];
const KARANAS = ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti'];
const VARAS = ['Somavara (Mon)', 'Mangalavara (Tue)', 'Budhavara (Wed)', 'Guruvara (Thu)',
  'Shukravara (Fri)', 'Shanivara (Sat)', 'Ravivara (Sun)']; // day_of_week: Monday = 0

eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const sid = (body, jd) => eph.calc_ut(jd, body, C.SEFLG_SIDEREAL | C.SEFLG_SPEED).data;

const sun = sid(C.SE_SUN, t);
const moon = sid(C.SE_MOON, t);
const elong = eph.degnorm(moon[0] - sun[0]); // Moon ahead of Sun, 0 to 360

// Tithi: each 12° of elongation. 1-15 waxing (Shukla), 16-30 waning (Krishna).
const tithi = Math.floor(elong / 12); // 0..29
const paksha = tithi < 15 ? 'Shukla' : 'Krishna';
const tithiName = tithi === 14 ? 'Purnima' : tithi === 29 ? 'Amavasya' : TITHIS[tithi % 15];

// Nakshatra: the Moon's sidereal longitude in 13°20' steps.
const nak = Math.floor(moon[0] / (360 / 27));

// Yoga: the sum of the sidereal Sun and Moon in 13°20' steps.
const yoga = Math.floor(eph.degnorm(sun[0] + moon[0]) / (360 / 27));

// Karana: half a tithi (6°). 60 per lunar month. The first is Kimstughna, the
// last three are Shakuni, Chatushpada and Naga. The other 56 cycle through 7 names.
const k = Math.floor(elong / 6); // 0..59
const karana = k === 0 ? 'Kimstughna' : k === 57 ? 'Shakuni' : k === 58 ? 'Chatushpada'
  : k === 59 ? 'Naga' : KARANAS[(k - 1) % 7];

// Vara: the weekday of the local date on which the sunrise falls.
const vara = VARAS[eph.day_of_week(t + tz / 24)];

// When does the current tithi end? Step towards the next multiple of 12°
// using the Moon's and Sun's daily speeds (Newton's method).
let end = t;
for (let i = 0; i < 10; i++) {
  const s = sid(C.SE_SUN, end), m = sid(C.SE_MOON, end);
  const left = eph.difdeg2n((tithi + 1) * 12, eph.degnorm(m[0] - s[0]));
  end += left / (m[3] - s[3]);
}

const local = (jd) => {
  const u = eph.jdut1_to_utc(jd + tz / 24, C.SE_GREG_CAL);
  const p = (n) => String(n).padStart(2, '0');
  return `${u.year}-${p(u.month)}-${p(u.day)} ${p(u.hour)}:${p(u.minute)}`;
};

console.log('Sunrise   ', local(t), 'IST');
console.log('Vara      ', vara);
console.log('Tithi     ', `${paksha} ${tithiName} (${tithi + 1} of 30), ends ${local(end)} IST`);
console.log('Nakshatra ', NAKSHATRAS[nak]);
console.log('Yoga      ', YOGAS[yoga]);
console.log('Karana    ', karana);
