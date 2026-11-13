//! eclipse_global.rs against the TypeScript implementation (scripts/rust-fixtures/eclipse_global.ts).

mod common;

use std::rc::Rc;

use common::{load, num, nums};
use open_ephemeris::eclipse_geom::{bodies, StarDir, Target, R_MOON};
use open_ephemeris::eclipse_global::*;
use open_ephemeris::eclipse_search::geo_sep;
use open_ephemeris::math::{norm, Vec3, DEG};
use open_ephemeris::ErrorKind;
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

/// The time of greatest eclipse is looser: 3e-7 days (26 ms).
///
/// It is the minimum of (separation - radii), found by golden section down to
/// 1e-9 days. But the separation comes from an acos of a value close to 1, so
/// it carries rounding noise of about 1e-14 rad, and near the minimum the
/// function changes by less than that over 1e-7 days. The search then follows
/// the noise. A last-bit difference in sin or cos between V8 and Rust changes
/// the noise, and the result moves by up to 1e-7 days. The TypeScript code
/// moves by as much when the search starts from a slightly different time.
/// The contact times do not have this problem: they are roots, not minima.
const MAX_TOL: f64 = 3e-7;

/// The function `greatest_eclipse` minimizes, in radians.
fn objective(t: f64, tgt: &Target) -> f64 {
    let b = bodies(t, tgt).unwrap();
    let rm = (R_MOON / norm(b.m)).asin();
    let rt = if tgt.radius > 0.0 { (tgt.radius / norm(b.t)).min(1.0).asin() } else { 0.0 };
    geo_sep(t, tgt).unwrap() * DEG - rm - rt
}

/// The time of greatest eclipse: close in time, and as good a minimum.
#[track_caller]
fn assert_max(got: f64, want: f64, tgt: &Target, what: &str) {
    assert!((got - want).abs() <= MAX_TOL, "{what}: got {got}, want {want}, diff {:e} days", (got - want).abs());
    let (fg, fw) = (objective(got, tgt), objective(want, tgt));
    assert!((fg - fw).abs() <= 1e-12, "{what}: separation at the minimum is {fg:e}, want {fw:e}");
}

/// Absolute comparison in days.
#[track_caller]
fn assert_jd(got: f64, want: f64, what: &str) {
    assert!((got - want).abs() <= JD_TOL, "{what}: got {got}, want {want}, diff {:e} days", (got - want).abs());
}

/// Compare a result with `{type, ttMax, times}` or null from the fixture.
#[track_caller]
fn check(got: Option<GlobalEclipse>, want: &Value, tgt: &Target, what: &str) {
    if want.is_null() {
        assert!(got.is_none(), "{what}: got {got:?}, want none");
        return;
    }
    let got = got.unwrap_or_else(|| panic!("{what}: got none, want {want}"));
    assert_eq!(got.kind as i64, want["type"].as_i64().unwrap(), "{what}: type");
    assert_max(got.tt_max, num(&want["ttMax"]), tgt, &format!("{what}: tt_max"));
    let times = nums(&want["times"]);
    assert_eq!(got.times.len(), times.len(), "{what}: number of times");
    for (i, (g, w)) in got.times.iter().zip(&times).enumerate() {
        // An empty slot is exactly 0 on both sides.
        assert_eq!(*g == 0.0, *w == 0.0, "{what}: times[{i}] got {g}, want {w}");
        // Slot 0 is the maximum again, in UT.
        if i == 0 {
            assert!((g - w).abs() <= MAX_TOL, "{what}: times[0] got {g}, want {w}, diff {:e} days", (g - w).abs());
        } else {
            assert_jd(*g, *w, &format!("{what}: times[{i}]"));
        }
    }
}

