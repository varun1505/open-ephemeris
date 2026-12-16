//! Engine that reads a NASA JPL planetary ephemeris (DE440, DE440s, DE441 and
//! others) from an SPK file (`.bsp`).
//!
//! JPL ephemerides are produced by the US government and are in the public
//! domain. Download them from
//! <https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/>.
//!
//! The reader follows NAIF's published formats:
//! - DAF, the container: "DAF Required Reading" (daf.req).
//! - SPK segment types 2 (Chebyshev, position only) and 3 (Chebyshev,
//!   position and velocity): "SPK Required Reading" (spk.req).
//!
//! The file keeps positions of the planet-system barycentres relative to the
//! solar system barycentre, and the Earth and Moon relative to the Earth-Moon
//! barycentre. This engine chains segments together to get each body. Mars to
//! Pluto are the barycentres of their systems, as in the Swiss Ephemeris.
//!
//! JPL files use TDB. The engine converts TT to TDB with the usual two-term
//! series (Explanatory Supplement 1992, eq. 2.222-1). The difference is under
//! 2 ms.

use std::collections::HashMap;

use crate::engine::{EngineBody, EphemerisEngine, StateVector, ZERO_STATE};
use crate::error::{Error, Result};
use crate::math::{Vec3, J2000};

/// Kilometres per astronomical unit (IAU 2012).
const KM_PER_AU: f64 = 149_597_870.700;
const SECONDS_PER_DAY: f64 = 86_400.0;
/// Bytes per DAF record.
const RECORD: usize = 1024;

// NAIF ids.
const SSB: i32 = 0;
const EMB: i32 = 3;
const SUN: i32 = 10;
const MOON: i32 = 301;
const EARTH: i32 = 399;

/// One SPK segment that this engine can read.
#[derive(Debug, Clone)]
struct Segment {
    center: i32,
    /// Coverage, TDB seconds past J2000.
    start: f64,
    end: f64,
    /// 2: position only. 3: position and velocity.
    kind: i32,
    /// Start of the first record, seconds past J2000.
    init: f64,
    /// Length of each record, seconds.
    intlen: f64,
    /// Doubles per record.
    rsize: usize,
    /// Number of records.
    n: usize,
    /// Byte offset of the first record in the file.
    offset: usize,
}

impl Segment {
    /// State relative to `center`, in km and km/s.
    fn state(&self, file: &[u8], little: bool, et: f64) -> ([f64; 3], [f64; 3]) {
        let mut i = ((et - self.init) / self.intlen).floor();
        if i < 0.0 {
            i = 0.0;
        }
        let i = (i as usize).min(self.n - 1);
        let base = self.offset + i * self.rsize * 8;
        // The file was checked when it was loaded, so every read is in bounds.
        let rec = |k: usize| -> f64 {
            let b: [u8; 8] = file[base + k * 8..base + k * 8 + 8].try_into().unwrap();
            if little { f64::from_le_bytes(b) } else { f64::from_be_bytes(b) }
        };
        let mid = rec(0);
        let radius = rec(1);
        let s = (et - mid) / radius;
        let comps = if self.kind == 3 { 6 } else { 3 };
        let ncoef = (self.rsize - 2) / comps;

        // Chebyshev polynomials T_k(s) and their derivatives.
        let mut t = [0.0f64; 64];
        let mut dt = [0.0f64; 64];
        let ncoef = ncoef.min(t.len());
        t[0] = 1.0;
        dt[0] = 0.0;
        if ncoef > 1 {
            t[1] = s;
            dt[1] = 1.0;
        }
        for k in 2..ncoef {
            t[k] = 2.0 * s * t[k - 1] - t[k - 2];
            dt[k] = 2.0 * t[k - 1] + 2.0 * s * dt[k - 1] - dt[k - 2];
        }

        let mut pos = [0.0; 3];
        let mut vel = [0.0; 3];
        let sum = |first: usize, poly: &[f64]| -> f64 { (0..ncoef).map(|k| rec(first + k) * poly[k]).sum() };
        for c in 0..3 {
            pos[c] = sum(2 + c * ncoef, &t);
            vel[c] = if self.kind == 3 { sum(2 + (3 + c) * ncoef, &t) } else { sum(2 + c * ncoef, &dt) / radius };
        }
        (pos, vel)
    }
}

/// Reads numbers from the file in its byte order.
struct Reader<'a> {
    bytes: &'a [u8],
    little: bool,
}

