//! Global setters and library information.

use crate::ayanamsa::is_valid_mode;
use crate::engine::get_engine;
use crate::state::{self, SiderealSettings, Topo};
use crate::time::{deltat, TIDAL_DEFAULT};

/// API level this library mirrors, plus our own version.
pub const SWEPH_API_VERSION: &str = "2.10.03";
pub const OPEN_SWEPH_VERSION: &str = "0.1.0";

const SE_SIDBIT_USER_UT: i32 = 1024;
/// Passing this to set_delta_t_userdef restores automatic Delta T.
const SE_DELTAT_AUTOMATIC: f64 = -1e-10;

/// Reset the library, as sweph does when it closes its files.
///
/// Clears the ephemeris path, the sidereal mode (back to Fagan/Bradley), the topocentric
/// position and the tidal acceleration. A user-defined Delta T is kept, as in sweph.
pub fn close() {
    state::update(|s| {
        s.ephe_path = String::new();
        s.sid = SiderealSettings { mode: 0, bits: 0, t0: 0.0, ayan_t0: 0.0 };
        s.topo = None;
        s.tid_acc = TIDAL_DEFAULT;
    });
}

/// Set the folder(s) to look in for a `sefstars.txt` star catalogue.
///
/// Planet positions do not use data files. Without a path, the built-in star catalogue is used.
///
/// `path`: one or more folders, separated by ':' (or ';' on Windows). Empty string clears it.
pub fn set_ephe_path(path: &str) {
    state::update(|s| s.ephe_path = path.to_string());
}

/// Store a JPL file name. Kept for sweph compatibility; open-ephemeris does not read JPL files.
///
/// `file`: file name, e.g. "de431.eph".
pub fn set_jpl_file(file: &str) {
    state::update(|s| s.jpl_file = file.to_string());
}

/// Choose the ayanamsa for sidereal calculations.
///
/// Affects `get_ayanamsa*` and every call made with `SEFLG_SIDEREAL`.
///
/// `sid_mode`: mode `SE_SIDM_*`, e.g. `constants::SE_SIDM_LAHIRI`. Add `SE_SIDBIT_*` option bits if needed.
/// An unknown mode falls back to Fagan/Bradley (0), as in sweph.
/// open-ephemeris: `SE_SIDBIT_SSY_PLANE` is not supported. `SE_SIDBIT_ECL_DATE` and `SE_SIDBIT_NO_PREC_OFFSET` act like the default.
///
/// `t0`: only for `SE_SIDM_USER`: reference Julian day (TT; UT if `SE_SIDBIT_USER_UT` is set). Pass 0 otherwise.
///
/// `ayan_t0`: only for `SE_SIDM_USER`: ayanamsa in degrees at `t0`. Pass 0 otherwise.
pub fn set_sid_mode(sid_mode: i32, t0: f64, ayan_t0: f64) {
    let mut mode = sid_mode & 0xff;
    let bits = sid_mode & !0xff;
    // Like sweph, an unknown mode silently falls back to Fagan/Bradley.
    if !is_valid_mode(mode) {
        mode = 0;
    }
    let mut tt0 = t0;
    if mode == 255 && (bits & SE_SIDBIT_USER_UT) != 0 {
        tt0 = t0 + deltat(t0);
    }
    state::update(|s| s.sid = SiderealSettings { mode, bits, t0: tt0, ayan_t0 });
}

/// Set the observer's place for topocentric positions (`SEFLG_TOPOCTR`).
///
/// `geolon`: longitude in degrees, east positive.
/// `geolat`: latitude in degrees, north positive.
/// `elevation`: height above sea level in metres.
pub fn set_topo(geolon: f64, geolat: f64, elevation: f64) {
    state::update(|s| s.topo = Some(Topo { lon: geolon, lat: geolat, alt: elevation }));
}

/// Force a fixed Delta T for all later calculations.
///
/// `t_acc`: Delta T in days (seconds / 86400). Pass `constants::SE_DELTAT_AUTOMATIC` to go back to the built-in model.
pub fn set_delta_t_userdef(t_acc: f64) {
    state::update(|s| s.delta_t_user_def = if t_acc == SE_DELTAT_AUTOMATIC { None } else { Some(t_acc) });
}

/// Store the lunar tidal acceleration. Read it back with `get_tid_acc`.
///
/// It changes Delta T before 1955, as in sweph. `constants::SE_TIDAL_AUTOMATIC` restores the default (-25.936).
///
/// `t_acc`: tidal acceleration in arcsec/century^2, e.g. `constants::SE_TIDAL_DE431`.
pub fn set_tid_acc(t_acc: f64) {
    state::update(|s| s.tid_acc = if t_acc == 999999.0 { TIDAL_DEFAULT } else { t_acc });
}

/// The lunar tidal acceleration last set with `set_tid_acc`.
///
/// Returns arcsec/century^2. Default -25.936, as sweph reports with its ephemeris files.
pub fn get_tid_acc() -> f64 {
    state::tid_acc()
}

/// Set the atmospheric lapse rate used for refraction and horizon dip.
///
/// `lapse_rate`: temperature drop with height, in kelvin per metre. Default 0.0065.
pub fn set_lapse_rate(lapse_rate: f64) {
    state::update(|s| s.lapse_rate = lapse_rate);
}

/// Store the nutation interpolation switch. Kept for sweph compatibility; it has no effect.
///
/// `do_interpolate`: true to interpolate nutation (ignored).
pub fn set_interpolate_nut(do_interpolate: bool) {
    state::update(|s| s.interpolate_nut = do_interpolate);
}

/// Library version string.
///
/// Returns "2.10.03-open-ephemeris.<version>". The first part is the sweph API level this library matches.
pub fn version() -> String {
    format!("{SWEPH_API_VERSION}-open-ephemeris.{OPEN_SWEPH_VERSION}")
}

/// Path of the loaded library. Always "open-ephemeris": there is no native library.
pub fn get_library_path() -> String {
    "open-ephemeris".to_string()
}

/// Result of `get_current_file_data`.
/// `path`: engine name. `start`, `end`: valid TT Julian day range. `denum`: always 0.
#[derive(Debug, Clone, PartialEq)]
pub struct GetCurrentFileData {
    pub path: String,
    pub start: f64,
    pub end: f64,
    pub denum: i32,
}

/// Name and date range of the position source.
///
/// There are no ephemeris files, so this reports the engine instead.
///
/// `_ifno`: file number in sweph (0 planets, 1 Moon, ...). Ignored.
///
/// Returns `{ path, start, end, denum }`: engine name, first and last valid TT Julian day, and 0.
pub fn get_current_file_data(_ifno: i32) -> GetCurrentFileData {
    let e = get_engine();
    let range = e.range();
    GetCurrentFileData { path: e.name(), start: range.0, end: range.1, denum: 0 }
}
