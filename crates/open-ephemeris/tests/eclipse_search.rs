//! eclipse_search.rs against the TypeScript implementation (scripts/rust-fixtures/eclipse_search.ts).

mod common;

use std::rc::Rc;

use common::{assert_close, load, num, nums};
use open_ephemeris::eclipse_geom::{StarDir, Target};
use open_ephemeris::eclipse_search::*;
use open_ephemeris::math::Vec3;
use open_ephemeris::{ErrorKind, Result};
use serde_json::Value;

/// Julian days must agree to this many days (0.1 ms).
const JD_TOL: f64 = 1e-9;

/// The made-up star of scripts/rust-fixtures/eclipse_targets.ts.
fn synth_dir(tt: f64) -> Vec3 {
    let ra = (152.093 + 3.8e-5 * (tt - 2451545.0)) * DEG;
    let dec = (11.967 - 1.3e-5 * (tt - 2451545.0)) * DEG;
    [dec.cos() * ra.cos(), dec.cos() * ra.sin(), dec.sin()]
}

/// Rebuild a target from [ipl, star, radius, direction source].
fn target(spec: &Value) -> Target {
    let star_dir: Option<StarDir> = match spec[3].as_i64().unwrap() {
        1 => Some(Rc::new(|tt| Ok(synth_dir(tt)))),
        2 => Some(Rc::new(|tt| Ok(synth_dir(tt + 40000.0)))),
        _ => None,
    };
    Target { ipl: spec[0].as_i64().unwrap() as i32, star: spec[1].as_str().map(String::from), radius: num(&spec[2]), star_dir }
}

fn targets(fx: &Value) -> Vec<Target> {
    fx["targets"].as_array().unwrap().iter().map(target).collect()
}

/// Absolute comparison in days; NaN must match NaN.
#[track_caller]
fn assert_jd(got: f64, want: f64, what: &str) {
    if want.is_nan() || got.is_nan() {
        assert!(got.is_nan() && want.is_nan(), "{what}: got {got}, want {want}");
        return;
    }
    assert!((got - want).abs() <= JD_TOL, "{what}: got {got}, want {want}, diff {:e} days", (got - want).abs());
}

/// FUNCS of the fixture script, by number.
fn func(i: usize, t: f64) -> Result<f64> {
    Ok(match i {
        0 => (t - 1.3) * (t - 1.3),
        1 => t.cos(),
        2 => (t - 0.2).abs(),
        3 => t * t * t * t - t,
        4 => t * t * t - 2.0,
        5 => 3.0 * t - 1.5,
        6 => (t - 5.0) * (t - 5.0) - 0.0123,
        7 => t.exp() - 3.0,
        8 => t,
        9 => -1.0,
        10 => f64::NAN,
        11 => if t < 0.4 { -1.0 } else { 1.0 },
        _ => panic!("no function {i}"),
    })
}

/// Functions made of + - * only give the same bits as in JavaScript.
fn exact(i: usize) -> bool { i != 1 && i != 7 }

fn wrap(x: f64) -> f64 { ((x + 180.0) % 360.0 + 360.0) % 360.0 - 180.0 }

/// ZFUNCS of the fixture script, by number.
fn zfunc(i: usize, t: f64) -> Result<f64> {
    Ok(match i {
        0 => wrap(12.19 * (t - 100.3)),
        1 => wrap(12.19 * (t - 100.3) + 6.0 * (t / 4.0).sin()),
        2 => wrap(13.18 * t + 20.0 * t.sin()),
        3 => wrap(40.0 * t),
        4 => 5.0,
        _ => panic!("no function {i}"),
    })
}

#[track_caller]
fn check(got: f64, want: f64, same_bits: bool, loose: f64, what: &str) {
    if same_bits {
        assert!(got == want || (got.is_nan() && want.is_nan()), "{what}: got {got:e}, want {want:e}");
    } else {
        assert_close(got, want, loose, what);
    }
}

#[test]
fn constants_match() {
    assert_eq!(DEG, num(&load("eclipse_search")["DEG"]));
    assert_eq!(MINIMIZE_TOL, 1e-8);
    assert_eq!(ROOT_TOL, 1e-9);
}

#[test]
fn minimize_matches() {
    let fx = load("eclipse_search");
    let rows = fx["minimize"].as_array().unwrap();
    assert!(rows.len() > 25);
    for r in rows {
        let r = nums(r);
        let fi = r[0] as usize;
        // A tolerance of -1 in the fixture means "the TypeScript default".
        let tol = if r[3] < 0.0 { MINIMIZE_TOL } else { r[3] };
        let got = minimize(&|t| func(fi, t), r[1], r[2], tol).unwrap();
        // cos is flat at its minimum: values 1e-8 apart are equal in double
        // precision, so a last-bit difference in cos moves the result that far.
        check(got, r[4], exact(fi), 3e-8, &format!("minimize{:?}", &r[..4]));
    }
}

