mod common;
use common::*;
use open_ephemeris::api_phenomena as api;
use open_ephemeris::state::{self, SiderealSettings, Topo};
use open_ephemeris::Result;
use serde_json::Value;

/// Angles, distances and magnitudes.
const TOL: f64 = 1e-9;
/// Crossing times, in days, absolute. A search stops within 1e-10 degrees, so
/// two runs can stop one Newton step apart (see the cross test).
const TIME_TOL: f64 = 1e-7;
/// Heliacal visibility windows, in days, absolute (see the heliacal test).
const TOL_WINDOW: f64 = 1e-6;
/// Rise and set times inside heliacal_pheno_ut, in days, absolute.
const TOL_DAYS: f64 = 4e-9;

#[track_caller]
fn assert_days(got: f64, want: f64, tol: f64, what: &str) {
    if got.is_nan() || want.is_nan() {
        assert!(got.is_nan() && want.is_nan(), "{what}: got {got}, want {want}");
        return;
    }
    // Infinities compare by value: their difference is NaN.
    if got == want {
        return;
    }
    assert!((got - want).abs() <= tol, "{what}: got {got}, want {want}, diff {:e}", (got - want).abs());
}

fn int(v: &Value) -> i32 {
    v.as_i64().unwrap_or_else(|| panic!("not an integer: {v}")) as i32
}

fn arr<const N: usize>(v: &Value) -> [f64; N] {
    let n = nums(v);
    assert_eq!(n.len(), N, "array length of {v}");
    std::array::from_fn(|i| n[i])
}

