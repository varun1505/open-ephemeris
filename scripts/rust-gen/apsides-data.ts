import { writeFileSync } from 'node:fs';
import { APSIDES, type Series } from '../../src/core/apsides-data.ts';
import { f, HEADER } from './lit.ts';

const series = (name: string, s: Series) => `pub static ${name}: Series = Series {
    args: &[
${s.args.map((a) => `        [${a.map(f).join(', ')}],`).join('\n')}
    ],
    coef: &[
${s.coef.map((c) => `        [${[c[0]!, c[1] ?? 0].map(f).join(', ')}],`).join('\n')}
    ],
};
`;

const out = `${HEADER('apsides-data.ts')}
//! Series for the interpolated lunar apogee (21) and perigee (22), valid
//! 1800-2400. Longitude: offset from the mean apogee (perigee: mean apogee +
//! 180), arcsec. Latitude: offset from the point at that longitude on the mean
//! lunar orbit plane, arcsec. Distance: offset from the mean apogee distance,
//! 1e-6 AU. Each series: args = multiples of [D, M, M', F]; coef row 0 is the
//! constant (in its first slot), then [sin, cos] per argument.
//! Fitted by scripts/fit-apsides.ts.

pub struct Series {
    pub args: &'static [[f64; 4]],
    pub coef: &'static [[f64; 2]],
}

pub struct Apsis {
    pub lon: &'static Series,
    pub lat: &'static Series,
    pub dist: &'static Series,
}

${([21, 22] as const).map((k) => (['lon', 'lat', 'dist'] as const).map((p) => series(`S${k}_${p.toUpperCase()}`, APSIDES[k][p])).join('\n')).join('\n')}
pub static APOGEE: Apsis = Apsis { lon: &S21_LON, lat: &S21_LAT, dist: &S21_DIST };
pub static PERIGEE: Apsis = Apsis { lon: &S22_LON, lat: &S22_LAT, dist: &S22_DIST };
`;
writeFileSync(new URL('../../crates/open-ephemeris/src/apsides_data.rs', import.meta.url), out);
