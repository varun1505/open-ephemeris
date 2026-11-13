/** Fixtures for crates/open-ephemeris/tests/stars_fk4.rs. Run: npx vite-node scripts/rust-fixtures/stars_fk4.ts */
import { save } from './lib.ts';
import { fk4ToFk5 } from '../../src/core/stars-fk4.ts';

// Each row: ra, dec, pmra, pmdec, rv, plx, then the six outputs in the same order.
const cases: number[][] = [];
const pms = [[0, 0, 0, 0], [-3.4, 12.5, -20.1, 7.6], [-798.6, 10328.1, -110.5, 546.9], [536.2, -1223.4, 21.7, 742.1], [4003.7, -5813.6, 245.2, 255.3]];
for (const ra of [0, 0.004, 10.5, 88.79, 180, 279.23, 359.99, 360])
  for (const dec of [-90, -89.9, -60.84, -16.71, 0, 38.78, 89.26, 89.9999, 90])
    for (const [pmra, pmdec, rv, plx] of pms) {
      const r = fk4ToFk5(ra, dec, pmra!, pmdec!, rv!, plx!);
      cases.push([ra, dec, pmra!, pmdec!, rv!, plx!, r.ra, r.dec, r.pmra, r.pmdec, r.rv, r.plx]);
    }
// Negative right ascension and NaN.
for (const [ra, dec] of [[-10.5, 20], [NaN, 20], [20, NaN]]) {
  const r = fk4ToFk5(ra!, dec!, 1, 2, 3, 4);
  cases.push([ra!, dec!, 1, 2, 3, 4, r.ra, r.dec, r.pmra, r.pmdec, r.rv, r.plx]);
}
save('stars_fk4', { cases });
