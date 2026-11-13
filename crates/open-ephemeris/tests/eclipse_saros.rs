//! eclipse_saros.rs against the TypeScript implementation (scripts/rust-fixtures/eclipse_saros.ts).

mod common;

use common::load;
use open_ephemeris::eclipse_saros::{lunar_saros, solar_saros, NO_SAROS};
use open_ephemeris::eclipse_saros_data::{LUNAR_SAROS_FIRST, LUNAR_SAROS_START, SOLAR_SAROS_FIRST, SOLAR_SAROS_START};

/// A double written as 16 hex digits of its bits.
fn hx(v: &serde_json::Value) -> f64 {
    f64::from_bits(u64::from_str_radix(v.as_str().unwrap(), 16).unwrap())
}

#[test]
fn saros_matches() {
    let fx = load("eclipse_saros");
    assert_eq!(fx["no_saros"].as_i64().unwrap(), NO_SAROS as i64);
    let cases = fx["cases"].as_array().unwrap();
    assert!(!cases.is_empty());
    let (mut solar_hits, mut lunar_hits) = (0, 0);
    for c in cases {
        let jd = hx(&c[0]);
        let want: Vec<i32> = (1..5).map(|i| c[i].as_i64().unwrap() as i32).collect();
        let s = solar_saros(jd);
        let l = lunar_saros(jd);
        assert_eq!(s, [want[0], want[1]], "solar_saros({jd})");
        assert_eq!(l, [want[2], want[3]], "lunar_saros({jd})");
        if s[0] != NO_SAROS { solar_hits += 1; }
        if l[0] != NO_SAROS { lunar_hits += 1; }
    }
    // The fixture must exercise both outcomes.
    assert!(solar_hits > 100 && solar_hits < cases.len());
    assert!(lunar_hits > 100 && lunar_hits < cases.len());
}

#[test]
fn tables() {
    assert_eq!(SOLAR_SAROS_FIRST, 0);
    assert_eq!(LUNAR_SAROS_FIRST, 1);
    assert_eq!(SOLAR_SAROS_START.len(), 181);
    assert_eq!(LUNAR_SAROS_START.len(), 180);
    // The first eclipse of each series is member 1 of that series, unless an
    // earlier series in the table also predicts a member on that date.
    for (i, &jd) in SOLAR_SAROS_START.iter().enumerate() {
        let s = solar_saros(jd);
        assert!(s == [i as i32, 1] || s[0] < i as i32, "solar series {i}: {s:?}");
    }
    for (i, &jd) in LUNAR_SAROS_START.iter().enumerate() {
        let s = lunar_saros(jd);
        assert!(s == [i as i32 + 1, 1] || s[0] < i as i32 + 1, "lunar series {}: {s:?}", i + 1);
    }
}
