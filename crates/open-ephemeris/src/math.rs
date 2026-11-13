//! Small vector and angle helpers shared by every module.

use std::f64::consts::PI;

pub type Vec3 = [f64; 3];
pub type Mat3 = [Vec3; 3];

pub const DEG: f64 = PI / 180.0;
pub const RAD: f64 = 180.0 / PI;
pub const ARCSEC: f64 = DEG / 3600.0;
pub const J2000: f64 = 2451545.0;
/// Speed of light in AU per day.
pub const C_AUDAY: f64 = 173.1446326742403;
/// Kilometres per astronomical unit.
pub const KM_PER_AU: f64 = 149597870.7;

pub fn degnorm(x: f64) -> f64 {
    let mut y = x % 360.0;
    if y < 0.0 { y += 360.0; }
    // -1e-15 % 360 gives a tiny negative, which becomes 360 after the add.
    if y >= 360.0 { y -= 360.0; }
    y
}

pub fn radnorm(x: f64) -> f64 {
    let t = 2.0 * PI;
    let mut y = x % t;
    if y < 0.0 { y += t; }
    if y >= t { y -= t; }
    y
}

/// Signed difference a - b folded into [-180, 180).
pub fn difdeg2n(a: f64, b: f64) -> f64 {
    let mut d = degnorm(a - b);
    if d >= 180.0 { d -= 360.0; }
    d
}

pub fn add(a: Vec3, b: Vec3) -> Vec3 { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
pub fn sub(a: Vec3, b: Vec3) -> Vec3 { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
pub fn scale(a: Vec3, k: f64) -> Vec3 { [a[0] * k, a[1] * k, a[2] * k] }
pub fn dot(a: Vec3, b: Vec3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
pub fn norm(a: Vec3) -> f64 { dot(a, a).sqrt() }
pub fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
pub fn unit(a: Vec3) -> Vec3 { scale(a, 1.0 / norm(a)) }

pub fn mxv(m: Mat3, v: Vec3) -> Vec3 {
    [
        m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
        m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
        m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
    ]
}

/// Transpose times vector: applies the inverse of a rotation matrix.
pub fn mtxv(m: Mat3, v: Vec3) -> Vec3 {
    [
        m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
        m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
        m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
    ]
}

pub fn mxm(a: Mat3, b: Mat3) -> Mat3 {
    let mut r: Mat3 = [[0.0; 3]; 3];
    for i in 0..3 {
        for j in 0..3 {
            r[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
        }
    }
    r
}

/// Rotation of the coordinate frame about the x axis by angle a (radians).
pub fn rot_x(a: f64) -> Mat3 {
    let (s, c) = a.sin_cos();
    [[1.0, 0.0, 0.0], [0.0, c, s], [0.0, -s, c]]
}

pub fn rot_z(a: f64) -> Mat3 {
    let (s, c) = a.sin_cos();
    [[c, s, 0.0], [-s, c, 0.0], [0.0, 0.0, 1.0]]
}

/// Cartesian to [lon (rad, 0..2pi), lat (rad), r].
pub fn to_polar(v: Vec3) -> Vec3 {
    let r = norm(v);
    if r == 0.0 { return [0.0, 0.0, 0.0]; }
    let lon = radnorm(v[1].atan2(v[0]));
    let lat = clamp(v[2] / r, -1.0, 1.0).asin();
    [lon, lat, r]
}

pub fn from_polar(lon: f64, lat: f64, r: f64) -> Vec3 {
    let cl = lat.cos();
    [r * cl * lon.cos(), r * cl * lon.sin(), r * lat.sin()]
}

/// Rotate a vector from equatorial to ecliptic coordinates for obliquity eps (rad).
pub fn equ_to_ecl(v: Vec3, eps: f64) -> Vec3 { mxv(rot_x(eps), v) }

pub fn ecl_to_equ(v: Vec3, eps: f64) -> Vec3 { mxv(rot_x(-eps), v) }

/// `Math.max(lo, Math.min(hi, x))` as JavaScript computes it: a NaN stays a NaN.
/// (`f64::min` and `f64::max` drop the NaN instead.)
pub fn clamp(x: f64, lo: f64, hi: f64) -> f64 {
    if x.is_nan() { x } else { x.min(hi).max(lo) }
}

/// JavaScript's `Math.round`: halves round towards +infinity.
pub fn js_round(x: f64) -> f64 { (x + 0.5).floor() }
