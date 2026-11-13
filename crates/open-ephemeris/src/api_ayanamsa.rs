//! Ayanamsa queries.

use crate::ayanamsa::{ayanamsa_mean, ayanamsa_name};
use crate::calc::normalise_flags;
use crate::frames::nutation;
use crate::math::{degnorm, RAD};
use crate::time::ut_to_tt;
use crate::{Error, Result};

const SEFLG_NONUT: i32 = 64;

/// Result of `get_ayanamsa_ex` and `get_ayanamsa_ex_ut`.
/// `flag`: ephemeris flags used. `error`: message, empty on success. `data`: ayanamsa in degrees.
#[derive(Debug, Clone, PartialEq)]
pub struct Ayanamsa {
    pub flag: i32,
    pub error: String,
    pub data: f64,
}

/// Mean ayanamsa (no nutation) at a TT Julian day, in degrees.
///
/// Uses the mode set by `set_sid_mode` (default Fagan/Bradley).
///
/// `tjd_et`: Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// Returns the ayanamsa in degrees. Sidereal longitude = tropical longitude - ayanamsa.
pub fn get_ayanamsa(tjd_et: f64) -> Result<f64> {
    ayanamsa_mean(tjd_et)
}

/// Mean ayanamsa (no nutation) at a UT Julian day, in degrees.
///
/// Uses the mode set by `set_sid_mode` (default Fagan/Bradley). For the value with nutation, use `get_ayanamsa_ex_ut`.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// Returns the ayanamsa in degrees.
pub fn get_ayanamsa_ut(tjd_ut: f64) -> Result<f64> {
    ayanamsa_mean(ut_to_tt(tjd_ut))
}

/// Ayanamsa at a TT Julian day, with nutation unless `SEFLG_NONUT` is set.
///
/// `tjd_et`: Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
///
/// `ephe_flag`: ephemeris flag (`SEFLG_SWIEPH` or `SEFLG_MOSEPH`), plus `SEFLG_NONUT` to drop nutation. Other bits are ignored.
///
/// Returns `{ flag, error, data }`. `data` is the ayanamsa in degrees.
pub fn get_ayanamsa_ex(tjd_et: f64, ephe_flag: i32) -> Result<Ayanamsa> {
    // Only ephemeris and NONUT bits matter here.
    let flag = normalise_flags(ephe_flag & (7 | SEFLG_NONUT));
    let mut aya = ayanamsa_mean(tjd_et)?;
    if flag & SEFLG_NONUT == 0 {
        aya = degnorm(aya + nutation(tjd_et).dpsi * RAD);
    }
    Ok(Ayanamsa { flag, error: String::new(), data: aya })
}

/// Ayanamsa at a UT Julian day, with nutation unless `SEFLG_NONUT` is set.
///
/// `tjd_ut`: Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
///
/// `ephe_flag`: ephemeris flag (`SEFLG_SWIEPH` or `SEFLG_MOSEPH`), plus `SEFLG_NONUT` to drop nutation. Other bits are ignored.
///
/// Returns `{ flag, error, data }`. `data` is the ayanamsa in degrees.
pub fn get_ayanamsa_ex_ut(tjd_ut: f64, ephe_flag: i32) -> Result<Ayanamsa> {
    get_ayanamsa_ex(ut_to_tt(tjd_ut), ephe_flag)
}

/// Name of an ayanamsa mode, e.g. `constants::SE_SIDM_LAHIRI` gives "Lahiri".
///
/// `aya`: mode number, `SE_SIDM_*`. Only the low 8 bits are read, so `SE_SIDBIT_*` bits are ignored.
///
/// Returns the name. An unknown mode gives a type error.
pub fn get_ayanamsa_name(aya: i32) -> Result<&'static str> {
    match ayanamsa_name(aya & 0xff) {
        Some(name) => Ok(name),
        None => Err(Error::type_error("Invalid ayanamsa")),
    }
}
