//! horizon.rs against the TypeScript implementation (scripts/rust-fixtures/horizon.ts).

mod common;

use common::{assert_all_close, assert_close, load, nums};
use open_ephemeris::horizon::*;
use serde_json::Value;

const TOL: f64 = 1e-12;

/// The rows of one table of the fixture, each a list of numbers.
fn rows(fx: &Value, name: &str) -> Vec<Vec<f64>> {
    let list = fx[name].as_array().unwrap_or_else(|| panic!("no table {name}"));
    assert!(!list.is_empty(), "{name} is empty");
    list.iter().map(nums).collect()
}

#[test]
fn constants() {
    assert_eq!(SE_TRUE_TO_APP, 0);
    assert_eq!(SE_APP_TO_TRUE, 1);
}

#[test]
fn refrac_simple_matches() {
    for r in rows(&load("horizon"), "refrac_simple") {
        let got = refrac_simple(r[0], r[1], r[2], r[3] as i32);
        assert_close(got, r[4], TOL, &format!("refrac_simple{:?}", &r[..4]));
    }
}

#[test]
fn extended_refraction_matches() {
    for r in rows(&load("horizon"), "extended_refraction") {
        let got = extended_refraction(r[0], r[1], r[2]);
        assert_close(got, r[3], TOL, &format!("extended_refraction{:?}", &r[..3]));
    }
}

#[test]
fn horizon_dip_matches() {
    for r in rows(&load("horizon"), "horizon_dip") {
        let got = horizon_dip(r[0], r[1], r[2], r[3]);
        assert_close(got, r[4], TOL, &format!("horizon_dip{:?}", &r[..4]));
    }
}

#[test]
fn refrac_extended_matches() {
    for r in rows(&load("horizon"), "refrac_extended") {
        let got = refrac_extended(r[0], r[1], r[2], r[3], r[4], r[5] as i32);
        let what = format!("refrac_extended{:?}", &r[..6]);
        assert_close(got.data, r[6], TOL, &what);
        assert_all_close(&got.extended, &r[7..11], TOL, &what);
    }
}

#[test]
fn pressure_at_height_matches() {
    for r in rows(&load("horizon"), "pressure_at_height") {
        assert_close(pressure_at_height(r[0]), r[1], TOL, &format!("pressure_at_height({})", r[0]));
    }
}

#[test]
fn equ_to_hor_matches() {
    for r in rows(&load("horizon"), "equ_to_hor") {
        let got = equ_to_hor(r[0], r[1], r[2], r[3]);
        assert_all_close(&got, &r[4..6], TOL, &format!("equ_to_hor{:?}", &r[..4]));
    }
}

#[test]
fn hor_to_equ_matches() {
    for r in rows(&load("horizon"), "hor_to_equ") {
        let got = hor_to_equ(r[0], r[1], r[2], r[3]);
        assert_all_close(&got, &r[4..6], TOL, &format!("hor_to_equ{:?}", &r[..4]));
    }
}
