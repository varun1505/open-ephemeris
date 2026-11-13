//! Compares `engine::astronomy` with the npm package `astronomy-engine`, as
//! the TypeScript library uses it. Fixtures: scripts/rust-fixtures/engine_astronomy.ts.

mod common;

use open_ephemeris::engine::astronomy::{observer_state, AstronomyEngine};
use open_ephemeris::engine::{EngineBody, EphemerisEngine, StateVector};
use open_ephemeris::math::J2000;

fn flat(s: StateVector) -> Vec<f64> {
    s.pos.iter().chain(s.vel.iter()).copied().collect()
}

/// Largest difference between two vectors (a position or a velocity), relative
/// to the length of the vector.
fn rel_diff(got: &[f64], want: &[f64]) -> f64 {
    let size = want.iter().map(|x| x * x).sum::<f64>().sqrt();
    let mut worst: f64 = 0.0;
    for (g, w) in got.iter().zip(want) {
        if g == w {
            continue;
        }
        let d = (g - w).abs() / size;
        worst = if d.is_nan() { f64::INFINITY } else { worst.max(d) };
    }
    worst
}

/// All fixture cases, in the order the fixture script ran them. The engine
/// keeps caches, so the order is part of the input: keep this one test.
#[test]
fn matches_astronomy_engine() {
    let engine = AstronomyEngine::new();
    let cases = common::load("engine_astronomy");
    let cases = cases.as_array().unwrap();
    assert!(cases.len() > 500);

    // name, tolerance for positions, tolerance for velocities, worst differences seen, number of cases.
    //
    // The Moon's velocity is a finite difference over 2e-5 days (as in
    // astronomy.js). `sin` and `cos` of the Rust standard library and of V8
    // differ in the last bit now and then, so the two Moon positions can be
    // one or two units in the last place (4e-19 AU) off. Dividing by 2e-5 days
    // gives 2e-14 to 4e-14 AU/day, which is up to 1e-10 of the Moon's speed.
    let mut groups: Vec<(&str, f64, f64, [f64; 2], usize)> = vec![
        ("vsop", 1e-13, 1e-13, [0.0; 2], 0),
        ("moon", 1e-13, 1e-9, [0.0; 2], 0),
        ("sun_barycentric", 1e-13, 1e-13, [0.0; 2], 0),
        ("observer_state", 1e-13, 1e-13, [0.0; 2], 0),
        ("pluto", 1e-10, 1e-10, [0.0; 2], 0),
    ];
    let mut failures = Vec::new();

    for (i, c) in cases.iter().enumerate() {
        // The exact bits of the time: see the note in the fixture script.
        let tt = f64::from_bits(u64::from_str_radix(c["tt_bits"].as_str().unwrap(), 16).unwrap());
        assert!((tt - common::num(&c["tt"])).abs() < 1e-8, "case {i}: tt_bits");
        let want = common::nums(&c["out"]);
        let func = c["fn"].as_str().unwrap();
        let (group, got) = match func {
            "heliocentric" => {
                let name = c["body"].as_str().unwrap();
                let body = EngineBody::from_name(name).unwrap();
                let group = match body {
                    EngineBody::Pluto => "pluto",
                    EngineBody::Moon => "moon",
                    _ => "vsop",
                };
                (group, engine.heliocentric(body, tt))
            }
            "sun_barycentric" => ("sun_barycentric", engine.sun_barycentric(tt)),
            "geocentric_moon" => ("moon", engine.geocentric_moon(tt)),
            "observer_state" => {
                let (lat, lon, alt) = (common::num(&c["lat"]), common::num(&c["lon"]), common::num(&c["alt"]));
                ("observer_state", observer_state(tt, lat, lon, alt))
            }
            other => panic!("unknown fn {other}"),
        };
        let got = flat(got);
        assert_eq!(want.len(), 6, "case {i}");
        let dp = rel_diff(&got[..3], &want[..3]);
        let dv = rel_diff(&got[3..], &want[3..]);
        let g = groups.iter_mut().find(|g| g.0 == group).unwrap();
        g.3 = [g.3[0].max(dp), g.3[1].max(dv)];
        g.4 += 1;
        if dp > g.1 || dv > g.2 {
            failures.push(format!("case {i} {c}: got {got:?}, relative difference {dp:e} (position), {dv:e} (velocity)"));
        }
    }

    for (name, tol_p, tol_v, worst, n) in &groups {
        println!(
            "{name}: {n} cases, worst relative difference {:e} in position (tolerance {tol_p:e}), {:e} in velocity (tolerance {tol_v:e})",
            worst[0], worst[1]
        );
        assert!(*n > 0, "{name}: no cases");
    }
    assert!(failures.is_empty(), "{} cases differ:\n{}", failures.len(), failures.join("\n"));
}

