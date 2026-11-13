//! Settings, mirroring the process-wide state of the Swiss Ephemeris API.
//! Each thread has its own copy.

use std::cell::RefCell;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SiderealSettings {
    pub mode: i32,
    /// Extra SE_SIDBIT_* option bits passed with the mode.
    pub bits: i32,
    pub t0: f64,
    pub ayan_t0: f64,
}

/// Observer place: degrees east, degrees north, metres above sea level.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Topo {
    pub lon: f64,
    pub lat: f64,
    pub alt: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct State {
    pub sid: SiderealSettings,
    pub topo: Option<Topo>,
    pub delta_t_user_def: Option<f64>,
    /// Lunar tidal acceleration, arcsec/century^2. Default matches sweph with its ephemeris files.
    pub tid_acc: f64,
    pub lapse_rate: f64,
    pub interpolate_nut: bool,
    pub ephe_path: String,
    pub jpl_file: String,
}

const SID_DEFAULT: SiderealSettings = SiderealSettings { mode: 0, bits: 0, t0: 0.0, ayan_t0: 0.0 };

impl Default for State {
    fn default() -> Self {
        State {
            sid: SID_DEFAULT,
            topo: None,
            delta_t_user_def: None,
            tid_acc: -25.936,
            lapse_rate: 0.0065,
            interpolate_nut: false,
            ephe_path: String::new(),
            jpl_file: "de431.eph".to_string(),
        }
    }
}

thread_local! {
    static STATE: RefCell<State> = RefCell::new(State::default());
}

/// Read the settings.
pub fn with<R>(f: impl FnOnce(&State) -> R) -> R {
    STATE.with(|s| f(&s.borrow()))
}

/// Change the settings.
pub fn update<R>(f: impl FnOnce(&mut State) -> R) -> R {
    STATE.with(|s| f(&mut s.borrow_mut()))
}

pub fn sid() -> SiderealSettings { with(|s| s.sid) }
pub fn topo() -> Option<Topo> { with(|s| s.topo) }
pub fn delta_t_user_def() -> Option<f64> { with(|s| s.delta_t_user_def) }
pub fn tid_acc() -> f64 { with(|s| s.tid_acc) }
pub fn lapse_rate() -> f64 { with(|s| s.lapse_rate) }
pub fn interpolate_nut() -> bool { with(|s| s.interpolate_nut) }
pub fn ephe_path() -> String { with(|s| s.ephe_path.clone()) }
pub fn jpl_file() -> String { with(|s| s.jpl_file.clone()) }

/// Back to the defaults. The ephemeris path and JPL file name are kept.
pub fn reset_state() {
    update(|s| {
        s.sid = SID_DEFAULT;
        s.topo = None;
        s.delta_t_user_def = None;
        s.tid_acc = -25.936;
        s.lapse_rate = 0.0065;
        s.interpolate_nut = false;
    });
}
