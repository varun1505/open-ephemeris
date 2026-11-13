mod common;
use common::*;
use open_ephemeris::orbit_nodes::{self, nodbit, NodApsResult};
use open_ephemeris::state::{self, SiderealSettings, Topo};
use open_ephemeris::Result;
use serde_json::Value;

const TOL: f64 = 1e-9;

/// Compare a result with `{flag, error, data}` or `{throws}` from the fixture.
/// `noise` scales the tolerance.
#[track_caller]
fn check(got: Result<NodApsResult>, want: &Value, what: &str, noise: f64) {
    if let Some(msg) = want.get("throws") {
        let e = got.expect_err(what);
        assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text");
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    let data = nums(&want["data"]);
    let d = got.data;
    let all = [d.ascending, d.descending, d.perihelion, d.aphelion];
    for (k, six) in all.iter().enumerate() {
        for i in 0..6 {
            // Speeds are differences over 0.002 days, so their noise is 500 times larger.
            let tol = noise * if i >= 3 { TOL * 1000.0 } else { TOL };
            assert_close(six[i], data[k * 6 + i], tol, &format!("{what}: point {k} data[{i}]"));
        }
    }
}

/// The osculating lunar orbit comes from the Moon's velocity, which the engine
/// gets by a finite difference. That amplifies last-bit differences.
fn noise(ipl: f64, method: f64) -> f64 {
    let method = method as i32;
    let mean = method & nodbit::MEAN != 0 || method & !nodbit::FOPOINT == 0;
    if ipl == 1.0 && !mean { 100.0 } else { 1.0 }
}

fn run(c: &Value, key: &str) {
    let i = nums(&c["in"]);
    let got = orbit_nodes::nod_aps_tt(i[0], i[1] as i32, i[2] as i32, i[3] as i32);
    check(got, &c["out"], &format!("{key} {i:?}"), noise(i[1], i[3]));
}

#[test]
fn nod_aps_matches_typescript() {
    let fx = load("orbit_nodes");
    let bits: Vec<i64> = fx["nodbit"].as_array().unwrap().iter().map(|v| v.as_i64().unwrap()).collect();
    assert_eq!(bits, [nodbit::MEAN as i64, nodbit::OSCU as i64, nodbit::OSCU_BAR as i64, nodbit::FOPOINT as i64]);

    state::reset_state();
    state::update(|s| {
        s.topo = Some(Topo { lon: 73.86, lat: 18.52, alt: 560.0 });
        s.sid = SiderealSettings { mode: 1, bits: 0, t0: 0.0, ayan_t0: 0.0 };
    });
    for key in ["main", "flags", "bad"] {
        for c in fx[key].as_array().unwrap() {
            run(c, key);
        }
    }
    state::update(|s| s.topo = None);
    for c in fx["noTopo"].as_array().unwrap() {
        run(c, "noTopo");
    }
    state::update(|s| s.topo = Some(Topo { lon: -122.4, lat: -47.3, alt: 3000.0 }));
    for c in fx["sidereal"].as_array().unwrap() {
        let mode = c["mode"].as_i64().unwrap() as i32;
        state::update(|s| s.sid = SiderealSettings { mode, bits: 0, t0: 2415020.5, ayan_t0: 22.5 });
        run(c, &format!("sidereal mode {mode}"));
    }
    state::reset_state();
}
