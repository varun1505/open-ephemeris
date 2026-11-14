//! open-ephemeris: an MIT-licensed replacement for the Swiss Ephemeris API.
//!
//! Planet positions, houses, ayanamsas, eclipses and rise times, written from
//! public astronomy literature. It contains no Swiss Ephemeris code.
//!
//! Settings (sidereal mode, observer place, Delta T overrides) are kept per
//! thread, mirroring the process-wide state of the Swiss Ephemeris API.

pub mod api_ayanamsa;
pub mod api_calc;
pub mod api_eclipses;
pub mod api_horizon;
pub mod api_houses;
pub mod api_phenomena;
pub mod api_settings;
pub mod api_time;
pub mod apparent;
pub mod apsides_data;
pub mod ayanamsa;
pub mod calc;
pub mod constants;
pub mod cross;
pub mod deltat_data;
pub mod dispatch;
pub mod eclipse_geom;
pub mod eclipse_global;
pub mod eclipse_local;
pub mod eclipse_lunar;
pub mod eclipse_saros;
pub mod eclipse_saros_data;
pub mod eclipse_search;
pub mod eclipse_star;
pub mod engine;
pub mod erfa;
pub mod erfa_data;
pub mod error;
pub mod fictitious;
pub mod frames;
pub mod heliacal;
pub mod heliacal_vis;
pub mod horizon;
pub mod horizon_azalt;
pub mod horizon_rise;
pub mod houses;
pub mod kepler;
pub mod math;
pub mod memo;
pub mod orbit;
pub mod orbit_nodes;
pub mod pheno;
pub mod stars;
pub mod stars_data;
pub mod stars_fk4;
pub mod state;
pub mod time;
pub mod util;
pub mod value;

pub use error::{Error, ErrorKind, Result};
