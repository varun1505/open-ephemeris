import eph from 'open-ephemeris';

// A made-up chart: ARMC 100 degrees, latitude 40 N, obliquity 23.44 degrees.
const h = eph.houses_armc_ex2(100, 40, 23.44, 'R'); // Regiomontanus
console.log('ascendant:', h.data.points[0].toFixed(4), 'speed', h.data.pointsSpeed[0].toFixed(2));
console.log('cusp 11:  ', h.data.houses[10].toFixed(4), 'speed', h.data.housesSpeed[10].toFixed(2));