impl Reader<'_> {
    fn i32_at(&self, off: usize) -> Result<i32> {
        let b: [u8; 4] = self.slice(off, 4)?.try_into().unwrap();
        Ok(if self.little { i32::from_le_bytes(b) } else { i32::from_be_bytes(b) })
    }
    fn f64_at(&self, off: usize) -> Result<f64> {
        let b: [u8; 8] = self.slice(off, 8)?.try_into().unwrap();
        Ok(if self.little { f64::from_le_bytes(b) } else { f64::from_be_bytes(b) })
    }
    /// The `word`-th double of the file, counted from 1 as in DAF addresses.
    fn word(&self, word: usize) -> Result<f64> {
        self.f64_at((word - 1) * 8)
    }
    fn slice(&self, off: usize, len: usize) -> Result<&[u8]> {
        self.bytes.get(off..off + len).ok_or_else(|| Error::other("JPL file: unexpected end of file"))
    }
}

/// Engine backed by a JPL ephemeris file.
pub struct JplEngine {
    name: String,
    /// The whole file. Records are read from it when needed.
    file: Vec<u8>,
    little: bool,
    /// Segments by target, sorted by start time.
    segments: HashMap<i32, Vec<Segment>>,
    bodies: Vec<EngineBody>,
    range: (f64, f64),
}

/// The NAIF ids that can stand for a body, best first.
fn naif_ids(body: EngineBody) -> &'static [i32] {
    match body {
        EngineBody::Sun => &[SUN],
        EngineBody::Moon => &[MOON],
        EngineBody::Earth => &[EARTH],
        EngineBody::Mercury => &[199, 1],
        EngineBody::Venus => &[299, 2],
        EngineBody::Mars => &[4],
        EngineBody::Jupiter => &[5],
        EngineBody::Saturn => &[6],
        EngineBody::Uranus => &[7],
        EngineBody::Neptune => &[8],
        EngineBody::Pluto => &[9],
    }
}

/// TT Julian day to TDB seconds past J2000.
fn tt_to_et(tt: f64) -> f64 {
    let g = (357.53 + 0.985_600_28 * (tt - J2000)).to_radians();
    (tt - J2000) * SECONDS_PER_DAY + 0.001_657 * g.sin() + 0.000_014 * (2.0 * g).sin()
}

impl JplEngine {
    /// Read a JPL SPK file (`.bsp`) from its bytes.
    ///
    /// The file must hold the Sun, the Earth and the Moon. Planets it does not
    /// hold are left out of `bodies()`.
    pub fn from_bytes(bytes: &[u8]) -> Result<JplEngine> {
        Self::from_vec(bytes.to_vec())
    }

