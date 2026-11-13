//! eclipse_geom.rs against the TypeScript implementation (scripts/rust-fixtures/eclipse_geom.ts).

mod common;

use std::rc::Rc;

use common::{assert_all_close, assert_close, load, num, nums};
use open_ephemeris::eclipse_geom::*;
use open_ephemeris::engine::{self, astronomy::AstronomyEngine};
use open_ephemeris::math::{scale, Vec3, DEG};
use open_ephemeris::ErrorKind;
use serde_json::Value;

/// Positions come from calc (long sin/cos chains), then a cubic interpolation.
const TOL: f64 = 1e-9;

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

/// Lengths in km and angles in degrees, compared relative to their size.
#[track_caller]
fn close_rel(got: &[f64], want: &[f64], scale: f64, what: &str) {
    assert_eq!(got.len(), want.len(), "{what}: length");
    for (i, (g, w)) in got.iter().zip(want).enumerate() {
        assert!(
            (g - w).abs() <= TOL * scale.max(w.abs()) || (g.is_nan() && w.is_nan()),
            "{what}[{i}]: got {g:e}, want {w:e}, diff {:e}", (g - w).abs()
        );
    }
}

fn shadow_list(sh: &Shadow) -> Vec<f64> {
    let mut v = Vec::new();
    v.extend(sh.u);
    v.extend(sh.m);
    v.push(sh.x);
    v.extend(sh.p);
    v.extend([sh.rho, sh.d, sh.r_t]);
    v
}

fn check_case(c: &Value, targets: &[Target], what: &str) {
    let tt = num(&c["tt"]);
    let ti = c["ti"].as_u64().unwrap() as usize;
    let tgt = &targets[ti];
    let what = format!("{what} tt={tt} target={ti}");

    let b = bodies(tt, tgt).unwrap();
    let want = nums(&c["bodies"]);
    // The Moon is 4e5 km away: 1e-9 relative is under a millimetre.
    close_rel(&b.m, &want[..3], 4e5, &format!("{what} bodies.m"));
    let far = want[3..].iter().fold(0.0_f64, |a, x| a.max(x.abs()));
    close_rel(&b.t, &want[3..], far, &format!("{what} bodies.t"));

    let sh = shadow(tt, tgt).unwrap();
    let got = shadow_list(&sh);
    let want = nums(&c["shadow"]);
    close_rel(&got[..3], &want[..3], 1.0, &format!("{what} shadow.u"));
    close_rel(&got[3..7], &want[3..7], 4e5, &format!("{what} shadow.m, x"));
    close_rel(&got[7..11], &want[7..11], 4e5, &format!("{what} shadow.p, rho"));
    assert_close(got[11], want[11], TOL, &format!("{what} shadow.d"));
    assert_eq!(got[12], want[12], "{what} shadow.r_t");

    let radii = [umbra_r(&sh, sh.x), umbra_r(&sh, 0.37 * sh.x), penumbra_r(&sh, sh.x), penumbra_r(&sh, -1000.0)];
    close_rel(&radii, &nums(&c["radii"]), 1e3, &format!("{what} radii"));

    let hit = axis_hit(&sh);
    let q = match (&hit, c["hit"].is_null()) {
        (None, true) => scale(sh.p, EARTH_A / sh.rho),
        (Some(h), false) => {
            close_rel(&[h.q[0], h.q[1], h.q[2], h.s], &nums(&c["hit"]), 4e5, &format!("{what} hit"));
            h.q
        }
        _ => panic!("{what}: axis_hit is {hit:?}, want {}", c["hit"]),
    };
    close_rel(&[core_shadow(&sh)], &[num(&c["core"])], 1e3, &format!("{what} core"));
    assert_all_close(&surface_lon_lat(tt, q), &nums(&c["lonlat"]), TOL, &format!("{what} lonlat"));
    assert_close(gast_tt(tt), num(&c["gast"]), 1e-10, &format!("{what} gast"));

    for v in c["views"].as_array().unwrap() {
        let geo = nums(&v["geo"]);
        let what = format!("{what} geo={geo:?}");
        let lv = local_view(tt, &geo, tgt).unwrap();
        let want = nums(&v["v"]);
        close_rel(&lv.m, &want[..3], 4e5, &format!("{what} view.m"));
        close_rel(&lv.t, &want[3..6], far, &format!("{what} view.t"));
        assert_all_close(&[lv.rm, lv.rt, lv.sep], &want[6..], TOL, &format!("{what} view angles"));
        let az_t = az_alt(tt, &geo, lv.t);
        let az_m = az_alt(tt, &geo, lv.m);
        assert_all_close(&[az_t[0], az_t[1], az_m[0], az_m[1]], &nums(&v["azalt"]), TOL, &format!("{what} azalt"));
        close_rel(&observer_vec(tt, &geo), &nums(&v["obs"]), 6.4e3, &format!("{what} observer"));
    }
}

#[test]
fn constants_match() {
    let fx = load("eclipse_geom");
    let c = &fx["constants"];
    assert_eq!(R_SUN, num(&c["R_SUN"]));
    assert_eq!(R_MOON, num(&c["R_MOON"]));
    assert_eq!(EARTH_A, num(&c["EARTH_A"]));
    assert_eq!(EARTH_F, num(&c["EARTH_F"]));
    let sun = target(&c["SUN_TARGET"]);
    assert_eq!((SUN_TARGET.ipl, SUN_TARGET.star, SUN_TARGET.radius), (sun.ipl, sun.star, sun.radius));
    assert!(SUN_TARGET.star_dir.is_none());
    for r in fx["radius"].as_array().unwrap() {
        let want = if r[1].is_null() { None } else { Some(num(&r[1])) };
        assert_eq!(planet_radius(r[0].as_i64().unwrap() as i32), want, "planet_radius({})", r[0]);
    }
}

