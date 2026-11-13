mod common;
use common::*;
use open_ephemeris::heliacal::{self as h, hel, Ctx, Target, TargetKind};
use open_ephemeris::heliacal_vis::{Atmosphere, Observer};
use open_ephemeris::state::{self, Topo};
use serde_json::Value;

/// Angles and magnitudes go through sin/cos chains and a few powers.
const TOL: f64 = 1e-9;
/// Absolute tolerance, in days, for the times of a visibility window.
///
/// The time of best visibility comes from a golden-section search for the
/// top of a nearly flat curve. Near the top, two samples differ by less than
/// the rounding noise of the curve, so the search can take another branch
/// and end about 1e-8 days away. The start and the end are then found by
/// stepping out from that time and bisecting to 1e-6 days; the bisection
/// grid moves with its starting point. 1e-6 days is 0.09 seconds.
const TOL_WINDOW: f64 = 1e-6;
/// Absolute tolerance, in days, for a time that comes from a fixed bisection grid.
const TOL_DAYS: f64 = 2e-9;

fn setup() {
    state::reset_state();
    state::update(|s| s.ephe_path = String::new());
}

fn arr<const N: usize>(v: &Value) -> [f64; N] {
    let n = nums(v);
    assert_eq!(n.len(), N, "array length of {v}");
    std::array::from_fn(|i| n[i])
}

fn topo_of(v: &Value) -> Option<Topo> {
    if v.is_null() { return None; }
    Some(Topo { lon: num(&v["lon"]), lat: num(&v["lat"]), alt: num(&v["alt"]) })
}

#[track_caller]
fn assert_days(got: f64, want: f64, tol: f64, what: &str) {
    assert!((got - want).abs() <= tol, "{what}: got {got}, want {want}, diff {:e}", (got - want).abs());
}

#[test]
fn constants() {
    let fx = load("heliacal");
    let c = &fx["hel"];
    let got = [
        ("MORNING_FIRST", hel::MORNING_FIRST), ("EVENING_LAST", hel::EVENING_LAST), ("EVENING_FIRST", hel::EVENING_FIRST),
        ("MORNING_LAST", hel::MORNING_LAST), ("ACRONYCHAL_RISING", hel::ACRONYCHAL_RISING),
        ("ACRONYCHAL_SETTING", hel::ACRONYCHAL_SETTING), ("LONG_SEARCH", hel::LONG_SEARCH),
        ("HIGH_PRECISION", hel::HIGH_PRECISION), ("OPTICAL_PARAMS", hel::OPTICAL_PARAMS), ("NO_DETAILS", hel::NO_DETAILS),
        ("SEARCH_1_PERIOD", hel::SEARCH_1_PERIOD), ("VISLIM_DARK", hel::VISLIM_DARK), ("VISLIM_NOMOON", hel::VISLIM_NOMOON),
        ("VISLIM_PHOTOPIC", hel::VISLIM_PHOTOPIC), ("VISLIM_SCOTOPIC", hel::VISLIM_SCOTOPIC), ("AV", hel::AV),
    ];
    assert_eq!(got.len(), c.as_object().unwrap().len());
    for (name, value) in got {
        assert_eq!(value as i64, c[name].as_i64().unwrap(), "{name}");
    }
}

#[test]
fn vis_limit_mag_matches_typescript() {
    let fx = load("heliacal");
    setup();
    for c in fx["vis"].as_array().unwrap() {
        let i = &c["in"];
        let what = format!("vis_limit_mag {i}");
        let before = Topo { lon: 1.0, lat: 2.0, alt: 3.0 };
        state::update(|s| s.topo = Some(before));
        let got = h::vis_limit_mag(num(&i[0]), arr(&i[1]), arr(&i[2]), arr(&i[3]), i[4].as_str().unwrap(), i[5].as_i64().unwrap() as i32);
        let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
        let want = &c["out"];
        assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
        assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
        assert_all_close(&got.data, &nums(&want["data"]), TOL, &what);
        // The observer place is put back.
        assert_eq!(state::topo(), topo_of(&c["topo"]), "{what}: topo");
    }
}

#[test]
fn heliacal_pheno_ut_matches_typescript() {
    let fx = load("heliacal");
    setup();
    for c in fx["pheno"].as_array().unwrap() {
        let i = &c["in"];
        let what = format!("heliacal_pheno_ut {i}");
        state::update(|s| s.topo = None);
        let got = h::heliacal_pheno_ut(
            num(&i[0]), arr(&i[1]), arr(&i[2]), arr(&i[3]), i[4].as_str().unwrap(), i[5].as_i64().unwrap() as i32, i[6].as_i64().unwrap() as i32,
        );
        let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
        let want = &c["out"];
        assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
        assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
        let data = nums(&want["data"]);
        assert_eq!(data.len(), 30);
        for k in 0..30 {
            let w = format!("{what}: data[{k}]");
            match k {
                // Start, best time and end of the visibility window, and its length.
                12..=14 | 24 if data[12] < 9e7 => assert_days(got.data[k], data[k], TOL_WINDOW * if k == 24 { 2.0 } else { 1.0 }, &w),
                // Rise or set times from rise_trans, and their difference.
                21..=23 => assert_days(got.data[k], data[k], TOL_DAYS * 2.0, &w),
                _ => assert_close(got.data[k], data[k], TOL, &w),
            }
        }
        // rise_trans leaves the observer place set, as in the TypeScript code.
        assert_eq!(state::topo(), topo_of(&c["topo"]), "{what}: topo");
    }
}

