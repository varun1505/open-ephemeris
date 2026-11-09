import eph from 'open-ephemeris';
const C = eph.constants;

// Refraction lifts objects near the horizon by about half a degree.
for (const alt of [0, 1, 5, 20, 45]) {
  const app = eph.refrac(alt, 1013.25, 15, C.SE_TRUE_TO_APP);
  console.log(`true ${String(alt).padStart(2)}° -> apparent ${app.toFixed(4)}°`);
}
console.log('apparent 0.5° -> true', eph.refrac(0.5, 1013.25, 15, C.SE_APP_TO_TRUE).toFixed(4) + '°');
