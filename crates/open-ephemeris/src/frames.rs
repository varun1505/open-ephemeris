//! Reference frames: precession, nutation, obliquity, sidereal time.
//!
//! Precession: the long-term model of Vondrak, Capitaine & Wallace (2011),
//! with ICRS frame bias (valid for +-200,000 years). Nutation: IAU 2000B.
//! Obliquity and sidereal time: IAU 2006 (Capitaine et al. 2003).

use std::cell::RefCell;

use crate::erfa::{ltpb, nut00b};
use crate::math::{degnorm, mtxv, mxm, mxv, rot_x, rot_z, Mat3, Vec3, ARCSEC, DEG, J2000};
use crate::memo::{cached, Memo};

fn cent(tt: f64) -> f64 {
    (tt - J2000) / 36525.0
}

/// Mean obliquity of the ecliptic (IAU 2006), radians.
pub fn mean_obliquity(tt: f64) -> f64 {
    let t = cent(tt);
    (84381.406 + t * (-46.836769 + t * (-0.0001831 + t * (0.0020034 + t * (-0.000000576 + t * -0.0000000434))))) * ARCSEC
}

/// Fukushima-Williams angles (IAU 2006), radians.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct FwAngles {
    pub gamb: f64,
    pub phib: f64,
    pub psib: f64,
    pub epsa: f64,
}

/// Fukushima-Williams angles (IAU 2006), radians. Kept for reference and tests.
pub fn fw_angles(tt: f64) -> FwAngles {
    let t = cent(tt);
    let gamb = (-0.052928 + t * (10.556378 + t * (0.4932044 + t * (-0.00031238 + t * (-0.000002788 + t * 0.000000026))))) * ARCSEC;
    let phib = (84381.412819 + t * (-46.811016 + t * (0.0511268 + t * (0.00053289 + t * (-0.00000044 + t * -0.0000000176))))) * ARCSEC;
    let psib = (-0.041775 + t * (5038.481484 + t * (1.5584175 + t * (-0.00018522 + t * (-0.000026452 + t * -0.0000000148))))) * ARCSEC;
    FwAngles { gamb, phib, psib, epsa: mean_obliquity(tt) }
}

/// IAU 2006 bias-precession matrix (Fukushima-Williams).
pub fn precession_matrix_p03(tt: f64) -> Mat3 {
    let FwAngles { gamb, phib, psib, epsa } = fw_angles(tt);
    mxm(rot_x(-epsa), mxm(rot_z(-psib), mxm(rot_x(phib), rot_z(gamb))))
}

thread_local! {
    static PREC: RefCell<Memo<f64, Mat3>> = const { RefCell::new(Memo::new(16)) };
    static NUT: RefCell<Memo<f64, [f64; 2]>> = const { RefCell::new(Memo::new(16)) };
    static NUT_MATRIX: RefCell<Memo<f64, Mat3>> = const { RefCell::new(Memo::new(16)) };
}

/// Bias-precession matrix: rotates a vector from the ICRS (J2000 mean equator)
/// to the mean equator and equinox of date.
pub fn precession_matrix(tt: f64) -> Mat3 {
    cached(&PREC, tt, ltpb)
}

/// Nutation in longitude and obliquity, radians.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Nutation {
    pub dpsi: f64,
    pub deps: f64,
}

/// Nutation in longitude and obliquity, radians.
pub fn nutation(tt: f64) -> Nutation {
    let [dpsi, deps] = cached(&NUT, tt, nut00b);
    Nutation { dpsi, deps }
}

pub fn true_obliquity(tt: f64) -> f64 {
    mean_obliquity(tt) + nutation(tt).deps
}

/// Nutation matrix: mean equator of date to true equator of date.
pub fn nutation_matrix(tt: f64) -> Mat3 {
    cached(&NUT_MATRIX, tt, nutation_matrix_raw)
}

fn nutation_matrix_raw(tt: f64) -> Mat3 {
    let eps = mean_obliquity(tt);
    let Nutation { dpsi, deps } = nutation(tt);
    mxm(rot_x(-(eps + deps)), mxm(rot_z(-dpsi), rot_x(eps)))
}

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct FrameOptions {
    /// Skip precession and nutation; stay in the J2000 frame.
    pub j2000: bool,
    /// Skip nutation; use the mean equator of date.
    pub no_nutation: bool,
    /// With j2000: stay in the ICRS, without the frame bias.
    pub icrs: bool,
}

/// ICRS vector to equatorial coordinates of the requested frame.
pub fn icrs_to_equator_of_date(v: Vec3, tt: f64, opt: FrameOptions) -> Vec3 {
    // J2000 output is the mean J2000 frame: apply only the ICRS frame bias
    // (the precession matrix at J2000 is pure bias), unless ICRS is asked for.
    if opt.j2000 {
        return if opt.icrs { v } else { mxv(precession_matrix(J2000), v) };
    }
    let mut r = mxv(precession_matrix(tt), v);
    if !opt.no_nutation {
        r = mxv(nutation_matrix(tt), r);
    }
    r
}

pub fn equator_of_date_to_icrs(v: Vec3, tt: f64, opt: FrameOptions) -> Vec3 {
    if opt.j2000 {
        return if opt.icrs { v } else { mtxv(precession_matrix(J2000), v) };
    }
    let mut r = v;
    if !opt.no_nutation {
        r = mtxv(nutation_matrix(tt), r);
    }
    mtxv(precession_matrix(tt), r)
}

/// Obliquity matching the frame (J2000 mean, mean of date, or true of date).
pub fn frame_obliquity(tt: f64, opt: FrameOptions) -> f64 {
    if opt.j2000 {
        return mean_obliquity(J2000);
    }
    if opt.no_nutation { mean_obliquity(tt) } else { true_obliquity(tt) }
}

/// Greenwich mean sidereal time in degrees, IAU 2006 (ERA based).
/// Takes UT1 for the Earth rotation angle and TT for the precession part.
pub fn gmst_deg(ut: f64, tt: f64) -> f64 {
    let du = ut - J2000;
    let era = 360.0 * (0.7790572732640 + 0.00273781191135448 * du + (du % 1.0));
    let t = cent(tt);
    let poly = (0.014506 + t * (4612.156534 + t * (1.3915817 + t * (-0.00000044 + t * (-0.000029956 + t * -0.0000000368))))) / 3600.0;
    degnorm(era + poly)
}

/// Greenwich apparent sidereal time in degrees.
pub fn gast_deg(ut: f64, tt: f64) -> f64 {
    let Nutation { dpsi, .. } = nutation(tt);
    let ee = dpsi * mean_obliquity(tt).cos() / DEG;
    degnorm(gmst_deg(ut, tt) + ee)
}
