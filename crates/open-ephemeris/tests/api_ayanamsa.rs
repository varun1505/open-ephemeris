mod common;
use common::*;
use open_ephemeris::api_ayanamsa::{self as api, Ayanamsa};
use open_ephemeris::api_settings as settings;
use open_ephemeris::state::{self, SiderealSettings};
use open_ephemeris::{ErrorKind, Result};
use serde_json::Value;

/// True-star modes run a light-time and precession chain.
const TOL: f64 = 1e-10;

#[track_caller]
fn check_num(got: Result<f64>, want: &Value, what: &str) {
    if let Some(msg) = want.get("throws") {
        let e = got.expect_err(what);
        assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text");
        assert_eq!(e.kind, ErrorKind::Type, "{what}: error kind");
        return;
    }
    assert_close(got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}")), num(want), TOL, what);
}

#[track_caller]
fn check_ex(got: Result<Ayanamsa>, want: &Value, what: &str) {
    if let Some(msg) = want.get("throws") {
        let e = got.expect_err(what);
        assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text");
        assert_eq!(e.kind, ErrorKind::Type, "{what}: error kind");
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    assert_close(got.data, num(&want["data"]), TOL, what);
}

const NONUT: i32 = 64;
const EX_FLAGS: [i32; 8] = [0, NONUT, 2, 4, 1, 7 | NONUT, 256 | 65536 | NONUT, -1];
const EX_UT_FLAGS: [i32; 3] = [0, NONUT, 4];

#[test]
fn every_mode_matches_typescript() {
    let fx = load("api_ayanamsa");
    state::reset_state();
    let cases = fx["cases"].as_array().unwrap();
    // 47 predefined modes, user mode, two unknown modes; 8 sets of option bits each.
    assert_eq!(cases.len(), 50 * 8);
    for c in cases {
        let set = nums(&c["set"]);
        settings::set_sid_mode(set[0] as i32, set[1], set[2]);
        let what = format!("set_sid_mode{set:?}");
        let sid = state::sid();
        assert_all_close(&[sid.mode as f64, sid.bits as f64, sid.t0, sid.ayan_t0], &nums(&c["sid"]), 1e-13, &format!("{what} state"));
        let t = num(&c["t"]);
        check_num(api::get_ayanamsa(t), &c["get"], &format!("{what} get_ayanamsa({t})"));
        check_num(api::get_ayanamsa_ut(t), &c["getUt"], &format!("{what} get_ayanamsa_ut({t})"));
        let ex = c["ex"].as_array().unwrap();
        assert_eq!(ex.len(), EX_FLAGS.len());
        for (fl, w) in EX_FLAGS.iter().zip(ex) {
            check_ex(api::get_ayanamsa_ex(t, *fl), w, &format!("{what} get_ayanamsa_ex({t}, {fl})"));
        }
        let ex_ut = c["exUt"].as_array().unwrap();
        assert_eq!(ex_ut.len(), EX_UT_FLAGS.len());
        for (fl, w) in EX_UT_FLAGS.iter().zip(ex_ut) {
            check_ex(api::get_ayanamsa_ex_ut(t, *fl), w, &format!("{what} get_ayanamsa_ex_ut({t}, {fl})"));
        }
    }
}

#[test]
fn long_span_fixed_delta_t_and_invalid_mode() {
    let fx = load("api_ayanamsa");
    state::reset_state();
    settings::set_sid_mode(1, 0.0, 0.0);
    for c in fx["span"].as_array().unwrap() {
        let t = num(&c["t"]);
        check_num(api::get_ayanamsa(t), &c["get"], &format!("span get {t}"));
        check_num(api::get_ayanamsa_ut(t), &c["getUt"], &format!("span getUt {t}"));
        check_ex(api::get_ayanamsa_ex(t, 0), &c["ex"], &format!("span ex {t}"));
        check_ex(api::get_ayanamsa_ex_ut(t, NONUT), &c["exUt"], &format!("span exUt {t}"));
    }
    settings::set_delta_t_userdef(0.01);
    for c in fx["fixedDt"].as_array().unwrap() {
        let t = num(&c["t"]);
        check_num(api::get_ayanamsa_ut(t), &c["getUt"], &format!("fixedDt getUt {t}"));
        check_ex(api::get_ayanamsa_ex_ut(t, 0), &c["exUt"], &format!("fixedDt exUt {t}"));
    }
    settings::set_delta_t_userdef(-1e-10);

    // A mode that set_sid_mode would refuse, written into the state directly.
    state::update(|s| s.sid = SiderealSettings { mode: 99, bits: 0, t0: 0.0, ayan_t0: 0.0 });
    let c = &fx["invalid"];
    assert!(c["get"].get("throws").is_some());
    check_num(api::get_ayanamsa(2451545.0), &c["get"], "invalid get");
    check_num(api::get_ayanamsa_ut(2451545.0), &c["getUt"], "invalid getUt");
    check_ex(api::get_ayanamsa_ex(2451545.0, 0), &c["ex"], "invalid ex");
    check_ex(api::get_ayanamsa_ex_ut(2451545.0, NONUT), &c["exUt"], "invalid exUt");
}

#[test]
fn names() {
    let fx = load("api_ayanamsa");
    let names = fx["names"].as_array().unwrap();
    assert!(names.len() > 300);
    for c in names {
        let aya = c[0].as_i64().unwrap() as i32;
        let got = api::get_ayanamsa_name(aya);
        match &c[1] {
            Value::String(s) => assert_eq!(got.unwrap_or_else(|e| panic!("name {aya}: {e}")), s, "name {aya}"),
            w => {
                let e = got.expect_err(&format!("name {aya}"));
                assert_eq!(e.message, w["throws"].as_str().unwrap(), "name {aya}");
                assert_eq!(e.kind, ErrorKind::Type, "name {aya}");
            }
        }
    }
}
