mod common;
use common::*;
use open_ephemeris::api_settings as api;
use open_ephemeris::state;
use serde_json::Value;

/// Compare the whole settings state with a snapshot from the TS run.
#[track_caller]
fn check_state(want: &Value, what: &str) {
    let s = state::with(|s| s.clone());
    // USER_UT adds Delta T to t0.
    assert_all_close(&[s.sid.mode as f64, s.sid.bits as f64, s.sid.t0, s.sid.ayan_t0], &nums(&want["sid"]), 1e-13, &format!("{what}: sid"));
    match (&want["topo"], s.topo) {
        (Value::Null, None) => {}
        (w, Some(t)) if !w.is_null() => assert_all_close(&[t.lon, t.lat, t.alt], &nums(w), 0.0, &format!("{what}: topo")),
        (w, t) => panic!("{what}: topo: got {t:?}, want {w}"),
    }
    match (&want["deltaTUserDef"], s.delta_t_user_def) {
        (Value::Null, None) => {}
        (w, Some(d)) if !w.is_null() => assert_close(d, num(w), 0.0, &format!("{what}: deltaTUserDef")),
        (w, d) => panic!("{what}: deltaTUserDef: got {d:?}, want {w}"),
    }
    assert_close(s.tid_acc, num(&want["tidAcc"]), 0.0, &format!("{what}: tidAcc"));
    assert_close(api::get_tid_acc(), num(&want["getTidAcc"]), 0.0, &format!("{what}: get_tid_acc"));
    assert_close(s.lapse_rate, num(&want["lapseRate"]), 0.0, &format!("{what}: lapseRate"));
    assert_eq!(s.interpolate_nut, want["interpolateNut"].as_bool().unwrap(), "{what}: interpolateNut");
    assert_eq!(s.ephe_path, want["ephePath"].as_str().unwrap(), "{what}: ephePath");
    assert_eq!(s.jpl_file, want["jplFile"].as_str().unwrap(), "{what}: jplFile");
}

#[test]
fn setters_match_typescript() {
    let fx = load("api_settings");
    // A new thread starts with the defaults.
    check_state(&fx["start"], "start");
    state::reset_state();
    check_state(&fx["start"], "start after reset");
    let steps = fx["steps"].as_array().unwrap();
    assert!(steps.len() >= 50);
    for (k, step) in steps.iter().enumerate() {
        let op = step["op"].as_array().unwrap();
        let name = op[0].as_str().unwrap();
        let n = |i: usize| num(&op[i]);
        match name {
            "close" => api::close(),
            "reset" => state::reset_state(),
            "set_ephe_path" => api::set_ephe_path(op[1].as_str().unwrap()),
            "set_jpl_file" => api::set_jpl_file(op[1].as_str().unwrap()),
            "set_sid_mode" => api::set_sid_mode(op[1].as_i64().unwrap() as i32, n(2), n(3)),
            "set_topo" => api::set_topo(n(1), n(2), n(3)),
            "set_delta_t_userdef" => api::set_delta_t_userdef(n(1)),
            "set_tid_acc" => api::set_tid_acc(n(1)),
            "set_lapse_rate" => api::set_lapse_rate(n(1)),
            "set_interpolate_nut" => api::set_interpolate_nut(op[1].as_bool().unwrap()),
            other => panic!("unknown op {other}"),
        }
        check_state(&step["state"], &format!("step {k} {}", step["op"]));
    }
}

#[test]
fn library_information() {
    let fx = load("api_settings");
    assert_eq!(api::version(), fx["version"].as_str().unwrap());
    assert_eq!(api::SWEPH_API_VERSION, fx["sweph"].as_str().unwrap());
    assert_eq!(api::OPEN_SWEPH_VERSION, fx["open"].as_str().unwrap());
    assert_eq!(api::get_library_path(), fx["libraryPath"].as_str().unwrap());
    for c in fx["fileData"].as_array().unwrap() {
        let d = api::get_current_file_data(c["ifno"].as_i64().unwrap() as i32);
        assert_eq!(d.path, c["path"].as_str().unwrap(), "path");
        assert_close(d.start, num(&c["start"]), 0.0, "start");
        assert_close(d.end, num(&c["end"]), 0.0, "end");
        assert_eq!(d.denum as i64, c["denum"].as_i64().unwrap(), "denum");
    }
}
