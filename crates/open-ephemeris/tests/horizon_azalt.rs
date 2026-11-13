mod common;
use common::*;
use open_ephemeris::horizon_azalt::{self as az, azalt_core, azalt_rev_core};
use open_ephemeris::state;
use open_ephemeris::time::ut_to_tt;

/// A few sin, cos and atan2 calls each.
const TOL: f64 = 1e-12;

#[test]
fn constants() {
    assert_eq!((az::SE_ECL2HOR, az::SE_EQU2HOR, az::SE_HOR2ECL, az::SE_HOR2EQU), (0, 1, 0, 1));
}

/// Longitudes near 0 and 360 are the same angle.
#[track_caller]
fn assert_angle(got: f64, want: f64, tol: f64, what: &str) {
    let d = (got - want).abs();
    if d.min((d - 360.0).abs()) <= tol * 360.0 { return; }
    assert_close(got, want, tol, what);
}

#[test]
fn rotations_match_typescript() {
    let fx = load("horizon_azalt");
    for (key, f) in [("ecl_to_equ", az::ecl_to_equ_deg as fn(f64, f64, f64) -> [f64; 2]), ("equ_to_ecl", az::equ_to_ecl_deg)] {
        for row in fx[key].as_array().unwrap() {
            let r = nums(row);
            let got = f(r[0], r[1], r[2]);
            // At a pole the longitude is the atan2 of two rounding errors: it has no meaning.
            if r[4].abs() < 89.9999999 { assert_angle(got[0], r[3], TOL, &format!("{key} {r:?} lon")); }
            assert_close(got[1], r[4], 1e-9, &format!("{key} {r:?} lat"));
        }
    }
    for row in fx["local_sidereal"].as_array().unwrap() {
        let r = nums(row);
        assert_angle(az::local_sidereal_deg(r[0], ut_to_tt(r[0]), r[1]), r[2], 1e-11, &format!("local_sidereal {r:?}"));
    }
}

#[test]
fn azalt_matches_typescript() {
    let fx = load("horizon_azalt");
    state::reset_state();
    let run = |i: &[f64]| azalt_core(i[0], i[1] as i32, [i[2], i[3], i[4]], i[5], i[6], [i[7], i[8]]);
    #[track_caller]
    fn check(got: [f64; 3], want: &[f64], what: &str) {
        // The azimuth of a point at the zenith or nadir has no meaning.
        if want[1].abs() < 89.999999 { assert_angle(got[0], want[0], 1e-10, &format!("{what} az")); }
        assert_close(got[1], want[1], 1e-9, &format!("{what} alt"));
        assert_close(got[2], want[2], 1e-9, &format!("{what} app"));
    }
    for c in fx["azalt"].as_array().unwrap() {
        let i = nums(&c["in"]);
        check(run(&i), &nums(&c["out"]), &format!("azalt {i:?}"));
    }
    for c in fx["lapse"].as_array().unwrap() {
        let i = nums(&c["in"]);
        state::update(|s| s.lapse_rate = num(&c["rate"]));
        check(run(&i), &nums(&c["out"]), &format!("lapse {} {i:?}", c["rate"]));
    }
    state::reset_state();
    let nan = fx["nan"].as_array().unwrap();
    let n = f64::NAN;
    assert_all_close(&azalt_core(n, 1, [0.0, 0.0, 0.0], 0.0, 0.0, [10.0, 10.0]), &nums(&nan[0]), TOL, "nan ut");
    assert_all_close(&azalt_core(2451545.0, 1, [0.0, 0.0, 0.0], 0.0, 0.0, [n, 10.0]), &nums(&nan[1]), TOL, "nan ra");
    assert_all_close(&azalt_core(2451545.0, 0, [0.0, n, 0.0], 1000.0, 0.0, [10.0, 10.0]), &nums(&nan[2]), TOL, "nan lat");
}

#[test]
fn azalt_rev_matches_typescript() {
    let fx = load("horizon_azalt");
    state::reset_state();
    for c in fx["azalt_rev"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let want = nums(&c["out"]);
        let got = azalt_rev_core(i[0], i[1] as i32, [i[2], i[3], i[4]], [i[5], i[6]]);
        if want[1].abs() < 89.999999 { assert_angle(got[0], want[0], 1e-10, &format!("azalt_rev {i:?} lon")); }
        assert_close(got[1], want[1], 1e-9, &format!("azalt_rev {i:?} lat"));
    }
}
