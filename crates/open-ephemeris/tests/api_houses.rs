//! Compares crate::api_houses with the TypeScript implementation.
//! Fixture: scripts/rust-fixtures/api_houses.ts.

mod common;

use common::{assert_close, load, num, nums};
use open_ephemeris::api_houses as api;
use open_ephemeris::state::{self, SiderealSettings};
use serde_json::Value;

/// Angles that come out of the sidereal time and precession chains.
const TOL: f64 = 1e-9;
/// Speeds found by a central difference with step 1e-4 degrees: a last-bit
/// difference in a cusp is multiplied by about 1.8e6. See tests/houses.rs.
/// Here the ARMC and obliquity also come from a date, so the cusps differ a
/// little more than there: the worst case seen is 1.6e-6 (APC houses at -66.6).
const SPEED_ABS: f64 = 1e-5;
/// A sector from rise and set times. The times agree to 2e-9 days
/// (tests/horizon_rise.rs), and a sector is 18 times a ratio of such times.
const SECTOR_ABS: f64 = 1e-6;
const RADIANS: i32 = 8192;

fn text(v: &Value) -> &str {
    v.as_str().unwrap_or_else(|| panic!("not a string: {v}"))
}

fn int(v: &Value) -> i32 {
    v.as_i64().unwrap_or_else(|| panic!("not an integer: {v}")) as i32
}

/// Compare angles round the circle: 359.99999999999994 and 0 are the same angle.
#[track_caller]
fn assert_angles(got: &[f64], want: &[f64], period: f64, what: &str) {
    assert_eq!(got.len(), want.len(), "{what}: length");
    for (i, (g, w)) in got.iter().zip(want).enumerate() {
        if g.is_nan() || w.is_nan() {
            assert!(g.is_nan() && w.is_nan(), "{what}[{i}]: got {g:e}, want {w:e}");
            continue;
        }
        let d = ((g - w + 1.5 * period) % period - 0.5 * period).abs();
        assert!(d <= TOL * period, "{what}[{i}]: got {g:e}, want {w:e}, diff {d:e}");
    }
}

#[track_caller]
fn assert_speeds(got: &[f64], want: &[f64], what: &str) {
    assert_eq!(got.len(), want.len(), "{what}: length");
    for (i, (g, w)) in got.iter().zip(want).enumerate() {
        if g.is_nan() || w.is_nan() {
            assert!(g.is_nan() && w.is_nan(), "{what}[{i}]: got {g:e}, want {w:e}");
            continue;
        }
        let tol = SPEED_ABS + 1e-9 * w.abs();
        assert!((g - w).abs() <= tol, "{what}[{i}]: got {g:e}, want {w:e}, diff {:e}", (g - w).abs());
    }
}

/// The message of an error the TypeScript code threw, if it did.
fn thrown(o: &Value) -> Option<&str> {
    o.get("throws").map(text)
}

fn check_houses(r: open_ephemeris::Result<api::Houses>, o: &Value, period: f64, what: &str) {
    match (r, thrown(o)) {
        (Err(e), Some(msg)) => assert_eq!(e.message, msg, "{what} error"),
        (Ok(r), None) => {
            assert_eq!(r.flag, int(&o["flag"]), "{what} flag");
            assert_angles(&r.data.houses, &nums(&o["data"]["houses"]), period, &format!("{what} houses"));
            assert_angles(&r.data.points, &nums(&o["data"]["points"]), period, &format!("{what} points"));
        }
        (r, t) => panic!("{what}: got {r:?}, TypeScript threw {t:?}"),
    }
}

fn check_houses_ex(r: open_ephemeris::Result<api::HousesEx>, o: &Value, period: f64, what: &str) {
    match (r, thrown(o)) {
        (Err(e), Some(msg)) => assert_eq!(e.message, msg, "{what} error"),
        (Ok(r), None) => {
            assert_eq!(r.flag, int(&o["flag"]), "{what} flag");
            assert_eq!(r.error, text(&o["error"]), "{what} error");
            let d = &o["data"];
            assert_angles(&r.data.houses, &nums(&d["houses"]), period, &format!("{what} houses"));
            assert_angles(&r.data.points, &nums(&d["points"]), period, &format!("{what} points"));
            assert_speeds(&r.data.houses_speed, &nums(&d["housesSpeed"]), &format!("{what} housesSpeed"));
            assert_speeds(&r.data.points_speed, &nums(&d["pointsSpeed"]), &format!("{what} pointsSpeed"));
        }
        (r, t) => panic!("{what}: got {r:?}, TypeScript threw {t:?}"),
    }
}

