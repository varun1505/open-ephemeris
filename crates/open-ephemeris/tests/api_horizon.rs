mod common;
use common::*;
use open_ephemeris::api_horizon::{self as api, FixStar, FixStarMag};
use open_ephemeris::state::{self, SiderealSettings, Topo};
use open_ephemeris::Result;
use serde_json::Value;

/// Positions go through sin/cos chains.
const TOL: f64 = 1e-9;
/// Absolute tolerance on an event time, in days. See tests/horizon_rise.rs.
const TOL_DAYS: f64 = 2e-9;

fn setup() {
    state::reset_state();
    state::update(|s| s.ephe_path = String::new());
}

fn set_stars_state() {
    state::update(|s| {
        s.topo = Some(Topo { lon: 73.86, lat: 18.52, alt: 560.0 });
        s.sid = SiderealSettings { mode: 1, bits: 0, t0: 0.0, ayan_t0: 0.0 };
    });
}

/// Longitudes near 0 and 360 are the same angle.
#[track_caller]
fn assert_angle(got: f64, want: f64, tol: f64, what: &str) {
    let d = (got - want).abs();
    if d.min((d - 360.0).abs()) <= tol * 360.0 { return; }
    assert_close(got, want, tol, what);
}

#[test]
fn azalt_and_refraction_match_typescript() {
    let fx = load("api_horizon");
    setup();
    for c in fx["azalt"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let want = nums(&c["out"]);
        let got = api::azalt(i[0], i[1] as i32, [i[2], i[3], i[4]], i[5], i[6], [i[7], i[8], i[9]]);
        assert_angle(got[0], want[0], 1e-10, &format!("azalt {i:?} az"));
        assert_all_close(&got[1..], &want[1..], TOL, &format!("azalt {i:?}"));
    }
    for c in fx["azalt_rev"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let want = nums(&c["out"]);
        let got = api::azalt_rev(i[0], i[1] as i32, [i[2], i[3], i[4]], [i[5], i[6]]);
        assert_angle(got[0], want[0], 1e-10, &format!("azalt_rev {i:?} lon"));
        assert_close(got[1], want[1], TOL, &format!("azalt_rev {i:?} lat"));
    }
    for row in fx["refrac"].as_array().unwrap() {
        let r = nums(row);
        assert_close(api::refrac(r[0], r[1], r[2], r[3] as i32), r[4], 1e-12, &format!("refrac {r:?}"));
    }
    for row in fx["refrac_extended"].as_array().unwrap() {
        let r = nums(row);
        let got = api::refrac_extended(r[0], r[1], r[2], r[3], r[4], r[5] as i32);
        assert_close(got.data, r[6], 1e-12, &format!("refrac_extended {r:?}"));
        assert_all_close(&got.extended, &r[7..11], 1e-12, &format!("refrac_extended {r:?}"));
    }
}

#[track_caller]
fn check_rise(cases: &Value) {
    for c in cases.as_array().unwrap() {
        let i = c["in"].as_array().unwrap();
        let n = |k: usize| num(&i[k]);
        let what = format!("rise_trans {}", c["in"]);
        let (ut, ipl, star, eph, rsmi, geo) = (n(0), n(1) as i32, i[2].as_str(), n(3) as i32, n(4) as i32, [n(5), n(6), n(7)]);
        state::update(|s| s.topo = None);
        let got = if i[10].is_null() {
            api::rise_trans(ut, ipl, star, eph, rsmi, geo, n(8), n(9))
        } else {
            api::rise_trans_true_hor(ut, ipl, star, eph, rsmi, geo, n(8), n(9), n(10))
        };
        let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
        let want = &c["out"];
        assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
        assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
        let w = num(&want["data"]);
        assert!((got.data - w).abs() <= TOL_DAYS, "{what}: got {}, want {w}", got.data);
        assert_eq!(state::topo().is_some(), !c["topo"].is_null(), "{what}: topo");
    }
}

