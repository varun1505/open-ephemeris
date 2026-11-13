//! eclipse_local.rs against the TypeScript implementation (scripts/rust-fixtures/eclipse_local.ts).

mod common;

use std::rc::Rc;

use common::{assert_close, load, num, nums};
use open_ephemeris::eclipse_geom::{local_view, StarDir, Target};
use open_ephemeris::eclipse_local::*;
use open_ephemeris::math::{Vec3, DEG};
use open_ephemeris::state;
use open_ephemeris::{Error, ErrorKind, Result};
use serde_json::Value;

const TOL: f64 = 1e-9;
/// Contact, rising and setting times: absolute, in days. They are roots found
/// to 1e-9 days from brackets that start at the local maximum (see MAX_TOL),
/// so two runs can end one step of the root finder apart.
const JD_TOL: f64 = 2e-9;
/// The local maximum is a minimum of (separation - Moon radius). As for the
/// global maximum (tests/eclipse_global.rs), the separation comes from an acos
/// near 1 and is flat to rounding noise over about 1e-7 days.
const MAX_TOL: f64 = 3e-7;

fn setup() {
    state::reset_state();
    state::update(|s| s.ephe_path = String::new());
}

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
fn assert_jd(got: f64, want: f64, tol: f64, what: &str) {
    if want.is_nan() || got.is_nan() {
        assert!(got.is_nan() && want.is_nan(), "{what}: got {got}, want {want}");
        return;
    }
    assert!((got - want).abs() <= tol, "{what}: got {got}, want {want}, diff {:e} days", (got - want).abs());
}

/// How far the separation (degrees) may differ.
///
/// The separation is acos(c), with c the cosine of the angle between two
/// directions. A rounding error of a few 1e-16 in c becomes an error of
/// (that / sin(sep)) in the angle. On the centre line of an eclipse sep is
/// almost 0, c is almost 1, and the angle can only take steps of about 1.5e-8
/// rad (8.5e-7 degrees): the next double below 1 is 1 - 1.1e-16. The
/// TypeScript code has the same steps; a last-bit difference picks another one.
fn sep_tol(want_sep: f64) -> f64 {
    let s = (want_sep * DEG).sin().abs();
    let rad = if s > 3e-8 { 4.0 * f64::EPSILON / s } else { 3e-8 };
    TOL + rad / DEG
}

/// `rt` is the angular radius of the target in degrees (0 for a point).
#[track_caller]
fn check_attr(got: &LocalAttr, want: &Value, rt: f64, what: &str) {
    assert_eq!(got.kind as i64, want["type"].as_i64().unwrap(), "{what}: type");
    assert_eq!(got.visible, want["visible"].as_bool().unwrap(), "{what}: visible");
    let w = nums(&want["attr"]);
    assert_eq!(w.len(), 9);
    let ds = sep_tol(w[7]);
    for i in 0..9 {
        let (g, x) = (got.attr[i], w[i]);
        let tol = match i {
            // Covered diameter, covered area and magnitude: the separation divided by the target's size.
            0 | 2 | 8 if rt > 0.0 => TOL + 2.0 * ds / rt,
            // The core shadow diameter in km: a small difference of lengths of the size of the Moon's distance.
            3 => 1e-9 * 4e5,
            7 => ds,
            _ => TOL * x.abs().max(1.0),
        };
        assert!((g - x).abs() <= tol, "{what}: attr[{i}] got {g}, want {x}, diff {:e}, allowed {tol:e}", (g - x).abs());
    }
}

#[test]
fn local_circumstances_match() {
    setup();
    let fx = load("eclipse_local");
    let tg = targets(&fx);
    let cases = fx["local"].as_array().unwrap();
    let (mut none, mut some, mut rs) = (0, 0, 0);
    for c in cases {
        let ti = c["ti"].as_u64().unwrap() as usize;
        let tgt = &tg[ti];
        let geo = nums(&c["geo"]);
        let tt_max = num(&c["ttMax"]);
        let what = format!("target={ti} ttMax={tt_max} geo={geo:?}");

        let le = local_eclipse(tt_max, &geo, tgt).unwrap();
        match (&le, c["le"].is_null()) {
            (None, true) => none += 1,
            (Some(le), false) => {
                some += 1;
                let w = nums(&c["le"]);
                assert_eq!(le.kind as f64, w[0], "{what}: local type");
                assert_jd(le.t_max, w[1], MAX_TOL, &format!("{what}: t_max"));
                for (i, got) in [le.c1, le.c2, le.c3, le.c4].iter().enumerate() {
                    assert_jd(*got, w[2 + i], JD_TOL, &format!("{what}: contact {}", i + 1));
                }
            }
            _ => panic!("{what}: local_eclipse is {le:?}, want {}", c["le"]),
        }

        for (a, up) in c["attrs"].as_array().unwrap().iter().zip(c["sunUp"].as_array().unwrap()) {
            let tt = num(&a["tt"]);
            let rt = local_view(tt, &geo, tgt).unwrap().rt;
            check_attr(&local_attributes(tt, &geo, tgt).unwrap(), a, rt, &format!("{what} tt={tt}"));
            assert_eq!(sun_up(tt, &geo).unwrap(), up.as_bool().unwrap(), "{what} tt={tt}: sun_up");
        }

        let r = &c["rs"];
        if !r.is_null() {
            rs += 1;
            let (t0, t1) = (num(&r["t0"]), num(&r["t1"]));
            let sun = nums(&r["sun"]);
            let star = nums(&r["tgt"]);
            let spans = [(t0, t1, true), (t0, t1, false), (t0 - 0.4, t1 + 0.4, true), (t0 - 0.4, t1 + 0.4, false)];
            for (i, (a, b, rising)) in spans.into_iter().enumerate() {
                assert_jd(sun_rise_set_between(a, b, &geo, rising).unwrap(), sun[i], JD_TOL, &format!("{what}: sun rise/set {i}"));
            }
            let spans = [(t0, t1, true), (t0, t1, false), (t0 - 0.5, t1 + 0.5, true), (t0 - 0.5, t1 + 0.5, false)];
            for (i, (a, b, rising)) in spans.into_iter().enumerate() {
                assert_jd(target_rise_set_between(a, b, &geo, tgt, rising).unwrap(), star[i], JD_TOL, &format!("{what}: target rise/set {i}"));
            }
        }
    }
    assert!(none >= 10 && some >= 80 && rs >= 40, "{none} without, {some} with, {rs} rise/set");
}