    /// Like `from_bytes`, but takes the bytes without copying them.
    pub fn from_vec(file: Vec<u8>) -> Result<JplEngine> {
        let bytes = file.as_slice();
        if bytes.len() < RECORD || &bytes[0..7] != b"DAF/SPK" {
            return Err(Error::other("JPL file: not an SPK file (it should start with DAF/SPK)"));
        }
        let little = match &bytes[88..96] {
            b"LTL-IEEE" => true,
            b"BIG-IEEE" => false,
            // Old files have no format string. ND is 2 in every SPK file.
            _ => i32::from_le_bytes(bytes[8..12].try_into().unwrap()) == 2,
        };
        let r = Reader { bytes, little };
        let nd = r.i32_at(8)? as usize;
        let ni = r.i32_at(12)? as usize;
        if nd != 2 || ni != 6 {
            return Err(Error::other(format!("JPL file: unexpected summary format ND={nd} NI={ni}")));
        }
        let name = String::from_utf8_lossy(&bytes[16..76]).trim().to_string();
        let summary_words = nd + ni.div_ceil(2);

        let mut segments: HashMap<i32, Vec<Segment>> = HashMap::new();
        let mut record = r.i32_at(76)? as usize;
        let mut guard = 0;
        while record > 0 {
            guard += 1;
            if guard > 100_000 {
                return Err(Error::other("JPL file: summary records form a loop"));
            }
            let base = (record - 1) * RECORD;
            let next = r.f64_at(base)? as usize;
            let nsum = r.f64_at(base + 16)? as usize;
            for k in 0..nsum {
                let off = base + 24 + k * summary_words * 8;
                let start = r.f64_at(off)?;
                let end = r.f64_at(off + 8)?;
                let ints = off + 16;
                let target = r.i32_at(ints)?;
                let center = r.i32_at(ints + 4)?;
                let frame = r.i32_at(ints + 8)?;
                let kind = r.i32_at(ints + 12)?;
                let first = r.i32_at(ints + 16)? as usize;
                let last = r.i32_at(ints + 20)? as usize;
                // Frame 1 is J2000, which NAIF uses for the ICRF.
                if frame != 1 || !(kind == 2 || kind == 3) || last < first + 3 {
                    continue;
                }
                let init = r.word(last - 3)?;
                let intlen = r.word(last - 2)?;
                let rsize = r.word(last - 1)? as usize;
                let n = r.word(last)? as usize;
                let comps = if kind == 3 { 6 } else { 3 };
                if n == 0 || rsize < 2 + comps || (rsize - 2) % comps != 0 || first + rsize * n > last - 3 {
                    return Err(Error::other(format!("JPL file: bad segment for body {target}")));
                }
                if (last - 4) * 8 > bytes.len() || !(intlen > 0.0) {
                    return Err(Error::other(format!("JPL file: bad segment for body {target}")));
                }
                segments.entry(target).or_default().push(Segment {
                    center, start, end, kind, init, intlen, rsize, n, offset: (first - 1) * 8,
                });
            }
            record = next;
        }
        for list in segments.values_mut() {
            list.sort_by(|a, b| a.start.total_cmp(&b.start));
        }

        let mut engine = JplEngine { name: format!("jpl:{name}"), file: Vec::new(), little, segments, bodies: Vec::new(), range: (0.0, 0.0) };
        for required in [EngineBody::Sun, EngineBody::Earth, EngineBody::Moon] {
            if engine.coverage(required).is_none() {
                return Err(Error::other(format!("JPL file: it has no data for the {}", required.name())));
            }
        }
        // The core needs the Sun, the Earth and the Moon for every
        // calculation, so their common coverage is the engine's range.
        let mut lo = f64::NEG_INFINITY;
        let mut hi = f64::INFINITY;
        for b in [EngineBody::Sun, EngineBody::Earth, EngineBody::Moon] {
            let (a, z) = engine.coverage(b).unwrap();
            lo = lo.max(a);
            hi = hi.min(z);
        }
        if lo >= hi {
            return Err(Error::other("JPL file: the Sun, Earth and Moon cover no common dates"));
        }
        engine.bodies = EngineBody::ALL
            .iter()
            .copied()
            .filter(|&b| engine.coverage(b).is_some_and(|(a, z)| a <= lo && z >= hi))
            .collect();
        // Seconds to TT Julian days, a second inside to stay clear of the TDB offset.
        engine.range = (J2000 + (lo + 1.0) / SECONDS_PER_DAY, J2000 + (hi - 1.0) / SECONDS_PER_DAY);
        engine.file = file;
        Ok(engine)
    }

    /// Read a JPL SPK file (`.bsp`) from a path.
    pub fn open(path: &str) -> Result<JplEngine> {
        let bytes = std::fs::read(path).map_err(|e| Error::other(format!("JPL file: cannot read {path}: {e}")))?;
        Self::from_vec(bytes)
    }

    /// The NAIF id the file uses for a body, if any.
    fn id_of(&self, body: EngineBody) -> Option<i32> {
        naif_ids(body).iter().copied().find(|id| self.chain_coverage(*id).is_some())
    }

    /// Seconds past J2000 for which a body's whole chain down to the
    /// barycentre has data. Segments of one target are assumed to join up.
    fn chain_coverage(&self, id: i32) -> Option<(f64, f64)> {
        let mut id = id;
        let mut lo = f64::NEG_INFINITY;
        let mut hi = f64::INFINITY;
        for _ in 0..16 {
            if id == SSB {
                return Some((lo, hi));
            }
            let list = self.segments.get(&id)?;
            lo = lo.max(list.first()?.start);
            hi = hi.min(list.iter().map(|s| s.end).fold(f64::NEG_INFINITY, f64::max));
            id = list[0].center;
        }
        None
    }

    fn coverage(&self, body: EngineBody) -> Option<(f64, f64)> {
        self.id_of(body).and_then(|id| self.chain_coverage(id))
    }

    /// The segment of a target that covers a time. Outside the data, the nearest one.
    fn segment(&self, id: i32, et: f64) -> Option<&Segment> {
        let list = self.segments.get(&id)?;
        list.iter().rev().find(|s| s.start <= et).or(list.first())
    }

