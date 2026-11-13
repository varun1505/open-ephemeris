mod common;
use common::*;
use open_ephemeris::pheno::{self, PhenoResult};
use open_ephemeris::state::{self, SiderealSettings, Topo};
use open_ephemeris::Result;
use serde_json::Value;

const TOL: f64 = 1e-9;

/// astronomy-engine throws this for a time that is not a finite number. The
/// Rust engine returns NaN states instead, so the result holds NaN.
const BAD_TIME: &str = "Argument must be a Date object, an AstroTime object, or a numeric UTC Julian date.";

/// Compare a result with `{flag, error, data}` or `{throws}` from the fixture.
#[track_caller]
fn check(got: Result<PhenoResult>, want: &Value, what: &str, noise: f64) {
    if let Some(msg) = want.get("throws") {
        if msg == BAD_TIME {
            let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
            assert!(got.data.iter().any(|x| x.is_nan()), "{what}: want NaN, got {got:?}");
            return;
        }
        let e = got.expect_err(what);
        assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text");
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    let data = nums(&want["data"]);
    for i in 0..6 {
        // Slots 0 and 2 are angles from acos. Next to 0 and 180 degrees the
        // cosine is within one bit of 1, and one bit there is 1.2e-6 degrees.
        let flat = (i == 0 || i == 2) && (data[i] < 1e-3 || data[i] > 180.0 - 1e-3);
        let tol = if flat { 3e-6 } else { TOL * noise };
        assert_close(got.data[i], data[i], tol, &format!("{what}[{i}]"));
    }
}

fn run(c: &Value, key: &str) {
    let i = nums(&c["in"]);
    // The osculating node and apogee come from the Moon's velocity (a finite
    // difference in the engine), so their elongation is noisier.
    let noise = if i[1] == 11.0 || i[1] == 13.0 { 100.0 } else { 1.0 };
    check(pheno::pheno_tt(i[0], i[1] as i32, i[2] as i32), &c["out"], &format!("{key} {i:?}"), noise);
}

#[test]
fn pheno_matches_typescript() {
    let fx = load("pheno");
    state::reset_state();
    state::update(|s| {
        s.topo = Some(Topo { lon: 73.86, lat: 18.52, alt: 560.0 });
        s.sid = SiderealSettings { mode: 1, bits: 0, t0: 0.0, ayan_t0: 0.0 };
    });
    for key in ["main", "flags", "bad", "badDates"] {
        for c in fx[key].as_array().unwrap() {
            run(c, key);
        }
    }
    state::update(|s| s.topo = None);
    for c in fx["noTopo"].as_array().unwrap() {
        run(c, "noTopo");
    }
    state::reset_state();

    for c in fx["phenoFlag"].as_array().unwrap() {
        assert_eq!(pheno::pheno_flag(c[0].as_i64().unwrap() as i32) as i64, c[1].as_i64().unwrap(), "phenoFlag {c}");
    }
    for c in fx["radius"].as_array().unwrap() {
        let got = pheno::body_radius_km(c[0].as_i64().unwrap() as i32);
        let want = if c[1].is_null() { None } else { Some(num(&c[1])) };
        assert_eq!(got, want, "radius {c}");
    }
}