#[test]
fn engine_description() {
    let engine = AstronomyEngine::default();
    assert_eq!(engine.name(), "astronomy-engine");
    assert_eq!(engine.range(), (J2000 - 1095750.0, J2000 + 1095750.0));
    assert_eq!(engine.bodies(), EngineBody::ALL.to_vec());
    let sun = engine.heliocentric(EngineBody::Sun, J2000);
    assert_eq!(flat(sun), vec![0.0; 6]);
}

/// A time that is not a number gives NaN, not a hang or a panic.
#[test]
fn nan_time() {
    let engine = AstronomyEngine::new();
    for body in EngineBody::ALL {
        if body == EngineBody::Sun {
            continue;
        }
        assert!(flat(engine.heliocentric(body, f64::NAN)).iter().all(|x| x.is_nan()), "{body:?}");
    }
    assert!(flat(engine.sun_barycentric(f64::INFINITY)).iter().all(|x| x.is_nan()));
    assert!(flat(engine.geocentric_moon(f64::NAN)).iter().all(|x| x.is_nan()));
    assert!(flat(observer_state(f64::NAN, 10.0, 20.0, 30.0)).iter().all(|x| x.is_nan()));
}

/// Far outside the engine's range every call still returns, and quickly.
/// astronomy.js hangs for some of these times (see `from_terrestrial_time`)
/// and integrates Pluto for millions of steps for others.
#[test]
fn far_dates_return_quickly() {
    let engine = AstronomyEngine::new();
    let start = std::time::Instant::now();
    // The last one is inside the range: the JS time loop never ends for it.
    for tt in [3e8, 7e8, 1e9, -1e9, 1e12, -1e12, 1e15, f64::MAX, J2000 + 584032.721903291] {
        for body in EngineBody::ALL {
            let s = engine.heliocentric(body, tt);
            if body == EngineBody::Pluto && (tt - J2000).abs() > 1.1e7 {
                assert!(flat(s).iter().all(|x| x.is_nan()), "Pluto at {tt:e}");
            }
        }
        engine.sun_barycentric(tt);
        engine.geocentric_moon(tt);
        observer_state(tt, 18.5204, 73.8567, 560.0);
    }
    // Pluto at the edge of what is still computed: ten times the engine's range.
    for tt in [J2000 + 10957499.0, J2000 - 10957499.0] {
        assert!(flat(engine.heliocentric(EngineBody::Pluto, tt)).iter().all(|x| x.is_finite()), "Pluto at {tt}");
    }
    let secs = start.elapsed().as_secs_f64();
    println!("far dates: {secs:.2} s");
    assert!(secs < 30.0, "took {secs} s");
}

/// A time for which the JS loop never ends: the capped result is within
/// 2e-10 days of the time asked for, so the positions are the right ones.
#[test]
fn capped_time_is_close() {
    let engine = AstronomyEngine::new();
    let tt = J2000 + 584032.721903291;
    let a = flat(engine.heliocentric(EngineBody::Earth, tt));
    let b = flat(engine.heliocentric(EngineBody::Earth, tt + 1e-6));
    for i in 0..3 {
        assert!((a[i] - b[i]).abs() < 1e-7, "{i}");
    }
}
