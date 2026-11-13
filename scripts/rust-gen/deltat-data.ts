import { writeFileSync } from 'node:fs';
import { OBSERVED_1955, OBSERVED_1955_START, SMH2016, USNO_MONTHLY, USNO_START } from '../../src/core/deltat-data.ts';
import { f, fs, HEADER } from './lit.ts';

const out = `${HEADER('deltat-data.ts')}
//! Delta T source data. Both tables are published measurements.
//!
//! SMH2016: Stephenson, Morrison & Hohenkerk (2016), Proc. R. Soc. A 472:20160404,
//! Table S15. Cubic spline segments [K_i, K_i+1, a0, a1, a2, a3] in years and seconds.
//!
//! USNO_MONTHLY: observed Delta T on the 1st of each month from 1973-02,
//! from https://maia.usno.navy.mil/ser7/deltat.data (US Naval Observatory, public domain).

pub static SMH2016: [[f64; 6]; ${SMH2016.length}] = [
${SMH2016.map((r) => `    [${r.map(f).join(', ')}],`).join('\n')}
];

/// Observed Delta T on January 1 of 1955..1973 (Astronomical Almanac), seconds.
pub const OBSERVED_1955_START: f64 = ${f(OBSERVED_1955_START)};
pub static OBSERVED_1955: [f64; ${OBSERVED_1955.length}] = [
${fs(OBSERVED_1955)}
];

/// Year and month of the first entry of USNO_MONTHLY.
pub const USNO_START_YEAR: f64 = ${f(USNO_START.year)};
pub const USNO_START_MONTH: f64 = ${f(USNO_START.month)};
pub static USNO_MONTHLY: [f64; ${USNO_MONTHLY.length}] = [
${fs(USNO_MONTHLY)}
];
`;
writeFileSync(new URL('../../crates/open-ephemeris/src/deltat_data.rs', import.meta.url), out);