#[test]
fn constants_match() {
    let fx = load("eclipse_global");
    let want = |k: &str| fx["ECL"][k].as_i64().unwrap() as i32;
    assert_eq!(fx["ECL"].as_object().unwrap().len(), 15);
    assert_eq!(ecl::CENTRAL, want("CENTRAL"));
    assert_eq!(ecl::NONCENTRAL, want("NONCENTRAL"));
    assert_eq!(ecl::TOTAL, want("TOTAL"));
    assert_eq!(ecl::ANNULAR, want("ANNULAR"));
    assert_eq!(ecl::PARTIAL, want("PARTIAL"));
    assert_eq!(ecl::ANNULAR_TOTAL, want("ANNULAR_TOTAL"));
    assert_eq!(ecl::PENUMBRAL, want("PENUMBRAL"));
    assert_eq!(ecl::VISIBLE, want("VISIBLE"));
    assert_eq!(ecl::MAX_VISIBLE, want("MAX_VISIBLE"));
    assert_eq!(ecl::C1, want("C1"));
    assert_eq!(ecl::C2, want("C2"));
    assert_eq!(ecl::C3, want("C3"));
    assert_eq!(ecl::C4, want("C4"));
    assert_eq!(ecl::PENUMBBEG, want("PENUMBBEG"));
    assert_eq!(ecl::PENUMBEND, want("PENUMBEND"));
    assert_eq!(GREATEST_SPAN, 0.3);
}

#[test]
fn gaps_match() {
    let fx = load("eclipse_global");
    let tg = targets(&fx);
    let rows = fx["gaps"].as_array().unwrap();
    assert!(rows.len() >= 100);
    for r in rows {
        let r = nums(r);
        let tgt = &tg[r[1] as usize];
        let got = [
            penumbra_gap(r[0], tgt).unwrap(), umbra_gap(r[0], tgt).unwrap(),
            center_gap(r[0], tgt).unwrap(), core_sign(r[0], tgt).unwrap(),
        ];
        for (i, name) in ["penumbra_gap", "umbra_gap", "center_gap", "core_sign"].iter().enumerate() {
            // Kilometres. These are differences of lengths of the size of the
            // Moon's distance (4e5 km), so 1e-9 relative is 4e-4 km.
            let (g, w) = (got[i], r[2 + i]);
            assert!((g - w).abs() <= 1e-9 * w.abs().max(4e5), "{name} tt={} target={}: got {g}, want {w}", r[0], r[1]);
        }
    }
}

#[test]
fn named_eclipses_match() {
    let fx = load("eclipse_global");
    let sun = &targets(&fx)[0];
    for c in fx["named"].as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        let tc = num(&c["tc"]);
        let want = nums(&c["greatest"]);
        assert_max(greatest_eclipse(tc, sun, GREATEST_SPAN).unwrap(), want[0], sun, &format!("{name}: greatest"));
        assert_max(greatest_eclipse(tc, sun, 0.1).unwrap(), want[1], sun, &format!("{name}: greatest, span 0.1"));
        assert_max(greatest_eclipse(tc + 0.05, sun, 0.5).unwrap(), want[2], sun, &format!("{name}: greatest, span 0.5"));
        check(global_eclipse(tc, sun, true).unwrap(), &c["full"], sun, &format!("{name}: full"));
        check(global_eclipse(tc, sun, false).unwrap(), &c["short"], sun, &format!("{name}: short"));
    }
}

#[test]
fn chains_match() {
    let fx = load("eclipse_global");
    let tg = targets(&fx);
    let (mut events, mut none) = (0, 0);
    for c in fx["chains"].as_array().unwrap() {
        let ti = c["ti"].as_u64().unwrap() as usize;
        let full = c["full"].as_bool().unwrap();
        for e in c["out"].as_array().unwrap() {
            let tc = num(&e["tc"]);
            if e["g"].is_null() { none += 1 } else { events += 1 }
            check(global_eclipse(tc, &tg[ti], full).unwrap(), &e["g"], &tg[ti], &format!("target={ti} tc={tc} full={full}"));
        }
    }
    assert!(events > 100 && none > 100, "{events} events, {none} without");
}

#[test]
fn unsupported_body_is_an_error() {
    let fx = load("eclipse_global");
    let bad = Target { ipl: 15, star: None, radius: 0.0, star_dir: None };
    let e = global_eclipse(2451545.0, &bad, true).unwrap_err();
    assert_eq!(e.kind, ErrorKind::Calc);
    assert_eq!(e.message, fx["errors"]["globalEclipse"].as_str().unwrap());
    assert_eq!(penumbra_gap(2451545.0, &bad).unwrap_err().message, fx["errors"]["penumbraGap"].as_str().unwrap());
    assert_eq!(greatest_eclipse(2451545.0, &bad, GREATEST_SPAN).unwrap_err().message, fx["errors"]["greatestEclipse"].as_str().unwrap());
}
