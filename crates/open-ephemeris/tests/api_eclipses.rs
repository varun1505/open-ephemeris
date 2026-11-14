//! api_eclipses.rs against the TypeScript implementation (scripts/rust-fixtures/api_eclipses.ts).

mod common;

use common::{load, num, nums};
use open_ephemeris::api_eclipses::*;
use open_ephemeris::state;
use serde_json::Value;

const TOL: f64 = 1e-9;
/// Contact, rising and setting times: absolute, in days. They are roots found
/// to 1e-9 days from brackets that start at the maximum (see MAX_TOL), so two
/// runs can end one step of the root finder apart.
const JD_TOL: f64 = 2e-9;
/// The time of the maximum of a solar eclipse or an occultation, in days
/// (26 ms). It is the minimum of a separation that comes from an acos near 1,
/// which is flat to rounding noise over about 1e-7 days. A last-bit difference
/// in sin or cos between V8 and Rust moves it that far; see tests/eclipse_global.rs.
const MAX_TOL: f64 = 3e-7;
/// The same for a lunar eclipse; see tests/eclipse_lunar.rs.
const LUNAR_MAX_TOL: f64 = 5e-8;

fn setup() {
    state::reset_state();
    state::update(|s| s.ephe_path = String::new());
}

fn geo(v: &Value) -> [f64; 3] {
    let g = nums(v);
    [g[0], g[1], g[2]]
}
fn int(v: &Value) -> i32 { v.as_i64().unwrap() as i32 }

/// The cases of one table. None of them throws in TypeScript.
fn cases<'a>(fx: &'a Value, name: &str, at_least: usize) -> &'a Vec<Value> {
    let list = fx[name].as_array().unwrap_or_else(|| panic!("no table {name}"));
    assert!(list.len() >= at_least, "{name}: only {} cases", list.len());
    assert!(list.iter().all(|c| c["out"].get("throws").is_none()), "{name}: a case throws");
    list
}

