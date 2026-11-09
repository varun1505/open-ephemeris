/** Loader for the built-in star catalogue (see scripts/build-stars.mjs). */

import type { StarRecord } from '../core/stars.ts';
import { STAR_DATA } from './stars-data.ts';

/**
 * Each line: names (separated by '|'); nomenclature; RA and Dec (ICRS,
 * epoch J2000, degrees); pm RA * cos(dec) and pm Dec (mas/yr); radial
 * velocity (km/s); parallax (mas); V magnitude. One record per name.
 */
export function loadBuiltinStars(): StarRecord[] {
  const out: StarRecord[] = [];
  for (const line of STAR_DATA.split('\n')) {
    if (!line) continue;
    const [names, nom, ra, dec, pmra, pmdec, rv, plx, mag] = line.split(';');
    const base = {
      nom: nom!, frame: 'ICRS', ra: +ra!, dec: +dec!, pmra: +pmra!, pmdec: +pmdec!, rv: +rv!, plx: +plx!, mag: +mag!,
    };
    for (const name of names!.split('|')) out.push({ name, ...base });
  }
  return out;
}
