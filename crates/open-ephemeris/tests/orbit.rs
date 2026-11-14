mod common;
use common::*;
use open_ephemeris::orbit;
use open_ephemeris::Result;
use serde_json::Value;

/// Elements go through atan2, acos and a division by the eccentricity.
const TOL: f64 = 1e-9;

/// astronomy-engine throws this for a time that is not a finite number. The
/// Rust engine returns NaN states instead, so the result is NaN.
const BAD_TIME: &str = "Argument must be a Date object, an AstroTime object, or a numeric UTC Julian date.";

/// Compare a result with a list of numbers or `{throws}` from the fixture.
#[track_caller]
fn check(got: Result<Vec<f64>>, want: &Value, tol: f64, what: &str) {
    if let Some(msg) = want.get("throws") {
        if msg == BAD_TIME {
            let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
            // Slots that do not depend on the state (the Earth's synodic period) stay numbers.
            assert!(got[0].is_nan() && got[1].is_nan(), "{what}: want NaN, got {got:?}");
            return;
        }
        let e = got.expect_err(what);
        assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text");
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    assert_all_close(&got, &nums(want), tol, what);
}

fn state_vec(tt: f64, ipl: i32) -> Result<Vec<f64>> {
    let s = orbit::orbit_state(tt, ipl)?;
    Ok(vec![s.r[0], s.r[1], s.r[2], s.v[0], s.v[1], s.v[2], s.mu])
}

fn max_min(tt: f64, ipl: i32, helio: bool) -> Result<Vec<f64>> {
    let m = orbit::orbit_max_min_true(tt, ipl, helio)?;
    Ok(vec![m.max, m.min, m.true_dist])
}

#[test]
fn orbit_matches_typescript() {
    let fx = load("orbit");
    assert_eq!(orbit::GAUSS_K, num(&fx["consts"]["GAUSS_K"]));
    assert_eq!(orbit::EARTH_MOON_RATIO, num(&fx["consts"]["EARTH_MOON_RATIO"]));
    for c in fx["supported"].as_array().unwrap() {
        assert_eq!(orbit::orbit_supported(num(&c[0]) as i32), c[1].as_bool().unwrap(), "supported {c}");
    }
    for c in fx["states"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let got = state_vec(i[0], i[1] as i32).unwrap();
        let want = nums(&c["out"]);
        assert_all_close(&got[..3], &want[..3], 1e-11, &format!("state pos {i:?}"));
        assert_all_close(&got[3..6], &want[3..6], TOL, &format!("state vel {i:?}"));
        assert_close(got[6], want[6], 1e-15, &format!("state mu {i:?}"));
    }
    for c in fx["elements"].as_array().unwrap() {
        let i = nums(&c["in"]);
        // The Moon's velocity is a finite difference in the engine, so the last
        // bits of sin and cos (which differ between platforms) are amplified.
        let tol = if i[1] as i32 == 1 { TOL * 100.0 } else { TOL };
        check(orbit::orbital_elements(i[0], i[1] as i32).map(|e| e.to_vec()), &c["out"], tol, &format!("elements {i:?}"));
    }
    for c in fx["fromState"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let got = orbit::elements_from_state(i[0], i[1] as i32, [i[2], i[3], i[4]], [i[5], i[6], i[7]], i[8]);
        assert_all_close(&got, &nums(&c["out"]), 1e-12, &format!("fromState {i:?}"));
    }
    for c in fx["maxMin"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check(max_min(i[0], i[1] as i32, i[2] != 0.0), &c["out"], TOL, &format!("maxMin {i:?}"));
    }
    for c in fx["errors"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let (tt, ipl) = (i[0], i[1] as i32);
        check(state_vec(tt, ipl), &c["state"], TOL, &format!("error state {i:?}"));
        check(orbit::orbital_elements(tt, ipl).map(|e| e.to_vec()), &c["elements"], TOL, &format!("error elements {i:?}"));
        check(max_min(tt, ipl, false), &c["maxMin"], TOL, &format!("error maxMin {i:?}"));
        check(max_min(tt, ipl, true), &c["maxMinHelio"], TOL, &format!("error maxMinHelio {i:?}"));
    }
    for c in fx["badDates"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check(orbit::orbital_elements(i[0], i[1] as i32).map(|e| e.to_vec()), &c["out"], TOL, &format!("badDates {i:?}"));
    }
}