    /// State of a NAIF id relative to the solar system barycentre, km and km/s.
    fn barycentric_km(&self, id: i32, et: f64) -> ([f64; 3], [f64; 3]) {
        let mut pos = [0.0; 3];
        let mut vel = [0.0; 3];
        let mut id = id;
        for _ in 0..16 {
            if id == SSB {
                return (pos, vel);
            }
            let Some(seg) = self.segment(id, et) else { break };
            let (p, v) = seg.state(&self.file, self.little, et);
            for i in 0..3 {
                pos[i] += p[i];
                vel[i] += v[i];
            }
            id = seg.center;
        }
        ([f64::NAN; 3], [f64::NAN; 3])
    }

    fn barycentric(&self, body: EngineBody, tt: f64) -> StateVector {
        match self.id_of(body) {
            Some(id) => to_au(self.barycentric_km(id, tt_to_et(tt))),
            None => StateVector { pos: [f64::NAN; 3], vel: [f64::NAN; 3] },
        }
    }
}

/// km and km/s to AU and AU/day.
fn to_au((p, v): ([f64; 3], [f64; 3])) -> StateVector {
    let pos: Vec3 = [p[0] / KM_PER_AU, p[1] / KM_PER_AU, p[2] / KM_PER_AU];
    let k = SECONDS_PER_DAY / KM_PER_AU;
    StateVector { pos, vel: [v[0] * k, v[1] * k, v[2] * k] }
}

fn sub(a: StateVector, b: StateVector) -> StateVector {
    StateVector {
        pos: [a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]],
        vel: [a.vel[0] - b.vel[0], a.vel[1] - b.vel[1], a.vel[2] - b.vel[2]],
    }
}

impl EphemerisEngine for JplEngine {
    fn name(&self) -> String {
        self.name.clone()
    }
    fn bodies(&self) -> Vec<EngineBody> {
        self.bodies.clone()
    }
    fn range(&self) -> (f64, f64) {
        self.range
    }
    fn heliocentric(&self, body: EngineBody, tt: f64) -> StateVector {
        if body == EngineBody::Sun {
            return ZERO_STATE;
        }
        sub(self.barycentric(body, tt), self.barycentric(EngineBody::Sun, tt))
    }
    fn sun_barycentric(&self, tt: f64) -> StateVector {
        self.barycentric(EngineBody::Sun, tt)
    }
    fn geocentric_moon(&self, tt: f64) -> StateVector {
        // Both relative to the Earth-Moon barycentre: skip the long chain.
        let et = tt_to_et(tt);
        match (self.segment(MOON, et), self.segment(EARTH, et)) {
            (Some(m), Some(e)) if m.center == EMB && e.center == EMB => {
                let (mp, mv) = m.state(&self.file, self.little, et);
                let (ep, ev) = e.state(&self.file, self.little, et);
                to_au((
                    [mp[0] - ep[0], mp[1] - ep[1], mp[2] - ep[2]],
                    [mv[0] - ev[0], mv[1] - ev[1], mv[2] - ev[2]],
                ))
            }
            _ => sub(self.barycentric(EngineBody::Moon, tt), self.barycentric(EngineBody::Earth, tt)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_other_files() {
        assert!(JplEngine::from_bytes(b"hello").is_err());
        assert!(JplEngine::from_bytes(&[0u8; 2048]).is_err());
    }

    #[test]
    fn chebyshev_velocity_is_derivative() {
        // One type-2 record: x = s^2 (T0/2 + T2/2), y = s, z = 1, radius 10 s.
        let seg = Segment {
            center: 0, start: -10.0, end: 10.0, kind: 2, init: -10.0, intlen: 20.0,
            rsize: 2 + 3 * 3, n: 1, offset: 0,
        };
        let data = [0.0, 10.0, 0.5, 0.0, 0.5, 0.0, 1.0, 0.0, 1.0, 0.0, 0.0f64];
        let file: Vec<u8> = data.iter().flat_map(|x| x.to_le_bytes()).collect();
        let (p, v) = seg.state(&file, true, 5.0);
        let s = 0.5;
        assert!((p[0] - s * s).abs() < 1e-15);
        assert!((p[1] - s).abs() < 1e-15);
        assert!((p[2] - 1.0).abs() < 1e-15);
        assert!((v[0] - 2.0 * s / 10.0).abs() < 1e-15);
        assert!((v[1] - 1.0 / 10.0).abs() < 1e-15);
        assert!(v[2].abs() < 1e-15);
    }
}
