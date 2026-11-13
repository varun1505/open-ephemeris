mod common;
use common::*;
use open_ephemeris::calc::{body, f};
use open_ephemeris::constants::{self as k, ConstValue, ALL};
use serde_json::Value;

/// Every name and value of the TS object, in the same order.
#[test]
fn table_matches_typescript() {
    let fx = load("constants");
    let want = fx.as_array().unwrap();
    assert_eq!(ALL.len(), want.len(), "number of constants");
    for (i, (w, (name, got))) in want.iter().zip(ALL).enumerate() {
        assert_eq!(*name, w[0].as_str().unwrap(), "name at {i}");
        match (got, &w[1]) {
            (ConstValue::Str(s), Value::String(ws)) => assert_eq!(s, ws, "{name}"),
            (ConstValue::Int(n), Value::Number(wn)) => assert_eq!(*n as i64, wn.as_i64().unwrap_or_else(|| panic!("{name}: not an integer")), "{name}"),
            (ConstValue::Float(x), Value::Number(wn)) => assert_eq!(*x, wn.as_f64().unwrap(), "{name}"),
            (g, w) => panic!("{name}: got {g:?}, want {w}"),
        }
    }
}

/// Whole numbers are Int, except the real-valued families.
#[test]
fn kinds() {
    for (name, v) in ALL {
        let real = name.starts_with("SE_TIDAL_") || name.starts_with("SE_DELTAT_") || name.starts_with("SE_AUNIT_");
        match v {
            ConstValue::Float(_) => assert!(real, "{name} is Float"),
            ConstValue::Int(_) => assert!(!real, "{name} is Int"),
            ConstValue::Str(_) => {}
        }
    }
}

fn find(name: &str) -> ConstValue {
    ALL.iter().find(|(n, _)| *n == name).unwrap_or_else(|| panic!("{name} missing")).1
}

#[test]
fn consts_equal_table() {
    assert_eq!(find("OK"), ConstValue::Int(k::OK));
    assert_eq!(find("ERR"), ConstValue::Int(k::ERR));
    assert_eq!(find("SE_SUN"), ConstValue::Int(k::SE_SUN));
    assert_eq!(find("SE_PLUTO"), ConstValue::Int(k::SE_PLUTO));
    assert_eq!(find("SE_ECL_NUT"), ConstValue::Int(k::SE_ECL_NUT));
    assert_eq!(find("SEFLG_SPEED"), ConstValue::Int(k::SEFLG_SPEED));
    assert_eq!(find("SEFLG_SIDEREAL"), ConstValue::Int(k::SEFLG_SIDEREAL));
    assert_eq!(find("SE_SIDM_LAHIRI"), ConstValue::Int(k::SE_SIDM_LAHIRI));
    assert_eq!(find("SE_SIDM_USER"), ConstValue::Int(k::SE_SIDM_USER));
    assert_eq!(find("SE_AUNIT_TO_KM"), ConstValue::Float(k::SE_AUNIT_TO_KM));
    assert_eq!(find("SE_TIDAL_AUTOMATIC"), ConstValue::Float(k::SE_TIDAL_AUTOMATIC));
    assert_eq!(find("SE_DELTAT_AUTOMATIC"), ConstValue::Float(k::SE_DELTAT_AUTOMATIC));
    assert_eq!(find("SE_FNAME_DE431"), ConstValue::Str(k::SE_FNAME_DE431));
    assert_eq!(find("SE_STARFILE"), ConstValue::Str(k::SE_STARFILE));

    assert_eq!(k::OK, 0);
    assert_eq!(k::ERR, -1);
    assert_eq!(k::SE_SUN, 0);
    assert_eq!(k::SE_PLUTO, 9);
    assert_eq!(k::SE_ECL_NUT, -1);
    assert_eq!(k::SE_GREG_CAL, 1);
    assert_eq!(k::SEFLG_SPEED, 256);
    assert_eq!(k::SE_SIDM_LAHIRI, 1);
    assert_eq!(k::SE_SIDM_USER, 255);
    assert_eq!(k::SE_SIDBIT_USER_UT, 1024);
    assert_eq!(k::SE_AUNIT_TO_KM, 149597870.7);
    assert_eq!(k::SE_TIDAL_26, -26.0);
    assert_eq!(k::SE_TIDAL_AUTOMATIC, 999999.0);
    assert_eq!(k::SE_DELTAT_AUTOMATIC, -1e-10);
    assert_eq!(k::SE_FNAME_DE431, "de431.eph");
    assert_eq!(k::SE_STARFILE, "sefstars.txt");
}

/// The flags and body numbers the core uses are the same numbers.
#[test]
fn agree_with_core() {
    assert_eq!(k::SEFLG_SPEED, f::SPEED);
    assert_eq!(k::SEFLG_SIDEREAL, f::SIDEREAL);
    assert_eq!(k::SEFLG_EQUATORIAL, f::EQUATORIAL);
    assert_eq!(k::SEFLG_TOPOCTR, f::TOPOCTR);
    assert_eq!(k::SEFLG_NOGDEFL, f::NOGDEFL);
    assert_eq!(k::SE_MOON, body::MOON);
    assert_eq!(k::SE_SIDM_USER, open_ephemeris::ayanamsa::SE_SIDM_USER);
    assert_eq!(k::SE_NSIDM_PREDEF, open_ephemeris::ayanamsa::SE_NSIDM_PREDEF);
}
