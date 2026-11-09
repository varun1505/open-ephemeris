import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL);
const show = (label, x) => console.log(label.padEnd(12), 'lon', x[0].toFixed(4).padStart(9), ' lat', x[1].toFixed(4).padStart(8), ' dist', x[2].toFixed(4));

// Mars: mean orbital nodes and apsides, geocentric positions.
const mars = eph.nod_aps_ut(jd, C.SE_MARS, C.SEFLG_SWIEPH, C.SE_NODBIT_MEAN);
if (mars.flag < 0) throw new Error(mars.error);
console.log('Mars, mean elements, seen from the Earth');
show('ascending', mars.data.ascending);
show('descending', mars.data.descending);
show('perihelion', mars.data.perihelion);
show('aphelion', mars.data.aphelion);

// Heliocentric: add SEFLG_HELCTR to see the points from the Sun.
const helio = eph.nod_aps_ut(jd, C.SE_MARS, C.SEFLG_SWIEPH | C.SEFLG_HELCTR, C.SE_NODBIT_MEAN);
console.log('Mars, heliocentric');
show('ascending', helio.data.ascending);
show('perihelion', helio.data.perihelion);

// The Moon: osculating node and perigee/apogee (method SE_NODBIT_OSCU).
const moon = eph.nod_aps_ut(jd, C.SE_MOON, C.SEFLG_SWIEPH, C.SE_NODBIT_OSCU);
console.log('Moon, osculating');
show('ascending', moon.data.ascending);
show('perigee', moon.data.perihelion);
show('apogee', moon.data.aphelion);