#[test]
fn geometry_matches() {
    let fx = load("eclipse_geom");
    let targets: Vec<Target> = fx["targets"].as_array().unwrap().iter().map(target).collect();
    let cases = fx["cases"].as_array().unwrap();
    assert!(cases.len() > 100);
    // At least one case of each kind, or the fixture does not test what it says.
    assert!(cases.iter().any(|c| c["hit"].is_null()) && cases.iter().any(|c| !c["hit"].is_null()));
    for c in cases {
        check_case(c, &targets, "cases");
    }
    for c in fx["all"].as_array().unwrap() {
        check_case(c, &targets, "all");
    }
}

#[test]
fn surface_lon_lat_matches() {
    for r in load("eclipse_geom")["lonlat"].as_array().unwrap() {
        let r = nums(r);
        assert_all_close(&surface_lon_lat(r[0], [r[1], r[2], r[3]]), &r[4..], TOL, &format!("surface_lon_lat{:?}", &r[..4]));
    }
}

#[test]
fn covered_fraction_matches() {
    let fx = load("eclipse_geom");
    let rows = fx["covered"].as_array().unwrap();
    assert!(rows.len() > 100);
    for r in rows {
        let r = nums(r);
        assert_close(covered_fraction(r[0], r[1], r[2]), r[3], 1e-12, &format!("covered_fraction{:?}", &r[..3]));
    }
}

#[test]
fn unsupported_body_is_an_error() {
    let fx = load("eclipse_geom");
    let bad = Target { ipl: 15, star: None, radius: 0.0, star_dir: None };
    let e = bodies(2451545.0, &bad).unwrap_err();
    assert_eq!(e.kind, ErrorKind::Calc);
    assert_eq!(e.message, fx["errors"]["bodies"].as_str().unwrap());
    assert_eq!(shadow(2451545.0, &bad).unwrap_err().message, fx["errors"]["shadow"].as_str().unwrap());
    assert_eq!(local_view(2451545.0, &[0.0, 0.0, 0.0], &bad).unwrap_err().message, fx["errors"]["localView"].as_str().unwrap());
    // A star direction that fails is passed on as it is.
    let failing = Target { ipl: -1, star: Some("Bad".into()), radius: 0.0, star_dir: Some(Rc::new(|_| Err(open_ephemeris::Error::other("no star")))) };
    assert_eq!(bodies(2451545.0, &failing).unwrap_err().message, "no star");
}

#[test]
fn cache_does_not_change_results() {
    let fx = load("eclipse_geom");
    let tgt = target(&fx["targets"][3]);
    let rows: Vec<Vec<f64>> = fx["cache"].as_array().unwrap().iter().map(nums).collect();
    let check = |what: &str| {
        for r in &rows {
            let b = bodies(r[0], &tgt).unwrap();
            close_rel(&b.m, &r[1..4], 4e5, &format!("{what} m"));
            close_rel(&b.t, &r[4..7], 1e8, &format!("{what} t"));
        }
    };
    check("first");
    let before = bodies(rows[0][0], &tgt).unwrap();
    check("cached");
    clear_eclipse_cache();
    check("after clear");
    assert_eq!(bodies(rows[0][0], &tgt).unwrap(), before, "same bits after clear");
    // Go past the 20000 node limit: each call below adds 8 new nodes.
    for i in 0..2600 {
        bodies(2460000.0 + i as f64 * 0.125 + 0.01, &tgt).unwrap();
    }
    check("after overflow");
    assert_eq!(bodies(rows[0][0], &tgt).unwrap(), before, "same bits after overflow");
    // A new engine empties the cache.
    engine::set_engine(Rc::new(AstronomyEngine::new()));
    check("after set_engine");
    assert_eq!(bodies(rows[0][0], &tgt).unwrap(), before, "same bits after set_engine");
}

/// Two stars with different names keep separate cache entries, and a star
/// does not share entries with a planet of the same number.
#[test]
fn cache_keys_tell_targets_apart() {
    let tt = 2451545.3;
    let a = Target { ipl: -1, star: Some("A".into()), radius: 0.0, star_dir: Some(Rc::new(|_| Ok([1.0, 0.0, 0.0]))) };
    let b = Target { ipl: -1, star: Some("B".into()), radius: 0.0, star_dir: Some(Rc::new(|_| Ok([0.0, 1.0, 0.0]))) };
    let ta = bodies(tt, &a).unwrap().t;
    let tb = bodies(tt, &b).unwrap().t;
    assert!((ta[0] - 1e15).abs() < 1.0 && ta[1] == 0.0, "{ta:?}");
    assert!((tb[1] - 1e15).abs() < 1.0 && tb[0] == 0.0, "{tb:?}");
    // The Moon is the same for both.
    assert_eq!(bodies(tt, &a).unwrap().m, bodies(tt, &b).unwrap().m);
    // No name and an empty name are the same key, as in TypeScript (`star ?? ''`).
    let mars = Target { ipl: 4, star: None, radius: 3389.5, star_dir: None };
    let mars_empty = Target { star: Some(String::new()), ..mars.clone() };
    assert_eq!(bodies(tt, &mars).unwrap(), bodies(tt, &mars_empty).unwrap());
}
