//! Ported from ERFA (Essential Routines for Fundamental Astronomy), which is
//! derived from the IAU SOFA library. ERFA is BSD-3-Clause licensed; see
//! THIRD_PARTY_NOTICES.md. Ported: eraNut00b (IAU 2000B nutation, 77 terms),
//! eraLtpequ / eraLtpecl / eraLtp / eraLtpb (long-term precession of
//! Vondrak, Capitaine & Wallace 2011).

use std::f64::consts::PI;

use crate::erfa_data::{NUT, PQPER, PQPOL, XYPER, XYPOL};
use crate::math::{clamp, Mat3, Vec3};

const DAS2R: f64 = PI / 648000.0;
const TURNAS: f64 = 1296000.0;
const D2PI: f64 = 2.0 * PI;

/// IAU 2000B nutation: [dpsi, deps] in radians for TT Julian day.
pub fn nut00b(tt: f64) -> [f64; 2] {
    let t = (tt - 2451545.0) / 36525.0;
    let el = ((485868.249036 + 1717915923.2178 * t) % TURNAS) * DAS2R;
    let elp = ((1287104.79305 + 129596581.0481 * t) % TURNAS) * DAS2R;
    let f = ((335779.526232 + 1739527262.8478 * t) % TURNAS) * DAS2R;
    let d = ((1072260.70369 + 1602961601.209 * t) % TURNAS) * DAS2R;
    let om = ((450160.398036 - 6962890.5431 * t) % TURNAS) * DAS2R;
    let mut dp = 0.0;
    let mut de = 0.0;
    for x in NUT.iter().rev() {
        let arg = (x[0] * el + x[1] * elp + x[2] * f + x[3] * d + x[4] * om) % D2PI;
        let s = arg.sin();
        let c = arg.cos();
        dp += (x[5] + x[6] * t) * s + x[7] * c;
        de += (x[8] + x[9] * t) * c + x[10] * s;
    }
    let u2r = DAS2R / 1e7;
    // Fixed offsets standing in for the planetary nutation terms.
    [dp * u2r - 0.135 * DAS2R / 1000.0, de * u2r + 0.388 * DAS2R / 1000.0]
}

/// Julian epoch for a TT Julian day.
fn epj(tt: f64) -> f64 {
    2000.0 + (tt - 2451545.0) / 365.25
}

/// Long-term mean equator pole, unit vector in the J2000 frame.
pub fn ltpequ(tt: f64) -> Vec3 {
    let t = (epj(tt) - 2000.0) / 100.0;
    let mut x = 0.0;
    let mut y = 0.0;
    let w = D2PI * t;
    for r in XYPER.iter() {
        let a = w / r[0];
        let s = a.sin();
        let c = a.cos();
        x += c * r[1] + s * r[3];
        y += c * r[2] + s * r[4];
    }
    let mut p = 1.0;
    for i in 0..4 {
        x += XYPOL[0][i] * p;
        y += XYPOL[1][i] * p;
        p *= t;
    }
    x *= DAS2R;
    y *= DAS2R;
    let z = 1.0 - x * x - y * y;
    [x, y, if z < 0.0 { 0.0 } else { z.sqrt() }]
}

/// Long-term mean ecliptic pole, unit vector in the J2000 equatorial frame.
pub fn ltpecl(tt: f64) -> Vec3 {
    let eps0 = 84381.406 * DAS2R;
    let t = (epj(tt) - 2000.0) / 100.0;
    let mut p = 0.0;
    let mut q = 0.0;
    let w = D2PI * t;
    for r in PQPER.iter() {
        let a = w / r[0];
        let s = a.sin();
        let c = a.cos();
        p += c * r[1] + s * r[3];
        q += c * r[2] + s * r[4];
    }
    let mut k = 1.0;
    for i in 0..4 {
        p += PQPOL[0][i] * k;
        q += PQPOL[1][i] * k;
        k *= t;
    }
    p *= DAS2R;
    q *= DAS2R;
    let mut z = 1.0 - p * p - q * q;
    z = if z < 0.0 { 0.0 } else { z.sqrt() };
    let s = eps0.sin();
    let c = eps0.cos();
    [p, -q * c - z * s, -q * s + z * c]
}

/// `Math.hypot` of three numbers, as V8 computes it: scale by the largest
/// magnitude, then a compensated sum of the squares.
fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    let max = a.abs().max(b.abs()).max(c.abs());
    if max == 0.0 { return 0.0; }
    let mut sum = 0.0;
    let mut comp = 0.0;
    for v in [a, b, c] {
        let n = v.abs() / max;
        let summand = n * n - comp;
        let prelim = sum + summand;
        comp = (prelim - sum) - summand;
        sum = prelim;
    }
    sum.sqrt() * max
}

/// Long-term precession matrix with frame bias: GCRS to mean equator and equinox of date.
pub fn ltpb(tt: f64) -> Mat3 {
    let peqr = ltpequ(tt);
    let pecl = ltpecl(tt);
    let v: Vec3 = [
        peqr[1] * pecl[2] - peqr[2] * pecl[1],
        peqr[2] * pecl[0] - peqr[0] * pecl[2],
        peqr[0] * pecl[1] - peqr[1] * pecl[0],
    ];
    let n = hypot3(v[0], v[1], v[2]);
    let eqx: Vec3 = [v[0] / n, v[1] / n, v[2] / n];
    let mid: Vec3 = [
        peqr[1] * eqx[2] - peqr[2] * eqx[1],
        peqr[2] * eqx[0] - peqr[0] * eqx[2],
        peqr[0] * eqx[1] - peqr[1] * eqx[0],
    ];
    let rp: Mat3 = [eqx, mid, peqr];
    let dx = -0.016617 * DAS2R;
    let de = -0.0068192 * DAS2R;
    let dr = -0.0146 * DAS2R;
    let row = |r: Vec3| -> Vec3 {
        [
            r[0] - r[1] * dr + r[2] * dx,
            r[0] * dr + r[1] + r[2] * de,
            -r[0] * dx - r[1] * de + r[2],
        ]
    };
    [row(rp[0]), row(rp[1]), row(rp[2])]
}

/// Mean obliquity from the long-term model: angle between the two poles.
pub fn ltp_obliquity(tt: f64) -> f64 {
    let a = ltpequ(tt);
    let b = ltpecl(tt);
    clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1.0, 1.0).acos()
}