#[track_caller]
fn check_head(flag: i32, error: &str, want: &Value, what: &str) {
    assert_eq!(flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag (error {error:?})");
    assert_eq!(error, want["error"].as_str().unwrap(), "{what}: error");
}

/// Times in days. Slot 0 is the maximum; an empty slot is 0 on both sides.
#[track_caller]
fn check_times(got: &[f64], want: &Value, max_tol: f64, what: &str) {
    check_times_noisy(got, want, max_tol, 1.0, what)
}

/// The lunar nodes and apogees (bodies 10 to 13, 21, 22) are points at about
/// the Moon's own distance. The "shadow" of the Moon cast by such a point is
/// built on the line from the point to the Moon, which is only some thousand km
/// long instead of 150 million km. A position error of 1e-9 of the Moon's
/// distance (0.4 mm... times a million: 0.4 m) turns that line far more than it
/// turns the line from the Sun, so the TypeScript code itself is numerically
/// touchy here, and bodies 11 and 13 also start from a noisy position
/// (tests/calc.rs allows them 100 times more). Times for these bodies get
/// 1000 times JD_TOL (0.2 s) and the core shadow size 1e-3 of itself.
fn near_moon(ipl: i32, star: Option<&str>) -> bool {
    let is_body = star.is_none_or(|s| s.is_empty());
    is_body && matches!(ipl, 10..=13 | 21 | 22)
}
fn noise(ipl: i32, star: Option<&str>) -> f64 {
    if near_moon(ipl, star) { 1000.0 } else { 1.0 }
}

#[track_caller]
fn check_times_noisy(got: &[f64], want: &Value, max_tol: f64, noise: f64, what: &str) {
    let want = nums(want);
    assert_eq!(got.len(), want.len(), "{what}: number of times");
    for (i, (g, w)) in got.iter().zip(&want).enumerate() {
        assert_eq!(*g == 0.0, *w == 0.0, "{what}: data[{i}] got {g}, want {w}");
        let tol = if i == 0 { max_tol } else { JD_TOL * noise };
        assert!((g - w).abs() <= tol, "{what}: data[{i}] got {g}, want {w}, diff {:e} days", (g - w).abs());
    }
}

/// How far a separation (degrees) may differ: see `sep_tol` in tests/eclipse_local.rs.
fn sep_tol(want_sep: f64) -> f64 {
    let s = want_sep.to_radians().sin().abs();
    let rad = if s > 3e-8 { 4.0 * f64::EPSILON / s } else { 3e-8 };
    TOL + rad.to_degrees()
}

#[track_caller]
fn check_slot(i: usize, g: f64, w: f64, tol: f64, what: &str) {
    // An azimuth just below 360 is the same as one just above 0.
    let d = if i == 4 { (g - w).abs().min(360.0 - (g - w).abs()) } else { (g - w).abs() };
    assert!(d <= tol, "{what}: attr[{i}] got {g}, want {w}, diff {d:e}, allowed {tol:e}");
}

/// Attributes of a solar eclipse (11 slots) or an occultation (8 slots).
/// `dt` is how far the time they were computed for may differ, in days: the
/// search functions compute them at the maximum, which has MAX_TOL.
#[track_caller]
fn check_solar_attr(got: &[f64], want: &Value, dt: f64, what: &str) {
    check_solar_attr_for(got, want, dt, false, what)
}

/// `near_moon`: the target is a lunar node or apogee; see `near_moon` above.
#[track_caller]
fn check_solar_attr_for(got: &[f64], want: &Value, dt: f64, near_moon: bool, what: &str) {
    let want = nums(want);
    assert_eq!(got.len(), want.len(), "{what}: number of attributes");
    // Angular radius of the target in degrees, from the Moon/target ratio (the Moon's is about 0.26).
    let rt = if want[1] > 0.0 { 0.26 / want[1] } else { f64::INFINITY };
    // What the separation may differ by: its own rounding, plus up to 25 degrees a day over dt.
    let ds = sep_tol(want[7]) + 25.0 * dt;
    for i in 0..want.len() {
        let tol = match i {
            // Covered diameter, covered area, magnitude: the separation divided by the target's size.
            0 | 2 | 8 => TOL + 4.0 * ds / rt,
            1 => TOL * want[1].abs().max(1.0) + want[1].abs() * dt,
            // Core shadow diameter in km: a small difference of lengths of the size of the Moon's distance.
            3 => 4e-4 + 1e4 * dt + want[3].abs() * if near_moon { 1e-3 } else { 1e-8 },
            // The azimuth moves a few thousand degrees a day near the zenith, altitudes 400 degrees a day.
            4 => TOL * 360.0 + 5000.0 * dt,
            5 | 6 => TOL * 90.0 + 400.0 * dt,
            7 => ds,
            _ => 0.0,
        };
        check_slot(i, got[i], want[i], tol, what);
    }
}

/// Attributes of a lunar eclipse (11 slots); see tests/eclipse_lunar.rs.
#[track_caller]
fn check_lunar_attr(got: &[f64; 11], want: &Value, dt: f64, what: &str) {
    let want = nums(want);
    assert_eq!(want.len(), 11, "{what}: number of attributes");
    for i in 0..11 {
        let tol = match i {
            0 | 1 | 8 => TOL + 30.0 * dt,
            4 => TOL * 360.0 + 5000.0 * dt,
            5 | 6 => TOL * 90.0 + 400.0 * dt,
            7 => sep_tol(want[7]) + 15.0 * dt,
            _ => 0.0,
        };
        check_slot(i, got[i], want[i], tol, what);
    }
}

fn flags(list: &[Value]) -> std::collections::BTreeSet<i64> {
    list.iter().map(|c| c["out"]["flag"].as_i64().unwrap()).collect()
}

#[test]
fn sol_eclipse_when_glob_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "solGlob", 100);
    // Every type, and errors.
    assert!([-1, 5, 6, 9, 10, 18, 33].iter().all(|f| flags(list).contains(f)));
    for c in list {
        let i = &c["in"];
        let got = sol_eclipse_when_glob(num(&i[0]), int(&i[1]), int(&i[2]), i[3].as_bool().unwrap()).unwrap();
        let what = format!("sol_eclipse_when_glob{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        check_times(&got.data, &c["out"]["data"], MAX_TOL, &what);
    }
}

#[test]
fn sol_eclipse_where_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "solWhere", 80);
    assert!([0, 5, 6, 9, 10, 18].iter().all(|f| flags(list).contains(f)));
    for c in list {
        let i = &c["in"];
        let got = sol_eclipse_where(num(&i[0]), int(&i[1])).unwrap();
        let what = format!("sol_eclipse_where{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        let data = nums(&c["out"]["data"]);
        assert_eq!(data.len(), 10);
        for k in 0..10 {
            // Longitude and latitude in degrees; the other slots are 0.
            assert!((got.data[k] - data[k]).abs() <= TOL * 360.0, "{what}: data[{k}] got {}, want {}", got.data[k], data[k]);
        }
        check_solar_attr(&got.attributes, &c["out"]["attributes"], 0.0, &what);
    }
}

#[test]
fn sol_eclipse_how_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "solHow", 200);
    assert!(flags(list).len() >= 6);
    for c in list {
        let i = &c["in"];
        let got = sol_eclipse_how(num(&i[0]), int(&i[1]), geo(&i[2])).unwrap();
        let what = format!("sol_eclipse_how{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        check_solar_attr(&got.data, &c["out"]["data"], 0.0, &what);
    }
}