#[test]
fn heliacal_ut_matches_typescript() {
    let fx = load("heliacal");
    setup();
    let mut worst = [0.0f64; 3];
    let mut found = 0;
    for c in fx["events"].as_array().unwrap() {
        let i = &c["in"];
        let what = format!("heliacal_ut {i}");
        state::update(|s| s.topo = None);
        let got = h::heliacal_ut(
            num(&i[0]), arr(&i[1]), arr(&i[2]), arr(&i[3]), i[4].as_str().unwrap(), i[5].as_i64().unwrap() as i32, i[6].as_i64().unwrap() as i32,
        );
        let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
        let want = &c["out"];
        assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
        assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
        let data = nums(&want["data"]);
        for k in 0..3 {
            assert_days(got.data[k], data[k], TOL_WINDOW, &format!("{what}: data[{k}]"));
            worst[k] = worst[k].max((got.data[k] - data[k]).abs());
        }
        if got.flag == 0 { found += 1; }
        assert_eq!(state::topo(), topo_of(&c["topo"]), "{what}: topo");
    }
    println!("{found} events found; largest differences in days: start {:e}, best {:e}, end {:e}", worst[0], worst[1], worst[2]);
}

fn kind_of(s: &str) -> TargetKind {
    match s {
        "sun" => TargetKind::Sun,
        "moon" => TargetKind::Moon,
        "inner" => TargetKind::Inner,
        "outer" => TargetKind::Outer,
        "star" => TargetKind::Star,
        _ => panic!("unknown kind {s}"),
    }
}

fn ctx_of(c: &Value, geo: [f64; 3], helflag: i32) -> Ctx {
    let ipl = c["ipl"].as_i64().unwrap() as i32;
    let star = c["star"].as_str().unwrap();
    let t = Target {
        ipl,
        star: star.to_string(),
        label: if star.is_empty() { ipl.to_string() } else { star.to_string() },
        kind: kind_of(c["kind"].as_str().unwrap()),
    };
    let atm = Atmosphere { press: 1013.25, temp: 15.0, rh: 40.0, vr: 0.25 };
    let obs = Observer { age: 36.0, snellen: 1.0, binocular: true, mag: 1.0, aperture: 0.0, trans: 1.0 };
    Ctx::new(geo, atm, obs, t, helflag)
}

const CAIRO: [f64; 3] = [31.25, 30.1, 20.0];

#[test]
fn pieces_match_typescript() {
    let fx = load("heliacal");
    setup();
    for c in fx["skyCases"].as_array().unwrap() {
        let ctx = ctx_of(c, CAIRO, 0);
        let before = Topo { lon: 1.0, lat: 2.0, alt: 3.0 };
        state::update(|s| s.topo = Some(before));
        let s = h::sky(num(&c["ut"]), ctx.geo, ctx.atm, &ctx.t, c["withLon"].as_bool().unwrap()).unwrap();
        let got = [s.alt_o, s.azi_o, s.app_alt_o, s.geo_alt_o, s.alt_s, s.azi_s, s.alt_m, s.azi_m, s.lon_o, s.lon_s];
        assert_all_close(&got, &nums(&c["out"]), TOL, &format!("sky {c}"));
        assert_eq!(state::topo(), Some(before), "sky leaves the observer place as it was");
    }
    for c in fx["visCases"].as_array().unwrap() {
        let ctx = ctx_of(c, CAIRO, c["fl"].as_i64().unwrap() as i32);
        let ut = num(&c["ut"]);
        for (j, t) in [ut, ut + 0.001, ut + 0.3].into_iter().enumerate() {
            let v = h::visibility(&ctx, t, None).unwrap();
            let got = [v.lim, v.mag, v.scotopic as i32 as f64, v.k];
            assert_all_close(&got, &nums(&c["out"][j]), TOL, &format!("visibility {c} call {j}"));
        }
    }
    for c in fx["windowCases"].as_array().unwrap() {
        let ctx = ctx_of(c, arr(&c["geo"]), 0);
        let got = h::day_window(&ctx, num(&c["day"]), c["morning"].as_bool().unwrap()).unwrap();
        match (got, c["out"].is_null()) {
            (None, true) => {}
            (Some(w), false) => {
                let want = nums(&c["out"]);
                for (g, x) in [w.start, w.opt, w.end].into_iter().zip(want) {
                    assert_days(g, x, TOL_WINDOW, &format!("day_window {c}"));
                }
            }
            (got, _) => panic!("day_window {c}: got {got:?}"),
        }
    }
    for c in fx["conjCases"].as_array().unwrap() {
        let ctx = ctx_of(c, CAIRO, 0);
        let got = h::next_conjunction(&ctx, num(&c["from"]), c["e2w"].as_bool().unwrap());
        match c["out"].get("throws") {
            Some(msg) => {
                let e = got.expect_err("next_conjunction");
                assert_eq!(e.kind, open_ephemeris::ErrorKind::Heliacal);
                assert_eq!((e.message.as_str(), e.code), (msg.as_str().unwrap(), -1), "next_conjunction {c}");
            }
            // Bisection on a fixed grid: the same result unless a sign flips at a midpoint.
            None => assert_days(got.unwrap(), num(&c["out"]), TOL_DAYS, &format!("next_conjunction {c}")),
        }
    }
}
