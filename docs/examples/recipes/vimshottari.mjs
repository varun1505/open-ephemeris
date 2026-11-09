import eph from 'open-ephemeris';
const C = eph.constants;

// Birth: 15 August 1990, 10:00 IST (UTC+5:30).
const utc = eph.utc_time_zone(1990, 8, 15, 10, 0, 0, 5.5);
const jd = eph.utc_to_jd(utc.year, utc.month, utc.day, utc.hour, utc.minute, utc.second, C.SE_GREG_CAL).data[1];

eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const moon = eph.calc_ut(jd, C.SE_MOON, C.SEFLG_SIDEREAL).data[0];

// The nine lords in order, with the years of each mahadasha (120 in all).
// Nakshatra 0 (Ashwini) belongs to Ketu, 1 to Venus, and so on, repeating.
const LORDS = [['Ketu', 7], ['Venus', 20], ['Sun', 6], ['Moon', 10], ['Mars', 7],
  ['Rahu', 18], ['Jupiter', 16], ['Saturn', 19], ['Mercury', 17]];

const NAK = 360 / 27;
const nak = Math.floor(moon / NAK);
const passed = (moon % NAK) / NAK; // share of the nakshatra the Moon has already crossed
const first = nak % 9;

// Year length is a convention. 365.25 days is common; some software uses 365.2422 or 360.
const YEAR = 365.25;

// The first dasha started before birth, when the Moon entered its nakshatra.
let start = jd - passed * LORDS[first][1] * YEAR;
const date = (t) => {
  const d = eph.revjul(t, C.SE_GREG_CAL);
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
};

console.log('Moon (sidereal)', moon.toFixed(4), 'nakshatra', nak + 1, 'of 27');
console.log('Balance of', LORDS[first][0], 'dasha at birth:', ((1 - passed) * LORDS[first][1]).toFixed(3), 'years\n');
console.log('Mahadasha  Starts      Ends');
for (let i = 0; i < 9; i++) {
  const [lord, years] = LORDS[(first + i) % 9];
  const end = start + years * YEAR;
  console.log(lord.padEnd(10), date(start), ' ', date(end));
  start = end;
}