#[test]
fn sol_eclipse_when_loc_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "solLoc", 60);
    assert!(flags(list).len() >= 8);
    for c in list {
        let i = &c["in"];
        let got = sol_eclipse_when_loc(num(&i[0]), int(&i[1]), geo(&i[2]), i[3].as_bool().unwrap()).unwrap();
        let what = format!("sol_eclipse_when_loc{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        check_times(&got.data, &c["out"]["data"], MAX_TOL, &what);
        let dt = (got.data[0] - num(&c["out"]["data"][0])).abs();
        check_solar_attr(&got.attributes, &c["out"]["attributes"], dt, &what);
    }
}

#[test]
fn lun_occult_when_glob_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "occGlob", 100);
    assert!([-1, 5, 6, 9, 18].iter().all(|f| flags(list).contains(f)));
    for c in list {
        let i = &c["in"];
        let got = lun_occult_when_glob(num(&i[0]), int(&i[1]), i[2].as_str(), int(&i[3]), int(&i[4]), i[5].as_bool().unwrap()).unwrap();
        let what = format!("lun_occult_when_glob{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        check_times_noisy(&got.data, &c["out"]["data"], MAX_TOL, noise(int(&i[1]), i[2].as_str()), &what);
    }
}

#[test]
fn lun_occult_where_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "occWhere", 80);
    assert!([-1, 0, 5, 6, 18].iter().all(|f| flags(list).contains(f)));
    for c in list {
        let i = &c["in"];
        let got = lun_occult_where(num(&i[0]), int(&i[1]), i[2].as_str(), int(&i[3])).unwrap();
        let what = format!("lun_occult_where{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        let data = nums(&c["out"]["data"]);
        assert_eq!(data.len(), 10);
        for k in 0..10 {
            assert!((got.data[k] - data[k]).abs() <= TOL * 360.0, "{what}: data[{k}] got {}, want {}", got.data[k], data[k]);
        }
        check_solar_attr_for(&got.attributes, &c["out"]["attributes"], 0.0, near_moon(int(&i[1]), i[2].as_str()), &what);
    }
}

#[test]
fn lun_occult_when_loc_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "occLoc", 80);
    assert!(flags(list).len() >= 8 && flags(list).contains(&-1));
    for c in list {
        let i = &c["in"];
        let got = lun_occult_when_loc(num(&i[0]), int(&i[1]), i[2].as_str(), int(&i[3]), geo(&i[4]), i[5].as_bool().unwrap()).unwrap();
        let what = format!("lun_occult_when_loc{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        check_times_noisy(&got.data, &c["out"]["data"], MAX_TOL, noise(int(&i[1]), i[2].as_str()), &what);
        let dt = (got.data[0] - num(&c["out"]["data"][0])).abs();
        check_solar_attr_for(&got.attributes, &c["out"]["attributes"], dt, near_moon(int(&i[1]), i[2].as_str()), &what);
    }
}

#[test]
fn lun_eclipse_when_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "lunWhen", 30);
    assert!([-1, 4, 16, 64].iter().all(|f| flags(list).contains(f)));
    for c in list {
        let i = &c["in"];
        let got = lun_eclipse_when(num(&i[0]), int(&i[1]), int(&i[2]), i[3].as_bool().unwrap()).unwrap();
        let what = format!("lun_eclipse_when{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        check_times(&got.data, &c["out"]["data"], LUNAR_MAX_TOL, &what);
    }
}

#[test]
fn lun_eclipse_how_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "lunHow", 40);
    assert!([0, 4, 16, 64].iter().all(|f| flags(list).contains(f)));
    for c in list {
        let i = &c["in"];
        let got = lun_eclipse_how(num(&i[0]), int(&i[1]), geo(&i[2])).unwrap();
        let what = format!("lun_eclipse_how{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        check_lunar_attr(&got.data, &c["out"]["data"], 0.0, &what);
    }
}

#[test]
fn lun_eclipse_when_loc_matches() {
    setup();
    let fx = load("api_eclipses");
    let list = cases(&fx, "lunLoc", 40);
    assert!(flags(list).len() >= 8);
    for c in list {
        let i = &c["in"];
        let got = lun_eclipse_when_loc(num(&i[0]), int(&i[1]), geo(&i[2]), i[3].as_bool().unwrap()).unwrap();
        let what = format!("lun_eclipse_when_loc{i}");
        check_head(got.flag, &got.error, &c["out"], &what);
        check_times(&got.data, &c["out"]["data"], LUNAR_MAX_TOL, &what);
        let dt = (got.data[0] - num(&c["out"]["data"][0])).abs();
        check_lunar_attr(&got.attributes, &c["out"]["attributes"], dt, &what);
    }
    // The searches leave the observer place set to the place used, as rise_trans does.
    let list = cases(&fx, "lunLoc", 1);
    let last = geo(&list[list.len() - 1]["in"][2]);
    let topo = state::topo().expect("topo is set");
    assert_eq!([topo.lon, topo.lat, topo.alt], last);
}
