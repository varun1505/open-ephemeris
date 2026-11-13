mod common;
use common::*;
use open_ephemeris::api_calc::{self as api, Calc};
use open_ephemeris::api_settings as settings;
use open_ephemeris::{state, Result};
use serde_json::Value;

/// Positions go through sin/cos chains and a finite-difference speed.
const TOL: f64 = 1e-9;

/// Compare a result with `{flag, error, data}` or `{throws}` from the fixture.
/// The osculating node and apogee come from the Moon's velocity, which the
/// engine gets by a finite difference: `noise` scales the tolerance for them.
#[track_caller]
fn check(got: Result<Calc>, want: &Value, what: &str, noise: f64) {
    if let Some(msg) = want.get("throws") {
        let e = got.expect_err(what);
        assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text");
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    let data = nums(&want["data"]);
    for i in 0..6 {
        // Speeds are differences over 0.002 days, so their noise is 500 times larger.
        let tol = noise * if i >= 3 { TOL * 1000.0 } else { TOL };
        assert_close(got.data[i], data[i], tol, &format!("{what}: data[{i}]"));
    }
}

fn noise(ipl: f64) -> f64 {
    if ipl == 11.0 || ipl == 13.0 { 100.0 } else { 1.0 }
}

#[test]
fn calc_matches_typescript() {
    let fx = load("api_calc");
    state::reset_state();
    settings::set_topo(73.86, 18.52, 560.0);
    settings::set_sid_mode(1, 0.0, 0.0);
    for c in fx["calc"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check(api::calc(i[0], i[1] as i32, i[2] as i32), &c["out"], &format!("calc {i:?}"), noise(i[1]));
    }
    for c in fx["calcUt"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check(api::calc_ut(i[0], i[1] as i32, i[2] as i32), &c["out"], &format!("calc_ut {i:?}"), noise(i[1]));
    }
    for c in fx["pctr"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check(api::calc_pctr(i[0], i[1] as i32, i[2] as i32, i[3] as i32), &c["out"], &format!("calc_pctr {i:?}"), noise(i[1]));
    }
    settings::close();
    for c in fx["noTopo"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let got = match c["fn"].as_str().unwrap() {
            "calc" => api::calc(i[0], i[1] as i32, i[2] as i32),
            _ => api::calc_ut(i[0], i[1] as i32, i[2] as i32),
        };
        check(got, &c["out"], &format!("noTopo {} {i:?}", c["fn"]), noise(i[1]));
    }
}

#[test]
fn planet_names() {
    let fx = load("api_calc");
    let names = fx["names"].as_array().unwrap();
    assert!(names.len() > 70);
    for c in names {
        let ipl = c[0].as_i64().unwrap() as i32;
        assert_eq!(api::get_planet_name(ipl), c[1].as_str().unwrap(), "get_planet_name({ipl})");
    }
}
