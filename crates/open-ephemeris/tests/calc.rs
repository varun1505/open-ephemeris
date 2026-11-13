mod common;
use common::*;
use open_ephemeris::calc::{self, f, CalcResult};
use open_ephemeris::state::{self, SiderealSettings, Topo};
use open_ephemeris::{ayanamsa, Result};
use serde_json::Value;

/// Positions go through sin/cos chains and a finite-difference speed.
const TOL: f64 = 1e-9;

/// Compare a result with `{flag, error, data}` or `{throws}` from the fixture.
#[track_caller]
fn check(got: Result<CalcResult>, want: &Value, what: &str) {
    check_with(got, want, what, 1.0)
}

/// The osculating node and apogee come from the Moon's velocity, which the
/// engine gets by a finite difference. Last-bit differences in sin and cos
/// are amplified there, and again in the speed. `noise` scales the tolerance.
#[track_caller]
fn check_with(got: Result<CalcResult>, want: &Value, what: &str, noise: f64) {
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

fn setup() {
    state::reset_state();
    state::update(|s| {
        s.topo = Some(Topo { lon: 73.86, lat: 18.52, alt: 560.0 });
        s.sid = SiderealSettings { mode: 1, bits: 0, t0: 0.0, ayan_t0: 0.0 };
    });
}

#[test]
fn calc_matches_typescript() {
    let fx = load("calc");
    setup();
    for key in ["main", "far", "bad"] {
        for c in fx[key].as_array().unwrap() {
            let i = nums(&c["in"]);
            let noise = if i[1] == 11.0 || i[1] == 13.0 { 100.0 } else { 1.0 };
            check_with(calc::calc_safe(i[0], i[1] as i32, i[2] as i32), &c["out"], &format!("{key} {i:?}"), noise);
        }
    }
    for c in fx["normalise"].as_array().unwrap() {
        assert_eq!(calc::normalise_flags(c[0].as_i64().unwrap() as i32) as i64, c[1].as_i64().unwrap(), "normalise {c}");
    }
    for c in fx["meanNode"].as_array().unwrap() {
        assert_close(calc::mean_node_lon(num(&c[0])), num(&c[1]), 1e-12, "meanNode");
    }
    for c in fx["observer"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let o = calc::observer_state(i[0], i[1] as i32);
        let got = [o.pos[0], o.pos[1], o.pos[2], o.vel[0], o.vel[1], o.vel[2]];
        assert_all_close(&got, &nums(&c["out"]), 1e-10, &format!("observer {i:?}"));
    }
    let dates = [2451545.0, 2433282.4235, 2469807.5 + 0.123, 2378496.5, 2305447.9, 2816787.5];
    for (k, c) in fx["custom"].as_array().unwrap().iter().enumerate() {
        let i = nums(&c["in"]);
        let tt = dates[k % dates.len()];
        let src = move |t: f64, fl: i32| -> Result<[f64; 3]> {
            Ok([1.5 + 0.01 * (t - tt), -0.7 + 0.002 * (t - tt), 0.3 + if fl & f::NOABERR != 0 { 0.1 } else { 0.0 }])
        };
        check(calc::calc_custom_tt(i[0], i[1] as i32, &src), &c["out"], &format!("custom {i:?}"));
    }
    for c in fx["pctr"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check(calc::calc_pctr_safe(i[0], i[1] as i32, i[2] as i32, i[3] as i32), &c["out"], &format!("pctr {i:?}"));
    }

    state::update(|s| s.topo = None);
    for c in fx["noTopo"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let noise = if i[1] == 11.0 || i[1] == 13.0 { 100.0 } else { 1.0 };
        check_with(calc::calc_safe(i[0], i[1] as i32, i[2] as i32), &c["out"], &format!("noTopo {i:?}"), noise);
    }
    let o = calc::observer_state(2451545.0, f::TOPOCTR);
    let got = [o.pos[0], o.pos[1], o.pos[2], o.vel[0], o.vel[1], o.vel[2]];
    assert_all_close(&got, &nums(&fx["observerNoTopo"]), 1e-10, "observerNoTopo");
    state::reset_state();
}

#[test]
fn sidereal_modes_match_typescript() {
    let fx = load("calc");
    state::reset_state();
    state::update(|s| s.topo = Some(Topo { lon: -122.4, lat: -47.3, alt: 3000.0 }));
    let s = f::SPEED;
    for c in fx["sidereal"].as_array().unwrap() {
        let mode = c["mode"].as_i64().unwrap() as i32;
        let bits = c["bits"].as_i64().unwrap() as i32;
        let tt = num(&c["tt"]);
        state::update(|st| st.sid = SiderealSettings { mode, bits, t0: 2415020.5, ayan_t0: 22.5 });
        let w = |x: &str| format!("mode {mode} bits {bits} {x}");
        assert_eq!(ayanamsa::is_valid_mode(mode), c["valid"].as_bool().unwrap(), "{}", w("valid"));
        assert_eq!(ayanamsa::ayanamsa_name(mode), c["name"].as_str(), "{}", w("name"));
        match (ayanamsa::ayanamsa_mean(tt), c["mean"].get("throws")) {
            (Err(e), Some(m)) => assert_eq!(e.message, m.as_str().unwrap()),
            (Ok(v), None) => assert_close(v, num(&c["mean"]), TOL, &w("mean")),
            (g, _) => panic!("{}: got {g:?}, want {}", w("mean"), c["mean"]),
        }
        match (ayanamsa::sidereal_epoch(tt), &c["epoch"]) {
            (Ok(None), Value::Null) => {}
            (Ok(Some(e)), v) if v.is_array() => assert_all_close(&[e.t0, e.aya_t0], &nums(v), TOL, &w("epoch")),
            (Err(e), v) if v.get("throws").is_some() => assert_eq!(e.message, v["throws"].as_str().unwrap()),
            (g, v) => panic!("{}: got {g:?}, want {v}", w("epoch")),
        }
        check(calc::calc_safe(tt, 0, s | f::SIDEREAL), &c["sun"], &w("sun"));
        check(calc::calc_safe(tt, 1, s | f::SIDEREAL | f::EQUATORIAL), &c["moonEq"], &w("moonEq"));
        check_with(calc::calc_safe(tt, 11, s | f::SIDEREAL | f::J2000), &c["node"], &w("node"), 100.0);
        check(calc::calc_safe(tt, 4, f::SIDEREAL | f::XYZ | f::TOPOCTR), &c["marsXyz"], &w("marsXyz"));
    }
    for c in fx["equinox"].as_array().unwrap() {
        let v = nums(c);
        assert_close(ayanamsa::equinox_longitude_in_ecliptic_of(v[0], v[1]), v[2], 1e-11, "equinox");
    }
    state::reset_state();
}