#[test]
fn instant_type_matches() {
    setup();
    let fx = load("eclipse_local");
    let tg = targets(&fx);
    let rows = fx["instant"].as_array().unwrap();
    assert!(rows.len() >= 80);
    for r in rows {
        let r = nums(r);
        assert_eq!(instant_type(r[0], &tg[r[1] as usize]).unwrap() as f64, r[2], "instant_type tt={} target={}", r[0], r[1]);
    }
}

#[test]
fn apparent_alt_matches() {
    for r in load("eclipse_local")["apparent"].as_array().unwrap() {
        let r = nums(r);
        assert_close(apparent_alt(r[0], r[1]), r[2], 1e-12, &format!("apparent_alt({}, {})", r[0], r[1]));
    }
}

#[test]
fn rise_set_between_matches() {
    setup();
    let fx = load("eclipse_local");
    let t_ref = num(&fx["T0"]);
    let rows = fx["riseSet"].as_array().unwrap();
    assert_eq!(rows.len(), 30);
    for c in rows {
        let i = c["in"].as_array().unwrap();
        let (t0, t1, geo) = (num(&i[0]), num(&i[1]), nums(&i[2]));
        let (ipl, star, rising, limb) = (i[3].as_i64().unwrap() as i32, i[4].as_str(), i[5].as_bool().unwrap(), i[6].as_i64().unwrap());
        let f = move |t: f64| -> Result<f64> {
            match limb {
                0 => Ok(((t - t_ref - 0.123) * std::f64::consts::PI / 0.277).sin()),
                1 => Ok(-1.0),
                _ => Err(Error::other("limb failed")),
            }
        };
        let got = rise_set_between(t0, t1, &geo, ipl, star, rising, &f);
        let what = format!("rise_set_between{:?}", c["in"]);
        match c["out"].get("throws") {
            Some(msg) => assert_eq!(got.expect_err(&what).message, msg.as_str().unwrap(), "{what}"),
            None => assert_jd(got.unwrap(), num(&c["out"]), JD_TOL, &what),
        }
    }
    // rise_trans leaves the observer place set to the last place used.
    let topo = state::topo().expect("topo is set");
    assert_eq!([topo.lon, topo.lat, topo.alt], [num(&fx["topoAfter"]["lon"]), num(&fx["topoAfter"]["lat"]), num(&fx["topoAfter"]["alt"])]);
}

#[test]
fn errors_and_odd_inputs_match() {
    setup();
    let fx = load("eclipse_local");
    let t0 = num(&fx["T0"]);
    let bad = Target { ipl: 15, star: None, radius: 0.0, star_dir: None };
    let msg = |k: &str| fx["errors"][k]["throws"].as_str().unwrap().to_string();
    let e = instant_type(t0, &bad).unwrap_err();
    assert_eq!(e.kind, ErrorKind::Calc);
    assert_eq!(e.message, msg("instantType"));
    assert_eq!(local_attributes(t0, &[0.0, 0.0, 0.0], &bad).unwrap_err().message, msg("localAttributes"));
    assert_eq!(local_eclipse(t0, &[0.0, 0.0, 0.0], &bad).unwrap_err().message, msg("localEclipse"));
    let bad_sun = Target { ipl: 15, star: None, radius: 696000.0, star_dir: None };
    assert_eq!(target_rise_set_between(t0, t0 + 1.0, &[25.0, 78.2, 0.0], &bad_sun, true).unwrap_err().message, msg("targetRiseSetBetween"));
    let odd: Vec<bool> = fx["sunUpOdd"].as_array().unwrap().iter().map(|v| v.as_bool().unwrap()).collect();
    assert_eq!(vec![sun_up(f64::NAN, &[0.0, 0.0, 0.0]).unwrap(), sun_up(f64::INFINITY, &[0.0, 0.0, 0.0]).unwrap()], odd);
}
