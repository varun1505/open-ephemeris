import eph from 'open-ephemeris';
const C = eph.constants;

// Birth: 15 August 1990, 10:00 IST (UTC+5:30), Bangalore.
const place = { lat: 12.97, lon: 77.59 };
const utc = eph.utc_time_zone(1990, 8, 15, 10, 0, 0, 5.5);
const jd = eph.utc_to_jd(utc.year, utc.month, utc.day, utc.hour, utc.minute, utc.second, C.SE_GREG_CAL).data[1];

// 1. Choose the ayanamsa once. Lahiri is the Indian government standard.
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const flags = C.SEFLG_SIDEREAL | C.SEFLG_SPEED;

const RASHIS = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
  'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'];
const NAKSHATRAS = ['Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu',
  'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati',
  'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana',
  'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'];
const NAK = 360 / 27; // 13°20' per nakshatra
const PADA = NAK / 4;  // 3°20' per pada

// 2. Lagna (ascendant) in the sidereal zodiac. Whole-sign houses: the lagna's
//    sign is house 1, the next sign is house 2, and so on.
const h = eph.houses_ex2(jd, C.SEFLG_SIDEREAL, place.lat, place.lon, 'W');
const lagna = h.data.points[0];
const lagnaSign = Math.floor(lagna / 30);

function describe(name, lon, retro = false) {
  const sign = Math.floor(lon / 30);
  const nak = Math.floor(lon / NAK);
  const pada = Math.floor((lon % NAK) / PADA) + 1;
  const house = ((sign - lagnaSign + 12) % 12) + 1;
  const deg = (lon % 30).toFixed(2).padStart(5);
  console.log(name.padEnd(8), `${deg}° ${RASHIS[sign]}`.padEnd(18), `house ${String(house).padStart(2)}`,
    ` ${NAKSHATRAS[nak]} pada ${pada}`.padEnd(30), retro ? 'R' : '');
}

describe('Lagna', lagna);

// 3. The grahas. Rahu is the true (or mean) node; Ketu is opposite it.
const GRAHAS = [['Surya', C.SE_SUN], ['Chandra', C.SE_MOON], ['Mangala', C.SE_MARS], ['Budha', C.SE_MERCURY],
  ['Guru', C.SE_JUPITER], ['Shukra', C.SE_VENUS], ['Shani', C.SE_SATURN], ['Rahu', C.SE_TRUE_NODE]];

for (const [name, id] of GRAHAS) {
  const r = eph.calc_ut(jd, id, flags);
  if (r.flag < 0) throw new Error(r.error);
  describe(name, r.data[0], r.data[3] < 0 && id !== C.SE_TRUE_NODE);
  if (id === C.SE_TRUE_NODE) describe('Ketu', (r.data[0] + 180) % 360);
}

console.log('\nAyanamsa (Lahiri):', eph.get_ayanamsa_ex_ut(jd, 0).data.toFixed(6));
