import eph from 'open-ephemeris';
const C = eph.constants;

// Observer on a 1000 m mountain. Standard lapse rate 0.0065 K per metre.
const r = eph.refrac_extended(0, 1000, 900, 10, 0.0065, C.SE_TRUE_TO_APP);
console.log('apparent altitude:', r.data.toFixed(4));
console.log('extended:', r.extended.map((x) => x.toFixed(4)));
console.log('  [0] true altitude, [1] apparent altitude, [2] refraction, [3] dip of the horizon');

// A body 0.5° below the mathematical horizon is still visible from up here.
const low = eph.refrac_extended(-0.5, 1000, 900, 10, 0.0065, C.SE_TRUE_TO_APP);
console.log('true -0.5° -> apparent', low.data.toFixed(4), '(dip is', low.extended[3].toFixed(4) + ')');
