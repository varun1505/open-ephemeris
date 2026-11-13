mod common;
use common::*;
use open_ephemeris::cross;
use open_ephemeris::state::{self, SiderealSettings, Topo};
use open_ephemeris::{ErrorKind, Result};
use serde_json::Value;
use std::cell::Cell;

thread_local! {
    /// Largest time difference seen, in days. Printed at the end of the test.
    static WORST: Cell<f64> = const { Cell::new(0.0) };
}

/// Check the kind and text of an error. Returns false when `want` is a value.
#[track_caller]
fn check_err<T>(got: &Result<T>, want: &Value, what: &str) -> bool {
    let (key, cross_kind) = if want.get("throws").is_some() {
        ("throws", true)
    } else if want.get("throwsOther").is_some() {
        ("throwsOther", false)
    } else {
        return false;
    };
    let Err(e) = got else { panic!("{what}: want error {want}, got a value") };
    assert_eq!(e.message, want[key].as_str().unwrap(), "{what}: error text");
    assert_eq!(e.kind == ErrorKind::Cross, cross_kind, "{what}: error kind {:?}", e.kind);
    true
}

/// Compare a crossing time, in days. `tol` is absolute.
#[track_caller]
fn check_time(got: Result<f64>, want: &Value, tol: f64, what: &str) {
    if check_err(&got, want, what) {
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    let want = num(want);
    let d = (got - want).abs();
    WORST.with(|w| w.set(w.get().max(d / tol)));
    assert!(d <= tol, "{what}: got {got}, want {want}, diff {d:e} days");
}

#[track_caller]
fn check_node(got: Result<cross::MoonNodeCrossing>, want: &Value, what: &str) {
    if check_err(&got, want, what) {
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    let want = nums(want);
    let d = (got.tt - want[0]).abs();
    WORST.with(|w| w.set(w.get().max(d / TIME_TOL)));
    assert!(d <= TIME_TOL, "{what}: tt got {}, want {}, diff {d:e} days", got.tt, want[0]);
    // The Moon moves 13 degrees a day, so a time difference shows 13 times larger here.
    assert!((got.lon - want[1]).abs() <= 20.0 * TIME_TOL, "{what}: lon got {}, want {}", got.lon, want[1]);
    // The latitude is what is left of the root search: 1e-10 degrees or noise.
    assert!((got.lat - want[2]).abs() <= 2e-9, "{what}: lat got {:e}, want {:e}", got.lat, want[2]);
}

/// A search stops when the longitude is within 1e-10 degrees. Two runs that
/// differ in the last bit can stop one Newton step apart, so times agree to
/// about 1e-10 degrees divided by the speed, not to the last bit.
const TIME_TOL: f64 = 1e-7;

fn each(c: &Value, key: &str) {
    let i = nums(&c["in"]);
    let (x, tt, fl) = (i[0], i[1], i[2] as i32);
    let what = format!("{key} {i:?}");
    check_time(cross::solcross_tt(x, tt, fl), &c["sol"], TIME_TOL, &format!("{what} sol"));
    check_time(cross::mooncross_tt(x, tt, fl), &c["moon"], TIME_TOL, &format!("{what} moon"));
    check_node(cross::mooncross_node_tt(tt, fl), &c["node"], &format!("{what} node"));
    check_time(cross::helio_cross_tt(4, x, tt, fl, 1), &c["helio"], TIME_TOL, &format!("{what} helio"));
    check_time(cross::helio_cross_tt(4, x, tt, fl, -1), &c["helioBack"], TIME_TOL, &format!("{what} helioBack"));
}

#[test]
fn cross_matches_typescript() {
    let fx = load("cross");
    state::reset_state();
    state::update(|s| {
        s.topo = Some(Topo { lon: 73.86, lat: 18.52, alt: 560.0 });
        s.sid = SiderealSettings { mode: 1, bits: 0, t0: 0.0, ayan_t0: 0.0 };
    });
    for c in fx["sol"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check_time(cross::solcross_tt(i[0], i[1], i[2] as i32), &c["out"], TIME_TOL, &format!("sol {i:?}"));
    }
    for c in fx["moon"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check_time(cross::mooncross_tt(i[0], i[1], i[2] as i32), &c["out"], TIME_TOL, &format!("moon {i:?}"));
    }
    for c in fx["node"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check_node(cross::mooncross_node_tt(i[0], i[1] as i32), &c["out"], &format!("node {i:?}"));
    }
    for key in ["helio", "wobble", "badBodies"] {
        for c in fx[key].as_array().unwrap() {
            let i = nums(&c["in"]);
            let ipl = i[0] as i32;
            let got = cross::helio_cross_tt(ipl, i[1], i[2], i[3] as i32, i[4] as i32);
            check_time(got, &c["out"], TIME_TOL, &format!("{key} {i:?}"));
        }
    }
    for c in fx["bad"].as_array().unwrap() {
        each(c, "bad");
    }
    state::update(|s| s.topo = None);
    for c in fx["noTopo"].as_array().unwrap() {
        each(c, "noTopo");
    }
    state::update(|s| {
        s.topo = Some(Topo { lon: -122.4, lat: -47.3, alt: 3000.0 });
        s.sid = SiderealSettings { mode: 99, bits: 0, t0: 0.0, ayan_t0: 0.0 };
    });
    for c in fx["badSidereal"].as_array().unwrap() {
        each(c, "badSidereal");
    }
    state::update(|s| s.sid = SiderealSettings { mode: 255, bits: 0, t0: 2415020.5, ayan_t0: 22.5 });
    for c in fx["userSidereal"].as_array().unwrap() {
        each(c, "userSidereal");
    }
    state::reset_state();

    for c in fx["refused"].as_array().unwrap() {
        assert_eq!(cross::helio_cross_refused(num(&c[0]) as i32), c[1].as_bool().unwrap(), "refused {c}");
    }
    println!("worst time difference: {:.3} of the tolerance", WORST.with(|w| w.get()));
}
