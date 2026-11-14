//! util.rs against the TypeScript implementation (scripts/rust-fixtures/util.ts).

mod common;

use common::{assert_all_close, assert_close, load, num, nums};
use open_ephemeris::util::*;
use serde_json::Value;

const TOL: f64 = 1e-12;

/// A double written as 16 hex digits of its bits.
fn hx(v: &Value) -> f64 {
    f64::from_bits(u64::from_str_radix(v.as_str().unwrap(), 16).unwrap())
}

fn int(v: &Value) -> i32 {
    i32::try_from(v.as_i64().unwrap_or_else(|| panic!("not an integer: {v}"))).unwrap()
}

fn chr(v: &Value) -> char {
    let mut it = v.as_str().unwrap().chars();
    let c = it.next().unwrap();
    assert!(it.next().is_none());
    c
}

fn table<'a>(fx: &'a Value, name: &str) -> &'a Vec<Value> {
    let list = fx[name].as_array().unwrap_or_else(|| panic!("no table {name}"));
    assert!(!list.is_empty(), "{name} is empty");
    list
}

fn check1(fx: &Value, name: &str, f: fn(f64) -> f64) {
    for c in table(fx, name) {
        let x = hx(&c[0]);
        assert_close(f(x), num(&c[1]), TOL, &format!("{name}({x:e})"));
    }
}

fn check2(fx: &Value, name: &str, f: fn(f64, f64) -> f64) {
    for c in table(fx, name) {
        let (a, b) = (hx(&c[0]), hx(&c[1]));
        assert_close(f(a, b), num(&c[2]), TOL, &format!("{name}({a:e}, {b:e})"));
    }
}

#[test]
fn angles() {
    let fx = load("util");
    check1(&fx, "degnorm", degnorm);
    check1(&fx, "radnorm", radnorm);
    check2(&fx, "difdegn", difdegn);
    check2(&fx, "difdeg2n", difdeg2n);
    check2(&fx, "difrad2n", difrad2n);
    check2(&fx, "deg_midp", deg_midp);
    check2(&fx, "rad_midp", rad_midp);
}

#[test]
fn d2l_matches() {
    let fx = load("util");
    for c in table(&fx, "d2l") {
        let x = hx(&c[0]);
        assert_eq!(d2l(x), int(&c[1]), "d2l({x:e})");
    }
}

#[test]
fn centiseconds() {
    let fx = load("util");
    for c in table(&fx, "csnorm") {
        assert_eq!(csnorm(int(&c[0])), int(&c[1]), "csnorm({})", c[0]);
    }
    for c in table(&fx, "difcsn") {
        assert_eq!(difcsn(int(&c[0]), int(&c[1])), int(&c[2]), "difcsn({}, {})", c[0], c[1]);
    }
    for c in table(&fx, "difcs2n") {
        assert_eq!(difcs2n(int(&c[0]), int(&c[1])), int(&c[2]), "difcs2n({}, {})", c[0], c[1]);
    }
    for c in table(&fx, "csroundsec") {
        assert_eq!(csroundsec(int(&c[0])), int(&c[1]), "csroundsec({})", c[0]);
    }
}

#[test]
fn strings() {
    let fx = load("util");
    for c in table(&fx, "cs2degstr") {
        assert_eq!(cs2degstr(int(&c[0])), c[1].as_str().unwrap(), "cs2degstr({})", c[0]);
    }
    for c in table(&fx, "cs2lonlatstr") {
        let got = cs2lonlatstr(int(&c[0]), chr(&c[1]), chr(&c[2]));
        assert_eq!(got, c[3].as_str().unwrap(), "cs2lonlatstr({}, {}, {})", c[0], c[1], c[2]);
    }
    for c in table(&fx, "cs2timestr") {
        let got = cs2timestr(int(&c[0]), chr(&c[1]), c[2].as_bool().unwrap());
        assert_eq!(got, c[3].as_str().unwrap(), "cs2timestr({}, {}, {})", c[0], c[1], c[2]);
    }
}

#[test]
fn split_constants() {
    let s = &load("util")["split"];
    assert_eq!(split::ROUND_SEC, int(&s["ROUND_SEC"]));
    assert_eq!(split::ROUND_MIN, int(&s["ROUND_MIN"]));
    assert_eq!(split::ROUND_DEG, int(&s["ROUND_DEG"]));
    assert_eq!(split::ZODIACAL, int(&s["ZODIACAL"]));
    assert_eq!(split::KEEP_SIGN, int(&s["KEEP_SIGN"]));
    assert_eq!(split::KEEP_DEG, int(&s["KEEP_DEG"]));
    assert_eq!(split::NAKSHATRA, int(&s["NAKSHATRA"]));
}

#[test]
fn split_deg_matches() {
    let fx = load("util");
    let flags: Vec<i32> = table(&fx, "split_flags").iter().map(int).collect();
    assert!(flags.len() >= 128);
    for c in table(&fx, "split_deg") {
        let d = hx(&c[0]);
        let want = c[1].as_array().unwrap();
        assert_eq!(want.len(), flags.len());
        for (&flag, w) in flags.iter().zip(want) {
            let got = split_deg(d, flag);
            let what = format!("split_deg({d:e}, {flag}) = {got:?}, want {w}");
            assert_eq!(got.degree, int(&w[0]), "{what}");
            assert_eq!(got.minute, int(&w[1]), "{what}");
            assert_eq!(got.second, int(&w[2]), "{what}");
            // No library functions are involved, so the fraction must be the same double.
            assert_eq!(got.fraction, num(&w[3]), "{what}");
            assert_eq!(got.sign, int(&w[4]), "{what}");
        }
    }
}

#[test]
fn cotrans_matches() {
    let fx = load("util");
    for c in table(&fx, "cotrans") {
        let r = nums(c);
        let got = cotrans([r[0], r[1], r[2]], r[3]);
        assert_all_close(&got, &r[4..7], TOL, &format!("cotrans{:?}", &r[..4]));
    }
}

#[test]
fn cotrans_sp_matches() {
    let fx = load("util");
    for c in table(&fx, "cotrans_sp") {
        let r = nums(c);
        let got = cotrans_sp([r[0], r[1], r[2], r[3], r[4], r[5]], r[6]);
        // Next to a pole the longitude speed is ill-conditioned: the last bit
        // of sin and cos, which differs between platforms, shows up at 1e-11.
        let tol = if r[1].abs() > 89.9 { 1e-10 } else { TOL };
        for k in 0..6 {
            // Exactly at a pole the longitude and its speed are not defined:
            // the result is rounding noise and differs between processors.
            if r[1].abs() == 90.0 && (k == 0 || k == 3) {
                continue;
            }
            assert_close(got[k], r[7 + k], tol, &format!("cotrans_sp{:?}[{k}]", &r[..7]));
        }
    }
}
