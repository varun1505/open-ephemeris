//! eclipse_lunar.rs against the TypeScript implementation (scripts/rust-fixtures/eclipse_lunar.ts).

mod common;

use common::{assert_close, load, num, nums};
use open_ephemeris::eclipse_lunar::*;
use open_ephemeris::state;
use serde_json::Value;

const TOL: f64 = 1e-9;
/// Contact, rising and setting times: absolute, in days. They are roots found
/// to 1e-9 days from brackets that start at the maximum (see MAX_TOL), so two
/// runs can end one step of the root finder apart.
const JD_TOL: f64 = 2e-9;
/// The time of the maximum, in days. It is a minimum of (distance from the
/// shadow axis - shadow radius), found by golden section. That distance is a
/// few thousand km taken from vectors of 4e5 km, so it has rounding noise of
/// about 1e-10 km, and near the minimum it changes less than that over
/// 1e-8 days. A last-bit difference in sin or cos moves the result that far
/// (largest difference seen: 1.4e-8 days, about 1 ms).
const MAX_TOL: f64 = 5e-8;

fn setup() {
    state::reset_state();
    state::update(|s| s.ephe_path = String::new());
}

/// Absolute comparison in days. An empty slot is 0 on both sides.
#[track_caller]
fn assert_jd(got: f64, want: f64, tol: f64, what: &str) {
    assert_eq!(got == 0.0, want == 0.0, "{what}: got {got}, want {want}");
    assert!((got - want).abs() <= tol, "{what}: got {got}, want {want}, diff {:e} days", (got - want).abs());
}

/// How far a separation (degrees) may differ: see `sep_tol` in tests/eclipse_local.rs.
fn sep_tol(want_sep: f64) -> f64 {
    let s = want_sep.to_radians().sin().abs();
    let rad = if s > 3e-8 { 4.0 * f64::EPSILON / s } else { 3e-8 };
    TOL + rad.to_degrees()
}

/// The 11 attribute slots. `dt` is how far the time they were computed for may differ, in days.
#[track_caller]
fn check_attr(got: &[f64; 11], want: &[f64], dt: f64, what: &str) {
    assert_eq!(want.len(), 11, "{what}: length");
    for i in 0..11 {
        let (g, w) = (got[i], want[i]);
        // What a shift of dt days can do: magnitudes change by up to 30 a day,
        // the azimuth by a few thousand degrees a day near the zenith, altitudes
        // by 400 degrees a day, the separation by 15 degrees a day.
        let tol = match i {
            0 | 1 | 8 => TOL + 30.0 * dt,
            4 => TOL * 360.0 + 5000.0 * dt,
            5 | 6 => TOL * 90.0 + 400.0 * dt,
            7 => sep_tol(w) + 15.0 * dt,
            _ => 0.0,
        };
        // An azimuth just below 360 is the same as one just above 0.
        let d = if i == 4 { (g - w).abs().min(360.0 - (g - w).abs()) } else { (g - w).abs() };
        assert!(d <= tol, "{what}: attr[{i}] got {g}, want {w}, diff {d:e}, allowed {tol:e}");
    }
}

fn geo(v: &Value) -> Vec<f64> { nums(v) }

#[test]
fn earth_shadow_matches() {
    let fx = load("eclipse_lunar");
    assert_eq!(DEG, num(&fx["DEG"]));
    let rows = fx["shadow"].as_array().unwrap();
    assert!(rows.len() > 25);
    for r in rows {
        let r = nums(r);
        let s = earth_shadow(r[0]).unwrap();
        let what = format!("earth_shadow({})", r[0]);
        // Kilometres, from vectors of the size of the Moon's distance.
        let km = |g: f64, w: f64, name: &str| assert!((g - w).abs() <= 1e-9 * 4e5, "{what}: {name} got {g}, want {w}");
        km(s.dk, r[1], "dk");
        km(s.u, r[2], "u");
        km(s.p, r[3], "p");
        assert!((s.sep - r[4]).abs() <= sep_tol(r[4]), "{what}: sep got {}, want {}", s.sep, r[4]);
        for i in 0..3 {
            km(s.m[i], r[5 + i], "m");
        }
        assert_close(umbral_mag(&s), r[8], TOL, &format!("{what}: umbral_mag"));
        assert_close(penumbral_mag(&s), r[9], TOL, &format!("{what}: penumbral_mag"));
    }
}

#[test]
fn lunar_search_matches() {
    let fx = load("eclipse_lunar");
    let cases = fx["search"].as_array().unwrap();
    let (mut found, mut errors) = (0, 0);
    for c in cases {
        let i = &c["in"];
        let got = lunar_search(num(&i[0]), i[1].as_i64().unwrap() as i32, i[2].as_bool().unwrap()).unwrap();
        let what = format!("lunar_search{i}");
        let w = &c["out"];
        assert_eq!(got.flag as i64, w["flag"].as_i64().unwrap(), "{what}: flag");
        assert_eq!(got.error, w["error"].as_str().unwrap(), "{what}: error");
        if got.flag < 0 { errors += 1 } else { found += 1 }
        let data = nums(&w["data"]);
        assert_eq!(data.len(), 8);
        for k in 0..8 {
            assert_jd(got.data[k], data[k], if k == 0 { MAX_TOL } else { JD_TOL }, &format!("{what}: data[{k}]"));
        }
    }
    assert!(found > 100 && errors >= 10, "{found} found, {errors} errors");
}

#[test]
fn lunar_how_matches() {
    setup();
    let fx = load("eclipse_lunar");
    let cases = fx["how"].as_array().unwrap();
    assert!(cases.len() > 80);
    let mut kinds = std::collections::BTreeSet::new();
    for c in cases {
        let i = &c["in"];
        let got = lunar_how(num(&i[0]), &geo(&i[1])).unwrap();
        let what = format!("lunar_how{i}");
        let w = &c["out"];
        assert_eq!(got.flag as i64, w["flag"].as_i64().unwrap(), "{what}: flag");
        assert_eq!(got.error, w["error"].as_str().unwrap(), "{what}: error");
        kinds.insert(got.flag);
        check_attr(&got.data, &nums(&w["data"]), 0.0, &what);
    }
    assert_eq!(kinds.into_iter().collect::<Vec<_>>(), vec![0, 4, 16, 64]);
}

#[test]
fn lunar_local_matches() {
    setup();
    let fx = load("eclipse_lunar");
    let cases = fx["local"].as_array().unwrap();
    assert!(cases.len() >= 60);
    for c in cases {
        let i = &c["in"];
        let got = lunar_local(num(&i[0]), &geo(&i[1]), i[2].as_bool().unwrap()).unwrap();
        let what = format!("lunar_local{i}");
        let w = &c["out"];
        assert_eq!(got.flag as i64, w["flag"].as_i64().unwrap(), "{what}: flag");
        assert_eq!(got.error, w["error"].as_str().unwrap(), "{what}: error");
        let data = nums(&w["data"]);
        assert_eq!(data.len(), 10);
        for k in 0..10 {
            assert_jd(got.data[k], data[k], if k == 0 { MAX_TOL } else { JD_TOL }, &format!("{what}: data[{k}]"));
        }
        check_attr(&got.attributes, &nums(&w["attributes"]), (got.data[0] - data[0]).abs(), &what);
    }
    // rise_trans leaves the observer place set to the last place used.
    let topo = state::topo().expect("topo is set");
    assert_eq!([topo.lon, topo.lat, topo.alt], [num(&fx["topoAfter"]["lon"]), num(&fx["topoAfter"]["lat"]), num(&fx["topoAfter"]["alt"])]);
}