#[test]
fn root_matches() {
    let fx = load("eclipse_search");
    let rows = fx["root"].as_array().unwrap();
    assert!(rows.len() > 50);
    for r in rows {
        let r = nums(r);
        let fi = r[0] as usize;
        let tol = if r[3] < 0.0 { ROOT_TOL } else { r[3] };
        let got = root(&|t| func(fi, t), r[1], r[2], tol).unwrap();
        check(got, r[4], exact(fi), 1e-12, &format!("root{:?}", &r[..4]));
    }
}

#[test]
fn crossing_matches() {
    let fx = load("eclipse_search");
    let rows = fx["crossing"].as_array().unwrap();
    assert!(rows.iter().any(|r| nums(r)[5].is_nan()) && rows.iter().any(|r| !nums(r)[5].is_nan()));
    for r in rows {
        let r = nums(r);
        let fi = r[0] as usize;
        let got = crossing(&|t| func(fi, t), r[1], r[2], r[3], r[4]).unwrap();
        check(got, r[5], exact(fi), 1e-12, &format!("crossing{:?}", &r[..5]));
    }
}

#[test]
fn next_zero_matches() {
    let fx = load("eclipse_search");
    let rows = fx["nextZero"].as_array().unwrap();
    assert!(rows.len() > 80);
    for r in rows {
        let r = nums(r);
        let zi = r[0] as usize;
        let got = next_zero(&|t| zfunc(zi, t), r[1], r[2], r[3]).unwrap();
        check(got, r[4], zi == 0 || zi >= 3, 1e-12, &format!("next_zero{:?}", &r[..4]));
    }
}

#[test]
fn errors_stop_the_search() {
    let fail = |t: f64| -> Result<f64> { if t > 0.55 { Err(open_ephemeris::Error::other("stop")) } else { Ok(t - 0.5) } };
    assert_eq!(minimize(&fail, 0.0, 1.0, 1e-8).unwrap_err().message, "stop");
    assert_eq!(root(&fail, 0.0, 1.0, 1e-9).unwrap_err().message, "stop");
    assert_eq!(crossing(&fail, 0.0, 1.0, 0.3, 2.0).unwrap_err().message, "stop");
    assert_eq!(next_zero(&fail, 0.0, 1.0, 0.5).unwrap_err().message, "stop");
}

#[test]
fn angles_match() {
    let fx = load("eclipse_search");
    let tg = targets(&fx);
    let rows = fx["angles"].as_array().unwrap();
    assert!(rows.len() > 60);
    for r in rows {
        let r = nums(r);
        let tgt = &tg[r[1] as usize];
        let what = format!("tt={} target={}", r[0], r[1]);
        // Degrees, absolute.
        assert_close(lon_diff(r[0], tgt).unwrap(), r[2], 1e-9, &format!("lon_diff {what}"));
        assert_close(geo_sep(r[0], tgt).unwrap(), r[3], 1e-9, &format!("geo_sep {what}"));
    }
}

#[test]
fn conjunctions_match() {
    let fx = load("eclipse_search");
    let tg = targets(&fx);
    let rows = fx["conj"].as_array().unwrap();
    assert!(rows.len() > 100);
    for r in rows {
        let r = nums(r);
        let got = next_conjunction(r[0], &tg[r[1] as usize], r[2]).unwrap();
        assert_jd(got, r[3], &format!("next_conjunction{:?}", &r[..3]));
        // Strictly after (or before) the start.
        assert!(if r[2] > 0.0 { got > r[0] } else { got < r[0] }, "direction {r:?}");
    }
}

#[test]
fn conjunction_chains_match() {
    let fx = load("eclipse_search");
    let tg = targets(&fx);
    for c in fx["chains"].as_array().unwrap() {
        let tgt = &tg[c["ti"].as_u64().unwrap() as usize];
        let dir = num(&c["dir"]);
        let mut tt = num(&c["start"]);
        for (i, want) in nums(&c["out"]).iter().enumerate() {
            let tc = next_conjunction(tt, tgt, dir).unwrap();
            assert_jd(tc, *want, &format!("chain target={} dir={dir} step {i}", c["ti"]));
            tt = tc + dir * 0.5;
        }
    }
}

#[test]
fn unsupported_body_is_an_error() {
    let fx = load("eclipse_search");
    let bad = Target { ipl: 15, star: None, radius: 0.0, star_dir: None };
    let e = lon_diff(2451545.0, &bad).unwrap_err();
    assert_eq!(e.kind, ErrorKind::Calc);
    assert_eq!(e.message, fx["errors"]["lonDiff"].as_str().unwrap());
    assert_eq!(geo_sep(2451545.0, &bad).unwrap_err().message, fx["errors"]["geoSep"].as_str().unwrap());
    assert_eq!(next_conjunction(2451545.0, &bad, 1.0).unwrap_err().message, fx["errors"]["nextConjunction"].as_str().unwrap());
}
