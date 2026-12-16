//! The JPL engine against the built-in engine. Needs `test/jpl/de440s.bsp`
//! (from https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/);
//! skipped without it.

use open_ephemeris::engine::{AstronomyEngine, EngineBody, EphemerisEngine, JplEngine};

fn load() -> Option<JplEngine> {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../test/jpl/de440s.bsp");
    if !std::path::Path::new(path).exists() {
        eprintln!("skipped: {path} not found");
        return None;
    }
    Some(JplEngine::open(path).expect("open de440s.bsp"))
}

/// Angle between two vectors, arcseconds.
fn sep(a: [f64; 3], b: [f64; 3]) -> f64 {
    let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let cx = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    let cross = (cx[0] * cx[0] + cx[1] * cx[1] + cx[2] * cx[2]).sqrt();
    cross.atan2(dot).to_degrees() * 3600.0
}

#[test]
fn reads_de440s() {
    let Some(jpl) = load() else { return };
    assert_eq!(jpl.bodies().len(), 11, "{:?}", jpl.bodies());
    let (a, b) = jpl.range();
    // DE440s covers 1849-12-26 to 2150-01-22.
    assert!(a < 2396800.0 && a > 2396700.0, "start {a}");
    assert!(b > 2506300.0 && b < 2506400.0, "end {b}");
}

#[test]
fn agrees_with_builtin_engine() {
    let Some(jpl) = load() else { return };
    let ae = AstronomyEngine::new();
    let mut tt = 2415020.5; // 1900
    while tt < 2488070.5 {
        // Heliocentric directions, as seen from the Sun.
        for b in EngineBody::ALL {
            if b == EngineBody::Sun {
                continue;
            }
            let (x, y) = (jpl.heliocentric(b, tt), ae.heliocentric(b, tt));
            let d = sep(x.pos, y.pos);
            let limit = if b == EngineBody::Moon { 10.0 } else { 30.0 };
            assert!(d < limit, "{} at {tt}: {d}\"", b.name());
            let dv = sep(x.vel, y.vel);
            assert!(dv < 60.0, "{} velocity at {tt}: {dv}\"", b.name());
        }
        let (m, n) = (jpl.geocentric_moon(tt), ae.geocentric_moon(tt));
        assert!(sep(m.pos, n.pos) < 10.0, "Moon at {tt}");
        // The built-in engine finds the barycentre from the giant planets only: about 1,000 km off.
        let (s, t) = (jpl.sun_barycentric(tt), ae.sun_barycentric(tt));
        let dist = |p: [f64; 3], q: [f64; 3]| ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2) + (p[2] - q[2]).powi(2)).sqrt();
        assert!(dist(s.pos, t.pos) < 3e-5, "Sun barycentric at {tt}: {:?} vs {:?}", s.pos, t.pos);
        tt += 1234.567;
    }
}
