import eph from 'open-ephemeris';

for (const s of ['Sirius', 'Canopus', 'Spica', 'Regulus', 'Polaris']) {
  const m = eph.fixstar2_mag(s);
  console.log(m.name.padEnd(18), 'magnitude', m.data);
}
console.log(eph.fixstar_mag('Betel')); // fixstar_mag accepts a prefix
