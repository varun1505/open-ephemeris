//! Fixed stars as occultation targets, using fixstar2 from the horizon module.

use std::rc::Rc;

use crate::api_horizon::fixstar2;
use crate::calc::f;
use crate::eclipse_geom::Target;
use crate::math::{Vec3, DEG};

/// A star target, or the error message sweph would give for the name.
pub fn star_target(name: &str) -> std::result::Result<Target, String> {
    let flags = f::SWIEPH | f::EQUATORIAL;
    let probe = match fixstar2(name, 2451545.0, flags) {
        Ok(p) => p,
        Err(e) => return Err(e.message),
    };
    if probe.flag < 0 {
        return Err(probe.error);
    }
    let star = name.to_string();
    let dir = move |tt: f64| -> crate::Result<Vec3> {
        let d = fixstar2(&star, tt, flags)?.data;
        let (ra, dec) = (d[0] * DEG, d[1] * DEG);
        Ok([dec.cos() * ra.cos(), dec.cos() * ra.sin(), dec.sin()])
    };
    Ok(Target { ipl: -1, star: Some(probe.name), radius: 0.0, star_dir: Some(Rc::new(dir)) })
}
