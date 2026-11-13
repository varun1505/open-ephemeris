mod common;
use common::*;
use open_ephemeris::frames::FrameOptions;
use open_ephemeris::math::{Mat3, Vec3};
use open_ephemeris::{apparent, erfa, fictitious, frames, kepler};
use serde_json::Value;

const TOL: f64 = 1e-12;

fn flat(m: Mat3) -> Vec<f64> {
    m.iter().flatten().copied().collect()
}
fn v3(v: &Value) -> Vec3 {
    let n = nums(v);
    [n[0], n[1], n[2]]
}

#[test]
fn frames_match_typescript() {
    let fx = load("frames");
    let vecs: [Vec3; 6] = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [0.3, -0.7, 0.648], [-5.2, 1.1, 0.4], [1e-3, 2e-3, -29.9]];
    let opts = [
        FrameOptions::default(),
        FrameOptions { j2000: true, ..Default::default() },
        FrameOptions { j2000: true, icrs: true, ..Default::default() },
        FrameOptions { no_nutation: true, ..Default::default() },
    ];
    for c in fx["frames"].as_array().unwrap() {
        let tt = num(&c["tt"]);
        let w = |s: &str| format!("{s} at {tt}");
        assert_all_close(&erfa::nut00b(tt), &nums(&c["nut00b"]), TOL, &w("nut00b"));
        assert_all_close(&erfa::ltpequ(tt), &nums(&c["ltpequ"]), TOL, &w("ltpequ"));
        assert_all_close(&erfa::ltpecl(tt), &nums(&c["ltpecl"]), TOL, &w("ltpecl"));
        assert_all_close(&flat(erfa::ltpb(tt)), &nums(&c["ltpb"]), TOL, &w("ltpb"));
        assert_close(erfa::ltp_obliquity(tt), num(&c["ltpObl"]), TOL, &w("ltpObl"));
        assert_close(frames::mean_obliquity(tt), num(&c["meanObl"]), TOL, &w("meanObl"));
        let fw = frames::fw_angles(tt);
        assert_all_close(&[fw.gamb, fw.phib, fw.psib, fw.epsa], &nums(&c["fw"]), TOL, &w("fw"));
        assert_all_close(&flat(frames::precession_matrix_p03(tt)), &nums(&c["p03"]), TOL, &w("p03"));
        assert_all_close(&flat(frames::precession_matrix(tt)), &nums(&c["prec"]), TOL, &w("prec"));
        let n = frames::nutation(tt);
        assert_all_close(&[n.dpsi, n.deps], &nums(&c["nut"]), TOL, &w("nut"));
        assert_close(frames::true_obliquity(tt), num(&c["trueObl"]), TOL, &w("trueObl"));
        assert_all_close(&flat(frames::nutation_matrix(tt)), &nums(&c["nutM"]), TOL, &w("nutM"));
        assert_close(frames::gmst_deg(tt - 0.0008, tt), num(&c["gmst"]), 1e-9, &w("gmst"));
        assert_close(frames::gast_deg(tt - 0.0008, tt), num(&c["gast"]), 1e-9, &w("gast"));
        for (o, r) in opts.iter().zip(c["rot"].as_array().unwrap()) {
            assert_close(frames::frame_obliquity(tt, *o), num(&r["obl"]), TOL, &w("frameObl"));
            for (i, v) in vecs.iter().enumerate() {
                assert_all_close(&frames::icrs_to_equator_of_date(*v, tt, *o), &nums(&r["to"][i]), TOL, &w("to"));
                assert_all_close(&frames::equator_of_date_to_icrs(*v, tt, *o), &nums(&r["from"][i]), TOL, &w("from"));
            }
        }
    }
}

#[test]
fn apparent_matches_typescript() {
    let fx = load("frames");
    for c in fx["apparent"].as_array().unwrap() {
        let (p, q, e, v) = (v3(&c["p"]), v3(&c["q"]), v3(&c["e"]), v3(&c["v"]));
        assert_all_close(&apparent::deflect(p, q, e), &nums(&c["deflect"]), TOL, "deflect");
        assert_all_close(&apparent::deflect(p, [-e[0], -e[1], -e[2]], e), &nums(&c["deflectBehind"]), TOL, "deflectBehind");
        assert_all_close(&apparent::aberrate(p, v), &nums(&c["aberrate"]), TOL, "aberrate");
    }
}

#[test]
fn kepler_matches_typescript() {
    let fx = load("frames");
    let k = &fx["kepler"];
    assert_eq!(kepler::MU_SUN, num(&k["mu"]));
    for c in k["solve"].as_array().unwrap() {
        let i = nums(&c["in"]);
        assert_close(kepler::solve_kepler(i[0], i[1]), num(&c["out"]), 1e-11, &format!("solve {i:?}"));
    }
    for c in k["elliptic"].as_array().unwrap() {
        let i = nums(&c["in"]);
        assert_all_close(&kepler::elliptic_position(i[0], i[1], i[2], i[3], i[4], i[5]), &nums(&c["out"]), 1e-11, &format!("elliptic {i:?}"));
    }
    for c in k["propagate"].as_array().unwrap() {
        let i = nums(&c["in"]);
        let r = kepler::propagate([i[0], i[1], i[2]], [i[3], i[4], i[5]], i[6], kepler::MU_SUN);
        let got = [r.r[0], r.r[1], r.r[2], r.v[0], r.v[1], r.v[2]];
        assert_all_close(&got, &nums(&c["out"]), 1e-10, &format!("propagate {i:?}"));
    }
}

#[test]
fn fictitious_matches_typescript() {
    let fx = load("frames");
    let f = &fx["fict"];
    let list = f["list"].as_array().unwrap();
    assert_eq!(list.len(), fictitious::FICTITIOUS.len());
    for (a, (id, name)) in list.iter().zip(fictitious::FICTITIOUS.iter()) {
        assert_eq!(a[0].as_i64().unwrap() as i32, *id);
        assert_eq!(a[1].as_str().unwrap(), *name);
    }
    for c in f["is"].as_array().unwrap() {
        assert_eq!(fictitious::is_fictitious(c[0].as_i64().unwrap() as i32), c[1].as_bool().unwrap(), "is {c}");
    }
    for c in f["helio"].as_array().unwrap() {
        let i = nums(&c["in"]);
        assert_all_close(&fictitious::fictitious_helio(i[0] as i32, i[1]), &nums(&c["out"]), 1e-10, &format!("helio {i:?}"));
    }
}
