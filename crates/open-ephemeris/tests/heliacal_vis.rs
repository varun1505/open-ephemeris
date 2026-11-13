//! heliacal_vis.rs against the TypeScript implementation (scripts/rust-fixtures/heliacal_vis.ts).

mod common;

use common::{assert_all_close, assert_close, load, nums};
use open_ephemeris::heliacal_vis::*;
use serde_json::Value;

const TOL: f64 = 1e-12;

/// The rows of one table of the fixture, each a list of numbers.
fn rows(fx: &Value, name: &str) -> Vec<Vec<f64>> {
    let list = fx[name].as_array().unwrap_or_else(|| panic!("no table {name}"));
    assert!(!list.is_empty(), "{name} is empty");
    list.iter().map(nums).collect()
}

#[test]
fn season_angle_matches() {
    for r in rows(&load("heliacal_vis"), "season_angle") {
        assert_close(season_angle(r[0], r[1]), r[2], TOL, &format!("season_angle{:?}", &r[..2]));
    }
}

#[test]
fn extinction_matches() {
    for r in rows(&load("heliacal_vis"), "extinction") {
        let atm = Atmosphere { press: r[4], temp: r[5], rh: r[6], vr: r[7] };
        let e = extinction(r[0], r[1], r[2], r[3], atm, r[8]);
        assert_all_close(&[e.r, e.a, e.o, e.w, e.total], &r[9..14], TOL, &format!("extinction{:?}", &r[..9]));
    }
}

#[test]
fn airmass_matches() {
    for r in rows(&load("heliacal_vis"), "airmass") {
        assert_close(airmass(r[0]), r[1], TOL, &format!("airmass({})", r[0]));
    }
}

#[test]
fn sky_brightness_matches() {
    for r in rows(&load("heliacal_vis"), "sky_brightness") {
        let s = SkyInput {
            alt_o: r[0], alt_s: r[1], alt_m: r[2], rho_s: r[3], rho_m: r[4], moon_phase: r[5], k: r[6], year: r[7],
            dark: r[8] != 0.0, no_moon: r[9] != 0.0,
        };
        // Relative tolerance: the values span many orders of magnitude.
        let got = sky_brightness(s);
        assert_close(got / r[10], if r[10].is_nan() { f64::NAN } else { 1.0 }, TOL, &format!("sky_brightness{:?} = {got:e}, want {:e}", &r[..10], r[10]));
    }
}

#[test]
fn limiting_magnitude_matches() {
    let (mut scotopic, mut photopic) = (0, 0);
    for r in rows(&load("heliacal_vis"), "limiting_magnitude") {
        let obs = Observer { age: r[3], snellen: r[4], binocular: r[5] != 0.0, mag: r[6], aperture: r[7], trans: r[8] };
        let got = limiting_magnitude(r[0], r[1], r[2], obs, r[9]);
        let what = format!("limiting_magnitude{:?}", &r[..10]);
        assert_close(got.mag, r[10], TOL, &what);
        assert_eq!(got.scotopic, r[11] != 0.0, "{what}");
        if got.scotopic { scotopic += 1 } else { photopic += 1 }
    }
    assert!(scotopic > 0 && photopic > 0);
}
