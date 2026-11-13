mod common;
use common::*;
use open_ephemeris::api_settings as settings;
use open_ephemeris::api_time::{self as api, DateObject2, TimeResult};
use open_ephemeris::{state, Result};
use serde_json::Value;

const TOL: f64 = 1e-13;

fn list<'a>(v: &'a Value, key: &str) -> &'a Vec<Value> {
    v[key].as_array().unwrap_or_else(|| panic!("{key} missing"))
}

fn dt(r: DateObject2) -> [f64; 6] {
    [r.year, r.month, r.day, r.hour, r.minute, r.second]
}

/// Compare with `{flag, error, data}` or `{throws}`.
#[track_caller]
fn check_tr(got: Result<TimeResult>, want: &Value, tol: f64, what: &str) {
    if let Some(msg) = want.get("throws") {
        let e = got.expect_err(what);
        assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text");
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    assert_close(got.data, num(&want["data"]), tol, what);
}

fn check(v: &Value, what: &str) {
    for c in list(v, "julday") {
        let i = nums(&c["in"]);
        assert_close(api::julday(i[0], i[1], i[2], i[3], i[4] as i32), num(&c["out"]), 0.0, &format!("{what} julday {i:?}"));
    }
    for c in list(v, "revjul") {
        let i = nums(&c["in"]);
        let r = api::revjul(i[0], i[1] as i32);
        assert_all_close(&[r.year, r.month, r.day, r.hour], &nums(&c["out"]), 0.0, &format!("{what} revjul {i:?}"));
    }
    for c in list(v, "dateConversion") {
        let i = nums(&c["in"]);
        let cal = c["cal"].as_str().unwrap();
        let r = api::date_conversion(i[0], i[1], i[2], i[3], cal);
        assert_eq!(r.flag as i64, c["flag"].as_i64().unwrap(), "{what} date_conversion {i:?} {cal:?}: flag");
        assert_close(r.data, num(&c["data"]), 0.0, &format!("{what} date_conversion {i:?} {cal:?}"));
    }
    for c in list(v, "dayOfWeek") {
        assert_eq!(api::day_of_week(num(&c[0])) as i64, c[1].as_i64().unwrap(), "{what} day_of_week {}", c[0]);
    }
    for c in list(v, "deltat") {
        let jd = num(&c["in"]);
        assert_close(api::deltat(jd), num(&c["deltat"]), TOL, &format!("{what} deltat {jd}"));
        let e = api::deltat_ex(jd, 4);
        assert_eq!(e.error, c["exError"].as_str().unwrap(), "{what} deltat_ex {jd}: error");
        assert_close(e.data, num(&c["exData"]), TOL, &format!("{what} deltat_ex {jd}"));
    }
    for c in list(v, "utcToJd") {
        let i = nums(&c["in"]);
        let r = api::utc_to_jd(i[0], i[1], i[2], i[3], i[4], i[5], i[6] as i32);
        assert_eq!(r.error, c["error"].as_str().unwrap(), "{what} utc_to_jd {i:?}: error");
        assert_eq!(r.flag as i64, c["flag"].as_i64().unwrap(), "{what} utc_to_jd {i:?}: flag");
        assert_all_close(&r.data, &nums(&c["data"]), TOL, &format!("{what} utc_to_jd {i:?}"));
    }
    for c in list(v, "jdToUtc") {
        let i = nums(&c["in"]);
        // Seconds of a day carry about 1e-5 s of rounding from the Julian day.
        assert_all_close(&dt(api::jdet_to_utc(i[0], i[1] as i32)), &nums(&c["et"]), 1e-9, &format!("{what} jdet_to_utc {i:?}"));
        assert_all_close(&dt(api::jdut1_to_utc(i[0], i[1] as i32)), &nums(&c["ut"]), 1e-9, &format!("{what} jdut1_to_utc {i:?}"));
    }
    for c in list(v, "timeZone") {
        let i = nums(&c["in"]);
        let r = api::utc_time_zone(i[0], i[1], i[2], i[3], i[4], i[5], i[6]);
        assert_all_close(&dt(r), &nums(&c["out"]), 1e-9, &format!("{what} utc_time_zone {i:?}"));
    }
    for c in list(v, "sidtime") {
        assert_close(api::sidtime(num(&c[0])), num(&c[1]), 1e-12, &format!("{what} sidtime {}", c[0]));
    }
    for c in list(v, "sidtime0") {
        let i = nums(&c["in"]);
        assert_close(api::sidtime0(i[0], i[1], i[2]), num(&c["out"]), 1e-12, &format!("{what} sidtime0 {i:?}"));
    }
    // The equation of time is a small difference of hour angles: compare in days.
    for c in list(v, "timeEqu") {
        let t = num(&c["in"]);
        check_tr(api::time_equ(t), &c["out"], 1e-11, &format!("{what} time_equ {t}"));
    }
    for c in list(v, "lmtToLat") {
        let i = nums(&c["in"]);
        check_tr(api::lmt_to_lat(i[0], i[1]), &c["out"], 1e-13, &format!("{what} lmt_to_lat {i:?}"));
    }
    for c in list(v, "latToLmt") {
        let i = nums(&c["in"]);
        check_tr(api::lat_to_lmt(i[0], i[1]), &c["out"], 1e-13, &format!("{what} lat_to_lmt {i:?}"));
    }
}

#[test]
fn time_matches_typescript() {
    let fx = load("api_time");
    state::reset_state();
    assert!(list(&fx["auto"], "utcToJd").len() > 150);
    check(&fx["auto"], "auto");
    settings::set_delta_t_userdef(0.001);
    check(&fx["userDeltaT"], "userDeltaT");
    settings::set_delta_t_userdef(-1e-10);
    assert_eq!(state::delta_t_user_def(), None);
}
