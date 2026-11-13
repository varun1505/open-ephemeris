//! open-ephemeris: an MIT-licensed replacement for the Swiss Ephemeris API.
//!
//! Planet positions, houses, ayanamsas, eclipses and rise times, written from
//! public astronomy literature. It contains no Swiss Ephemeris code.
//!
//! Settings (sidereal mode, observer place, Delta T overrides) are kept per
//! thread, mirroring the process-wide state of the Swiss Ephemeris API.

pub mod error;
pub mod math;
pub mod memo;
pub mod state;
pub mod deltat_data;
pub mod time;

pub use error::{Error, ErrorKind, Result};
