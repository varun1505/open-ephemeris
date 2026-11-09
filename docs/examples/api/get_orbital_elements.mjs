import eph from 'open-ephemeris';
const C = eph.constants;

// Osculating elements of Mars at J2000.0 (a TT Julian day).
const r = eph.get_orbital_elements(2451545.0, C.SE_MARS, C.SEFLG_SWIEPH);
if (r.flag < 0) throw new Error(r.error);

const labels = [
  'semi-major axis (AU)', 'eccentricity', 'inclination (deg)', 'ascending node (deg)',
  'argument of perihelion (deg)', 'longitude of perihelion (deg)', 'mean anomaly (deg)',
  'true anomaly (deg)', 'eccentric anomaly (deg)', 'mean longitude (deg)',
  'sidereal period (years)', 'mean daily motion (deg/day)', 'tropical period (years)',
  'synodic period (days)', 'perihelion passage (JD TT)', 'perihelion distance (AU)', 'aphelion distance (AU)',
];
r.data.forEach((v, i) => console.log(String(i).padStart(2), labels[i].padEnd(30), v.toFixed(6)));