#[test]
fn rise_trans_matches_typescript() {
    let fx = load("api_horizon");
    setup();
    check_rise(&fx["rise"]);
}

#[track_caller]
fn check_pos(got: Result<FixStar>, want: &Value, what: &str) {
    if let Some(msg) = want.get("throws") {
        let e = got.expect_err(what);
        assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text");
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    assert_eq!(got.name, want["name"].as_str().unwrap(), "{what}: name");
    let data = nums(&want["data"]);
    // A star is 1e5 to 1e9 AU away, and speeds are differences of two
    // positions 0.002 days apart: see tests/stars.rs.
    let far = data[..3].iter().fold(0.0f64, |m, x| m.max(x.abs())) * 1e-12;
    for i in 0..6 {
        let what = format!("{what}: data[{i}]");
        if i >= 3 {
            if (got.data[i] - data[i]).abs() <= far { continue; }
            assert_close(got.data[i], data[i], TOL * 1000.0, &what);
        } else {
            assert_close(got.data[i], data[i], TOL, &what);
        }
    }
}

#[track_caller]
fn check_mag(got: FixStarMag, want: &Value, what: &str) {
    assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    assert_eq!(got.name, want["name"].as_str().unwrap(), "{what}: name");
    assert_close(got.data, num(&want["data"]), 0.0, what);
}

fn call(fun: &str, name: &str, jd: f64, fl: i32) -> Result<FixStar> {
    match fun {
        "fixstar" => api::fixstar(name, jd, fl),
        "fixstar_ut" => api::fixstar_ut(name, jd, fl),
        "fixstar2" => api::fixstar2(name, jd, fl),
        "fixstar2_ut" => api::fixstar2_ut(name, jd, fl),
        _ => panic!("unknown function {fun}"),
    }
}

#[track_caller]
fn check_pos_cases(cases: &Value, tag: &str) {
    for c in cases.as_array().unwrap() {
        let fun = c["fn"].as_str().unwrap();
        let (name, jd, fl) = (c["in"][0].as_str().unwrap(), num(&c["in"][1]), c["in"][2].as_i64().unwrap() as i32);
        check_pos(call(fun, name, jd, fl), &c["out"], &format!("{tag} {fun}({name:?}, {jd}, {fl})"));
    }
}

#[track_caller]
fn check_star_cases(group: &Value, tag: &str) {
    check_pos_cases(&group["pos"], tag);
    for c in group["mag"].as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        check_mag(api::fixstar_mag(name), &c["v1"], &format!("{tag} fixstar_mag({name:?})"));
        check_mag(api::fixstar2_mag(name), &c["v2"], &format!("{tag} fixstar2_mag({name:?})"));
    }
}

#[test]
fn fixed_stars_builtin_catalogue() {
    let fx = load("api_horizon");
    setup();
    set_stars_state();
    check_star_cases(&fx["builtin"], "builtin");

    // Without set_topo a topocentric request fails; an unknown star fails first.
    state::update(|s| s.topo = None);
    check_pos_cases(&fx["noTopo"], "noTopo");
    // A sidereal mode with no ayanamsa: the error is returned as Err.
    state::update(|s| s.sid.mode = 99);
    check_pos_cases(&fx["badMode"], "badMode");
}

#[test]
fn fixed_stars_user_file() {
    let fx = load("api_horizon");
    setup();
    set_stars_state();
    let dir = std::env::temp_dir().join(format!("open-ephemeris-rust-api-horizon-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let bytes: Vec<u8> = fx["fileText"].as_str().unwrap().chars().map(|c| u8::try_from(c as u32).unwrap()).collect();
    std::fs::write(dir.join("sefstars.txt"), bytes).unwrap();
    state::update(|s| s.ephe_path = format!("{}/", dir.to_str().unwrap()));
    let result = std::panic::catch_unwind(|| {
        check_star_cases(&fx["file"], "file");
        check_rise(&fx["fileRise"]);
    });
    let _ = std::fs::remove_dir_all(&dir);
    if let Err(e) = result { std::panic::resume_unwind(e); }
}
