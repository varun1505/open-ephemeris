//! Compares crate::houses with the TypeScript implementation.
//! Fixture: scripts/rust-fixtures/houses.ts.

mod common;

use common::{assert_all_close, assert_close, num, nums};
use open_ephemeris::houses::*;
use serde_json::Value;

/// Direct formulas and converged searches.
const TOL: f64 = 1e-11;

/// Speeds found by a central difference with step 1e-4 degrees: a last-bit
/// difference in a cusp (about 5e-14 degrees) is multiplied by
/// ARMC_RATE / 2e-4, which is about 1.8e6.
const SPEED_ABS: f64 = 1e-6;

fn text(v: &Value) -> &str {
    v.as_str().unwrap_or_else(|| panic!("not a string: {v}"))
}

fn one_char(v: &Value) -> char {
    let mut it = text(v).chars();
    let ch = it.next().expect("empty system");
    assert!(it.next().is_none(), "more than one character: {v}");
    ch
}

fn vec3(v: &Value) -> [f64; 3] {
    let n = nums(v);
    [n[0], n[1], n[2]]
}

/// Compare ecliptic longitudes: 359.99999999999994 and 0 are the same angle.
#[track_caller]
fn assert_angles(got: &[f64], want: &[f64], what: &str) {
    assert_eq!(got.len(), want.len(), "{what}: length");
    for (i, (g, w)) in got.iter().zip(want).enumerate() {
        if g.is_nan() || w.is_nan() {
            assert!(g.is_nan() && w.is_nan(), "{what}[{i}]: got {g:e}, want {w:e}");
            continue;
        }
        let d = ((g - w + 540.0) % 360.0 - 180.0).abs();
        assert!(d <= TOL * 360.0, "{what}[{i}]: got {g:e}, want {w:e}, diff {d:e}");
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

/// One test, cases in file order: house_position for the Sunshine systems
/// reads the Sun declination left by the last compute_houses call.
#[test]
fn matches_typescript() {
    let fixture = common::load("houses");
    let cases = fixture.as_array().unwrap();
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
        "ARMC_RATE", "rawAscendant", "ascendant", "raToLon", "lonToRa", "lonToDec", "points", "frame",
        "sunshine", "normaliseSystem", "houseNameOf", "cusps", "computeHouses", "housePosition",
    ] {
        assert!(seen.get(name).copied().unwrap_or(0) > 0, "no cases for {name}");
    }
}

fn check(idx: usize, case: &Value) {
    {
        let name = text(&case["f"]);
        let a = case["a"].as_array().unwrap();
        let o = &case["o"];
        let what = format!("#{idx} {name}{}", case["a"]);
        match name {
            "ARMC_RATE" => assert_eq!(ARMC_RATE, num(o)),
            "rawAscendant" => assert_close(raw_ascendant(num(&a[0]), num(&a[1]), num(&a[2])), num(o), TOL, &what),
            "ascendant" => assert_close(ascendant(num(&a[0]), num(&a[1]), num(&a[2])), num(o), TOL, &what),
            "raToLon" => assert_close(ra_to_lon(num(&a[0]), num(&a[1])), num(o), TOL, &what),
            "lonToRa" => assert_close(lon_to_ra(num(&a[0]), num(&a[1])), num(o), TOL, &what),
            "lonToDec" => assert_close(lon_to_dec(num(&a[0]), num(&a[1])), num(o), TOL, &what),
            "points" => {
                let p = points(num(&a[0]), num(&a[1]), num(&a[2]));
                let got = [p.asc, p.mc, p.armc, p.vertex, p.equasc, p.coasc1, p.coasc2, p.polasc];
                assert_angles(&got, &nums(o), &what);
            }
            "frame" => {
                let f = Frame::new(num(&a[0]), num(&a[1]), num(&a[2]));
                let (d, hint) = (vec3(&a[3]), vec3(&a[4]));
                let (dec, h) = (num(&a[5]), num(&a[6]));
                assert_all_close(&f.n, &nums(&o["n"]), TOL, &format!("{what} n"));
                assert_all_close(&f.z, &nums(&o["z"]), TOL, &format!("{what} z"));
                assert_all_close(&f.e, &nums(&o["e"]), 0.0, &format!("{what} e"));
                assert_all_close(&f.ecl_pole, &nums(&o["eclPole"]), TOL, &format!("{what} eclPole"));
                assert_eq!([f.armc, f.phi, f.eps], [num(&o["armc"]), num(&o["phi"]), num(&o["eps"])], "{what}");
                assert_close(f.lon(d), num(&o["lon"]), TOL, &format!("{what} lon"));
                assert_close(f.cut(d, hint), num(&o["cut"]), TOL, &format!("{what} cut"));
                assert_close(f.ns_circle(d, false), num(&o["nsEast"]), TOL, &format!("{what} nsEast"));
                assert_close(f.ns_circle(d, true), num(&o["nsWest"]), TOL, &format!("{what} nsWest"));
                assert_all_close(&f.parallel(dec, h), &nums(&o["parallel"]), TOL, &format!("{what} parallel"));
            }
            "sunshine" => {
                let f = Frame::new(num(&a[0]), num(&a[1]), num(&a[2]));
                let got = sunshine(&f, num(&a[3]), num(&a[4]), num(&a[5]));
                assert_angles(&got, &nums(o), &what);
            }
            "normaliseSystem" => {
                assert_eq!(normalise_system(text(&a[0])).to_string(), text(o), "{what}");
            }
            "houseNameOf" => assert_eq!(house_name_of(text(&a[0])), text(o), "{what}"),
            "cusps" => {
                let r = cusps(one_char(&a[0]), num(&a[1]), num(&a[2]), num(&a[3]), num(&a[4]));
                assert_angles(&r.cusps, &nums(&o["c"]), &format!("{what} cusps"));
                assert_eq!(r.polar_fallback, o["pf"].as_bool().unwrap(), "{what} polarFallback");
                assert_angles(&[r.mc, r.asc], &[num(&o["mc"]), num(&o["asc"])], &format!("{what} mc, asc"));
            }
            "computeHouses" => {
                let r = compute_houses(
                    text(&a[0]),
                    num(&a[1]),
                    num(&a[2]),
                    num(&a[3]),
                    num(&a[4]),
                    a[5].as_bool().unwrap(),
                );
                assert_eq!(r.flag as i64, o["flag"].as_i64().unwrap(), "{what} flag");
                assert_eq!(r.error, text(&o["error"]), "{what} error");
                assert_angles(&r.cusps, &nums(&o["cusps"]), &format!("{what} cusps"));
                assert_angles(&r.points, &nums(&o["points"]), &format!("{what} points"));
                assert_speeds(&r.cusp_speeds, &nums(&o["cuspSpeeds"]), &format!("{what} cuspSpeeds"));
                assert_speeds(&r.point_speeds, &nums(&o["pointSpeeds"]), &format!("{what} pointSpeeds"));
            }
            "housePosition" => {
                let r = house_position(text(&a[0]), num(&a[1]), num(&a[2]), num(&a[3]), num(&a[4]), num(&a[5]));
                assert_eq!(r.error, text(&o["error"]), "{what} error");
                assert_close(r.data, num(&o["data"]), TOL, &format!("{what} data"));
            }
            other => panic!("unknown fixture function {other}"),
        }
    }
}
