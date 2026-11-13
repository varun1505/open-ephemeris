import { writeFileSync } from 'node:fs';
import {
  LUNAR_SAROS_FIRST, LUNAR_SAROS_START, SOLAR_SAROS_FIRST, SOLAR_SAROS_START,
} from '../../src/core/eclipse-saros-data.ts';
import { fs, HEADER } from './lit.ts';

const out = `${HEADER('eclipse-saros-data.ts')}
//! Saros series tables: for each series, the Julian day of 0h on the date (in
//! Terrestrial/Dynamical Time, as the canons list it) of its first eclipse.
//!
//! Source: F. Espenak, NASA Goddard Space Flight Center, Catalog of Saros Series
//! of Solar Eclipses and Catalog of Saros Series of Lunar Eclipses, from
//! Espenak & Meeus, Five Millennium Canon of Solar Eclipses (NASA TP-2006-214141)
//! and Five Millennium Canon of Lunar Eclipses (NASA TP-2009-214172):
//!   https://eclipse.gsfc.nasa.gov/SEsaros/SEsaroscat.html
//!   https://eclipse.gsfc.nasa.gov/LEsaros/LEsaroscat.html
//! NASA data is a US government work and in the public domain.
//!
//! Series numbering follows the van den Bergh saros canon used by NASA (solar
//! series 0-180, lunar series 1-180). Dates before 1582 Oct 15 are Julian calendar.

/// Saros number of the first entry of SOLAR_SAROS_START.
pub const SOLAR_SAROS_FIRST: i32 = ${SOLAR_SAROS_FIRST};
pub static SOLAR_SAROS_START: [f64; ${SOLAR_SAROS_START.length}] = [
${fs(SOLAR_SAROS_START)}
];

/// Saros number of the first entry of LUNAR_SAROS_START.
pub const LUNAR_SAROS_FIRST: i32 = ${LUNAR_SAROS_FIRST};
pub static LUNAR_SAROS_START: [f64; ${LUNAR_SAROS_START.length}] = [
${fs(LUNAR_SAROS_START)}
];
`;
writeFileSync(new URL('../../crates/open-ephemeris/src/eclipse_saros_data.rs', import.meta.url), out);