fn check(idx: usize, case: &Value) {
    let name = text(&case["f"]);
    let a = case["a"].as_array().unwrap();
    let o = &case["o"];
    let what = format!("#{idx} {name}{} sid{}", case["a"], case["sid"]);
    let sid = nums(&case["sid"]);
    state::update(|s| {
        s.sid = SiderealSettings { mode: sid[0] as i32, bits: sid[1] as i32, t0: sid[2], ayan_t0: sid[3] };
    });
    match name {
        "house_name" => assert_eq!(api::house_name(text(&a[0])), text(o), "{what}"),
        "house_pos" => {
            let r = api::house_pos(num(&a[0]), num(&a[1]), num(&a[2]), text(&a[3]), [num(&a[4]), num(&a[5])]);
            assert_eq!(r.error, text(&o["error"]), "{what} error");
            assert_close(r.data, num(&o["data"]), TOL, &format!("{what} data"));
        }
        "houses_armc" | "houses_armc_ex2" => {
            let (armc, lat, eps, sys) = (num(&a[0]), num(&a[1]), num(&a[2]), text(&a[3]));
            let decl = if a[4].is_null() { None } else { Some(num(&a[4])) };
            if name == "houses_armc" {
                check_houses(Ok(api::houses_armc(armc, lat, eps, sys, decl)), o, 360.0, &what);
            } else {
                check_houses_ex(Ok(api::houses_armc_ex2(armc, lat, eps, sys, decl)), o, 360.0, &what);
            }
        }
        "houses" => {
            check_houses(api::houses(num(&a[0]), num(&a[1]), num(&a[2]), text(&a[3])), o, 360.0, &what);
        }
        "houses_ex" | "houses_ex2" => {
            let (ut, iflag, lat, lon, sys) = (num(&a[0]), int(&a[1]), num(&a[2]), num(&a[3]), text(&a[4]));
            let period = if iflag & RADIANS != 0 { 2.0 * std::f64::consts::PI } else { 360.0 };
            if name == "houses_ex" {
                check_houses(api::houses_ex(ut, iflag, lat, lon, sys), o, period, &what);
            } else {
                check_houses_ex(api::houses_ex2(ut, iflag, lat, lon, sys), o, period, &what);
            }
        }
        "gauquelin_sector" => {
            state::update(|s| s.topo = None);
            let star = if a[2].is_null() { None } else { Some(text(&a[2])) };
            let imeth = int(&a[4]);
            let geo = [num(&a[5]), num(&a[6]), num(&a[7])];
            let r = api::gauquelin_sector(num(&a[0]), int(&a[1]), star, int(&a[3]), imeth, geo, num(&a[8]), num(&a[9]));
            match (r, thrown(o)) {
                (Err(e), Some(msg)) => assert_eq!(e.message, msg, "{what} error"),
                (Ok(r), None) => {
                    assert_eq!(r.flag, int(&o["flag"]), "{what} flag");
                    assert_eq!(r.error, text(&o["error"]), "{what} error");
                    let want = num(&o["data"]);
                    if imeth >= 2 {
                        assert!((r.data - want).abs() <= SECTOR_ABS, "{what} data: got {:e}, want {want:e}", r.data);
                    } else {
                        assert_close(r.data, want, TOL, &format!("{what} data"));
                    }
                }
                (r, t) => panic!("{what}: got {r:?}, TypeScript threw {t:?}"),
            }
            // Methods 2 to 5 leave the observer place set, as rise_trans does.
            let topo = state::topo();
            match &case["topo"] {
                Value::Null => assert!(topo.is_none(), "{what}: topo should be unset, got {topo:?}"),
                t => {
                    let topo = topo.unwrap_or_else(|| panic!("{what}: topo not set"));
                    assert_eq!([topo.lon, topo.lat, topo.alt], [num(&t["lon"]), num(&t["lat"]), num(&t["alt"])], "{what} topo");
                }
            }
        }
        other => panic!("unknown fixture function {other}"),
    }
}

/// One test, cases in file order: house_pos for the Sunshine systems reads
/// the Sun declination left by the last Sunshine house call.
#[test]
fn matches_typescript() {
    let fixture = load("api_houses");
    let cases = fixture.as_array().unwrap();
    state::reset_state();
    state::update(|s| s.ephe_path = String::new());
    let mut seen = std::collections::BTreeMap::<String, usize>::new();
    let mut failed = 0;
    for (idx, case) in cases.iter().enumerate() {
        // Keep going after a failure, so one run lists every bad case.
        let ok = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| check(idx, case)));
        failed += ok.is_err() as usize;
        *seen.entry(text(&case["f"]).to_string()).or_default() += 1;
    }
    assert_eq!(failed, 0, "{failed} of {} cases failed", cases.len());
    // Every exported function has cases.
    for name in [
        "house_name", "house_pos", "houses_armc", "houses_armc_ex2", "houses", "houses_ex", "houses_ex2",
        "gauquelin_sector",
    ] {
        assert!(seen.get(name).copied().unwrap_or(0) > 0, "no cases for {name}");
    }
}
