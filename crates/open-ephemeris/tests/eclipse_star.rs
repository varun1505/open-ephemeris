//! eclipse_star.rs against the TypeScript implementation (scripts/rust-fixtures/eclipse_star.ts).

mod common;

use common::{assert_all_close, assert_close, load, num, nums};
use open_ephemeris::eclipse_geom::bodies;
use open_ephemeris::eclipse_search::{geo_sep, next_conjunction};
use open_ephemeris::eclipse_star::star_target;
use open_ephemeris::state;

const TOL: f64 = 1e-9;

#[test]
fn star_targets_match() {
    state::reset_state();
    state::update(|s| s.ephe_path = String::new());
    let fx = load("eclipse_star");
    let (mut found, mut failed) = (0, 0);
    for c in fx["stars"].as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        let got = star_target(name);
        if let Some(error) = c.get("error") {
            failed += 1;
            assert_eq!(got.err().unwrap_or_else(|| panic!("{name}: want an error")), error.as_str().unwrap(), "{name}");
            continue;
        }
        found += 1;
        let t = got.unwrap_or_else(|e| panic!("{name}: {e}"));
        assert_eq!(t.ipl as i64, c["ipl"].as_i64().unwrap(), "{name}: ipl");
        assert_eq!(t.star.as_deref(), c["star"].as_str(), "{name}: star");
        assert_eq!(t.radius, num(&c["radius"]), "{name}: radius");
        let dir = t.star_dir.clone().expect("star_dir");
        for d in c["dirs"].as_array().unwrap() {
            let d = nums(d);
            assert_all_close(&dir(d[0]).unwrap(), &d[1..], TOL, &format!("{name}: direction at {}", d[0]));
        }
        let u = nums(&c["use"]);
        let b = bodies(u[0], &t).unwrap();
        for i in 0..3 {
            // The star is put 1e15 km away.
            assert!((b.t[i] - u[1 + i]).abs() <= TOL * 1e15, "{name}: bodies.t[{i}] got {}, want {}", b.t[i], u[1 + i]);
        }
        assert_close(geo_sep(u[0], &t).unwrap(), u[4], TOL, &format!("{name}: geo_sep"));
        for (i, dir) in [1.0, -1.0].into_iter().enumerate() {
            let got = next_conjunction(u[0], &t, dir).unwrap();
            assert!((got - u[5 + i]).abs() <= 1e-9, "{name}: conjunction dir {dir}: got {got}, want {}", u[5 + i]);
        }
    }
    assert!(found >= 8 && failed >= 4, "{found} found, {failed} failed");
}
