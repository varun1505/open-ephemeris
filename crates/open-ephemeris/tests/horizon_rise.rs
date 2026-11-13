mod common;
use common::*;
use open_ephemeris::horizon_rise::{self as hr, rise_trans};
use open_ephemeris::state::{self, Topo};
use serde_json::Value;

/// Event times are Julian days near 2.4 million, where one step of an f64 is
/// 4.7e-10 days. The root search stops when a step is below 1e-9 days, so a
/// last-bit change in an altitude can move the result by a few f64 steps.
/// This is an absolute tolerance in days (0.2 milliseconds).
const TOL_DAYS: f64 = 2e-9;

fn setup() {
    state::reset_state();
    state::update(|s| s.ephe_path = String::new());
}

fn topo_of(v: &Value) -> Option<Topo> {
    if v.is_null() { return None; }
    Some(Topo { lon: num(&v["lon"]), lat: num(&v["lat"]), alt: num(&v["alt"]) })
}

fn same(a: f64, b: f64) -> bool { a == b || (a.is_nan() && b.is_nan()) }

/// Returns the difference in days for a found event.
#[track_caller]
fn check(c: &Value) -> f64 {
    let i = c["in"].as_array().unwrap();
    let n = |k: usize| num(&i[k]);
    let what = format!("rise_trans {}", c["in"]);
    let got = rise_trans(n(0), n(1) as i32, i[2].as_str(), n(3) as i32, n(4) as i32, [n(5), n(6), n(7)], n(8), n(9), n(10));
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    let want = &c["out"];
    if want.get("throws").is_some() {
        // The JavaScript engine (astronomy-engine) throws when the time or the
        // observer place is not a finite number. The Rust engine computes with
        // the NaN instead, and then no event is found.
        assert_eq!(got.flag, -2, "{what}");
        return 0.0;
    }
    assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag (got {got:?})");
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    let w = num(&want["data"]);
    let diff = (got.data - w).abs();
    // The osculating node and apogee (bodies 11 and 13) come from the Moon's
    // velocity, which the engine gets by a finite difference. Their positions
    // carry 100 times more rounding noise (see tests/calc.rs), and so do their event times.
    let ipl = n(1) as i32;
    let tol = if i[2].is_null() && (ipl == 11 || ipl == 13) { TOL_DAYS * 100.0 } else { TOL_DAYS };
    if tol > TOL_DAYS { assert!(diff <= tol, "{what}: got {}, want {w}, diff {diff:e}", got.data); return 0.0; }
    assert!(diff <= TOL_DAYS, "{what}: got {}, want {w}, diff {diff:e}", got.data);
    diff
}

#[test]
fn constants() {
    assert_eq!((hr::SE_CALC_RISE, hr::SE_CALC_SET, hr::SE_CALC_MTRANSIT, hr::SE_CALC_ITRANSIT), (1, 2, 4, 8));
}

#[test]
fn rise_trans_matches_typescript() {
    let fx = load("horizon_rise");
    setup();
    let mut worst: f64 = 0.0;
    let cases = fx["cases"].as_array().unwrap();
    for c in cases {
        state::update(|s| s.topo = None);
        worst = worst.max(check(c));
        // The observer place is left set, unless the star was not found.
        let (got, want) = (state::topo(), topo_of(&c["topo"]));
        match (got, want) {
            (None, None) => {}
            (Some(g), Some(w)) => assert!(same(g.lon, w.lon) && same(g.lat, w.lat) && same(g.alt, w.alt), "topo after {}", c["in"]),
            _ => panic!("topo after {}: got {got:?}, want {want:?}", c["in"]),
        }
    }
    println!("{} cases, largest difference {worst:e} days", cases.len());
}

#[test]
fn lapse_rate_setting() {
    let fx = load("horizon_rise");
    setup();
    for c in fx["lapseCases"].as_array().unwrap() {
        state::update(|s| s.lapse_rate = num(&c["rate"]));
        check(c);
    }
}
