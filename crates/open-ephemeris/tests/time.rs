mod common;
use common::*;
use open_ephemeris::state;
use open_ephemeris::time as t;
use serde_json::Value;

const TOL: f64 = 1e-13;

fn check(v: &Value, what: &str) {
    for c in v["julday"].as_array().unwrap() {
        let i = nums(&c["in"]);
        assert_close(t::julday(i[0], i[1], i[2], i[3], i[4] as i32), num(&c["out"]), 0.0, &format!("{what} julday {i:?}"));
    }
    for c in v["revjul"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let r = t::revjul(i[0], i[1] as i32);
        assert_all_close(&[r.year, r.month, r.day, r.hour], &nums(&c["out"]), 0.0, &format!("{what} revjul {i:?}"));
    }
    for c in v["deltaTYear"].as_array().unwrap() {
        let y = num(&c["in"]);
        assert_close(t::delta_t_seconds_for_year(y), num(&c["out"]), TOL, &format!("{what} deltaTYear {y}"));
    }
    for c in v["deltat"].as_array().unwrap() {
        let jd = num(&c["in"]);
        let got = [t::deltat(jd), t::ut_to_tt(jd), t::tt_to_ut(jd), t::day_of_week(jd) as f64];
        assert_all_close(&got, &nums(&c["out"]), TOL, &format!("{what} deltat {jd}"));
    }
    for c in v["utcToJd"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let r = t::utc_to_jd(i[0], i[1], i[2], i[3], i[4], i[5], i[6] as i32);
        match (&c["out"], r) {
            (Value::Null, None) => {}
            (o, Some(r)) if !o.is_null() => assert_all_close(&[r.et, r.ut], &nums(o), TOL, &format!("{what} utcToJd {i:?}")),
            (o, r) => panic!("{what} utcToJd {i:?}: got {r:?}, want {o}"),
        }
    }
    let f = |r: t::DateTime| [r.year, r.month, r.day, r.hour, r.minute, r.second];
    for c in v["jdToUtc"].as_array().unwrap() {
        let i = nums(&c["in"]);
        assert_all_close(&f(t::jdet_to_utc(i[0], i[1] as i32)), &nums(&c["et"]), 1e-9, &format!("{what} jdetToUtc {i:?}"));
        assert_all_close(&f(t::jdut1_to_utc(i[0], i[1] as i32)), &nums(&c["ut"]), 1e-9, &format!("{what} jdut1ToUtc {i:?}"));
    }
    for c in v["timeZone"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let r = t::utc_time_zone(i[0], i[1], i[2], i[3], i[4], i[5], i[6]);
        assert_all_close(&f(r), &nums(&c["out"]), 1e-9, &format!("{what} timeZone {i:?}"));
    }
}

#[test]
fn time_matches_typescript() {
    let fx = load("time");
    state::reset_state();
    check(&fx["default"], "default");
    state::update(|s| s.tid_acc = -23.8946);
    check(&fx["tid"], "tid");
    state::update(|s| s.tid_acc = 999999.0);
    check(&fx["auto"], "auto");
    state::reset_state();
    state::update(|s| s.delta_t_user_def = Some(0.0007));
    check(&fx["user"], "user");
    state::reset_state();
}