/// Check `flag` and `error`, the two fields most results share.
#[track_caller]
fn head(flag: i32, error: &str, want: &Value, what: &str) {
    assert_eq!(flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
    assert_eq!(error, want["error"].as_str().unwrap(), "{what}: error");
}

/// Unwrap a result, or check the error text when the TypeScript call throws.
#[track_caller]
fn value<T>(got: Result<T>, want: &Value, what: &str) -> Option<T> {
    if let Some(msg) = want.get("throws") {
        match got {
            Err(e) => assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text"),
            Ok(_) => panic!("{what}: want error {msg}, got a value"),
        }
        return None;
    }
    Some(got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}")))
}

fn settings(group: &str) {
    state::reset_state();
    state::update(|s| {
        s.ephe_path = String::new();
        s.topo = Some(Topo { lon: 73.86, lat: 18.52, alt: 560.0 });
        s.sid = SiderealSettings { mode: 1, bits: 0, t0: 0.0, ayan_t0: 0.0 };
        match group {
            "noTopo" => s.topo = None,
            "badSidereal" => s.sid = SiderealSettings { mode: 99, bits: 0, t0: 0.0, ayan_t0: 0.0 },
            "userSidereal" => s.sid = SiderealSettings { mode: 255, bits: 0, t0: 2415020.5, ayan_t0: 22.5 },
            _ => {}
        }
    });
}

fn check_pheno(got: Result<api::Pheno>, ipl: i32, want: &Value, what: &str) {
    let Some(got) = value(got, want, what) else { return };
    head(got.flag, &got.error, want, what);
    let data = nums(&want["data"]);
    // Same allowances as the pheno test: noisy osculating lunar points, and
    // acos next to 0 and 180 degrees.
    let noise = if ipl == 11 || ipl == 13 { 100.0 } else { 1.0 };
    for i in 0..6 {
        let flat = (i == 0 || i == 2) && (data[i] < 1e-3 || data[i] > 180.0 - 1e-3);
        assert_close(got.data[i], data[i], if flat { 3e-6 } else { TOL * noise }, &format!("{what}[{i}]"));
    }
}

fn check_nod_aps(got: Result<api::NodAps>, ipl: i32, method: i32, want: &Value, what: &str) {
    let Some(got) = value(got, want, what) else { return };
    head(got.flag, &got.error, want, what);
    // Same allowance as the orbit_nodes test for the osculating lunar orbit.
    let mean = method & 1 != 0 || method & !256 == 0;
    let noise = if ipl == 1 && !mean { 100.0 } else { 1.0 };
    let d = &want["data"];
    let pairs = [
        (got.data.ascending, &d["ascending"]),
        (got.data.descending, &d["descending"]),
        (got.data.perihelion, &d["perihelion"]),
        (got.data.aphelion, &d["aphelion"]),
    ];
    for (k, (six, w)) in pairs.iter().enumerate() {
        let w = nums(w);
        for i in 0..6 {
            let tol = noise * if i >= 3 { TOL * 1000.0 } else { TOL };
            assert_close(six[i], w[i], tol, &format!("{what}: point {k} data[{i}]"));
        }
    }
}

fn check_cross(got: Result<api::Cross>, want: &Value, what: &str) {
    let Some(got) = value(got, want, what) else { return };
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    assert_days(got.date, num(&want["date"]), TIME_TOL, &format!("{what}: date"));
}

fn check_node(got: Result<api::NodeCross>, want: &Value, what: &str) {
    let Some(got) = value(got, want, what) else { return };
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    assert_days(got.date, num(&want["date"]), TIME_TOL, &format!("{what}: date"));
    // The Moon moves 13 degrees a day. The latitude is what the root search leaves.
    assert_days(got.longitude, num(&want["longitude"]), 20.0 * TIME_TOL, &format!("{what}: longitude"));
    assert_days(got.latitude, num(&want["latitude"]), 2e-9, &format!("{what}: latitude"));
}

fn check_helio(got: Result<api::HelioCross>, want: &Value, what: &str) {
    let Some(got) = value(got, want, what) else { return };
    head(got.flag, &got.error, want, what);
    assert_days(got.date, num(&want["date"]), TIME_TOL, &format!("{what}: date"));
}

fn run(c: &Value) {
    let name = c["fn"].as_str().unwrap();
    let a = &c["args"];
    let want = &c["out"];
    let what = format!("{} {name} {a}", c["group"].as_str().unwrap());
    match name {
        "pheno" => check_pheno(api::pheno(num(&a[0]), int(&a[1]), int(&a[2])), int(&a[1]), want, &what),
        "pheno_ut" => check_pheno(api::pheno_ut(num(&a[0]), int(&a[1]), int(&a[2])), int(&a[1]), want, &what),
        "nod_aps" => {
            check_nod_aps(api::nod_aps(num(&a[0]), int(&a[1]), int(&a[2]), int(&a[3])), int(&a[1]), int(&a[3]), want, &what)
        }
        "nod_aps_ut" => {
            check_nod_aps(api::nod_aps_ut(num(&a[0]), int(&a[1]), int(&a[2]), int(&a[3])), int(&a[1]), int(&a[3]), want, &what)
        }
        "get_orbital_elements" => {
            let got = api::get_orbital_elements(num(&a[0]), int(&a[1]), int(&a[2]));
            if let Some(got) = value(got, want, &what) {
                head(got.flag, &got.error, want, &what);
                assert_all_close(&got.data, &nums(&want["data"]), TOL, &what);
            }
        }
        "orbit_max_min_true_distance" => {
            let got = api::orbit_max_min_true_distance(num(&a[0]), int(&a[1]), int(&a[2]));
            if let Some(got) = value(got, want, &what) {
                head(got.flag, &got.error, want, &what);
                let d = &want["data"];
                let w = [num(&d["max"]), num(&d["min"]), num(&d["true"])];
                assert_all_close(&[got.data.max, got.data.min, got.data.true_dist], &w, TOL, &what);
            }
        }
        "solcross" => check_cross(api::solcross(num(&a[0]), num(&a[1]), int(&a[2])), want, &what),
        "solcross_ut" => check_cross(api::solcross_ut(num(&a[0]), num(&a[1]), int(&a[2])), want, &what),
        "mooncross" => check_cross(api::mooncross(num(&a[0]), num(&a[1]), int(&a[2])), want, &what),
        "mooncross_ut" => check_cross(api::mooncross_ut(num(&a[0]), num(&a[1]), int(&a[2])), want, &what),
        "mooncross_node" => check_node(api::mooncross_node(num(&a[0]), int(&a[1])), want, &what),
        "mooncross_node_ut" => check_node(api::mooncross_node_ut(num(&a[0]), int(&a[1])), want, &what),
        "helio_cross" => {
            check_helio(api::helio_cross(int(&a[0]), num(&a[1]), num(&a[2]), int(&a[3]), int(&a[4])), want, &what)
        }
        "helio_cross_ut" => {
            check_helio(api::helio_cross_ut(int(&a[0]), num(&a[1]), num(&a[2]), int(&a[3]), int(&a[4])), want, &what)
        }
        "vis_limit_mag" => {
            let got = api::vis_limit_mag(num(&a[0]), arr(&a[1]), arr(&a[2]), arr(&a[3]), a[4].as_str().unwrap(), int(&a[5]));
            if let Some(got) = value(got, want, &what) {
                head(got.flag, &got.error, want, &what);
                assert_all_close(&got.data, &nums(&want["data"]), TOL, &what);
            }
        }
        "heliacal_ut" => {
            let got = api::heliacal_ut(
                num(&a[0]), arr(&a[1]), arr(&a[2]), arr(&a[3]), a[4].as_str().unwrap(), int(&a[5]), int(&a[6]),
            );
            if let Some(got) = value(got, want, &what) {
                head(got.flag, &got.error, want, &what);
                let data = nums(&want["data"]);
                for k in 0..3 {
                    assert_days(got.data[k], data[k], TOL_WINDOW, &format!("{what}: data[{k}]"));
                }
            }
        }
        "heliacal_pheno_ut" => {
            let got = api::heliacal_pheno_ut(
                num(&a[0]), arr(&a[1]), arr(&a[2]), arr(&a[3]), a[4].as_str().unwrap(), int(&a[5]), int(&a[6]),
            );
            if let Some(got) = value(got, want, &what) {
                head(got.flag, &got.error, want, &what);
                let data = nums(&want["data"]);
                assert_eq!(data.len(), 30, "{what}: length");
                for k in 0..30 {
                    let w = format!("{what}: data[{k}]");
                    match k {
                        // Start, best time and end of the visibility window, and its length.
                        12..=14 | 24 if data[12] < 9e7 => {
                            assert_days(got.data[k], data[k], TOL_WINDOW * if k == 24 { 2.0 } else { 1.0 }, &w)
                        }
                        // Rise or set times, and their difference.
                        21..=23 => assert_days(got.data[k], data[k], TOL_DAYS, &w),
                        _ => assert_close(got.data[k], data[k], TOL, &w),
                    }
                }
            }
        }
        other => panic!("unknown function {other}"),
    }
}

/// Run every case of the groups that pass `pick`. The fixture lists the
/// groups in order, and each group starts from fresh settings.
fn run_groups(pick: impl Fn(&str) -> bool) {
    let fx = load("api_phenomena");
    let mut current = String::new();
    let mut count = 0;
    for c in fx.as_array().unwrap() {
        let group = c["group"].as_str().unwrap();
        if !pick(group) {
            continue;
        }
        // The heliacal cases follow the main ones without a reset in the script.
        if group != current && !(current == "main" && group == "heliacal") {
            settings(group);
        }
        current = group.to_string();
        run(c);
        count += 1;
    }
    assert!(count > 0, "no cases ran");
    state::reset_state();
}

#[test]
fn api_matches_typescript() {
    run_groups(|g| g != "heliacal");
}

#[test]
fn heliacal_api_matches_typescript() {
    settings("main");
    run_groups(|g| g == "heliacal");
}
