//! The swappable part of open-ephemeris: a source of geometric positions.

pub mod astronomy;
pub mod jpl;

use std::cell::RefCell;
use std::rc::Rc;

use crate::math::{add, Vec3};
use crate::memo::Memo;

pub use astronomy::AstronomyEngine;
pub use jpl::JplEngine;

/// Bodies an engine can be asked for. Everything else (nodes, apogees, stars,
/// houses, ayanamsas) is computed from these by the core.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum EngineBody {
    Sun,
    Moon,
    Mercury,
    Venus,
    Earth,
    Mars,
    Jupiter,
    Saturn,
    Uranus,
    Neptune,
    Pluto,
}

impl EngineBody {
    pub const ALL: [EngineBody; 11] = [
        EngineBody::Sun, EngineBody::Moon, EngineBody::Mercury, EngineBody::Venus, EngineBody::Earth,
        EngineBody::Mars, EngineBody::Jupiter, EngineBody::Saturn, EngineBody::Uranus, EngineBody::Neptune,
        EngineBody::Pluto,
    ];

    pub fn name(self) -> &'static str {
        match self {
            EngineBody::Sun => "Sun",
            EngineBody::Moon => "Moon",
            EngineBody::Mercury => "Mercury",
            EngineBody::Venus => "Venus",
            EngineBody::Earth => "Earth",
            EngineBody::Mars => "Mars",
            EngineBody::Jupiter => "Jupiter",
            EngineBody::Saturn => "Saturn",
            EngineBody::Uranus => "Uranus",
            EngineBody::Neptune => "Neptune",
            EngineBody::Pluto => "Pluto",
        }
    }

    pub fn from_name(name: &str) -> Option<EngineBody> {
        EngineBody::ALL.iter().copied().find(|b| b.name() == name)
    }

    fn index(self) -> usize {
        self as usize
    }
}

/// Position and velocity of a body.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct StateVector {
    /// Position in AU.
    pub pos: Vec3,
    /// Velocity in AU per day.
    pub vel: Vec3,
}

pub const ZERO_STATE: StateVector = StateVector { pos: [0.0; 3], vel: [0.0; 3] };

/// A source of geometric positions.
///
/// All vectors are in the ICRF (J2000 mean equator), geometric (no light time,
/// no aberration), at the given TT Julian day. The core applies every
/// correction on top of this.
pub trait EphemerisEngine {
    /// Short name of the engine. `get_current_file_data().path` reports it.
    fn name(&self) -> String;
    /// Bodies this engine supports.
    fn bodies(&self) -> Vec<EngineBody> {
        EngineBody::ALL.to_vec()
    }
    /// Valid TT Julian day range, inclusive.
    fn range(&self) -> (f64, f64);
    /// Heliocentric state. heliocentric(Sun) is zero.
    fn heliocentric(&self, body: EngineBody, tt: f64) -> StateVector;
    /// The Sun relative to the solar system barycentre. Changes slowly; the core interpolates it.
    fn sun_barycentric(&self, tt: f64) -> StateVector;
    /// Geocentric Moon.
    fn geocentric_moon(&self, tt: f64) -> StateVector;
}

/// Spacing of the grid the Sun's barycentric offset is interpolated on, days.
const SUN_GRID: f64 = 0.5;

/// What the core sees: an engine plus barycentric states built from it, with
/// small caches. One calculation asks for the same Earth and Sun states
/// several times (observer, light deflection, ayanamsa), and the Sun's
/// barycentric offset changes slowly enough to interpolate linearly on a
/// half-day grid (error below 1e-9 AU).
pub struct ResolvedEngine {
    raw: Rc<dyn EphemerisEngine>,
    /// Changes every time `set_engine` is called. Caches built on engine
    /// results compare it to know when to start over.
    pub id: u64,
    helio: Vec<RefCell<Memo<f64, StateVector>>>,
    sun_node: RefCell<Memo<f64, StateVector>>,
    moon: RefCell<Memo<f64, StateVector>>,
}

fn lookup(cache: &RefCell<Memo<f64, StateVector>>, k: f64, f: impl FnOnce() -> StateVector) -> StateVector {
    if let Some(v) = cache.borrow().get(k) {
        return v;
    }
    let v = f();
    cache.borrow_mut().put(k, v);
    v
}

impl ResolvedEngine {
    fn new(raw: Rc<dyn EphemerisEngine>, id: u64) -> Self {
        ResolvedEngine {
            raw,
            id,
            helio: EngineBody::ALL.iter().map(|_| RefCell::new(Memo::new(24))).collect(),
            sun_node: RefCell::new(Memo::new(8)),
            moon: RefCell::new(Memo::new(24)),
        }
    }

    pub fn name(&self) -> String {
        self.raw.name()
    }

    pub fn bodies(&self) -> Vec<EngineBody> {
        self.raw.bodies()
    }

    pub fn range(&self) -> (f64, f64) {
        self.raw.range()
    }

    /// The engine as it was passed to `set_engine`.
    pub fn raw(&self) -> Rc<dyn EphemerisEngine> {
        self.raw.clone()
    }

    pub fn heliocentric(&self, body: EngineBody, tt: f64) -> StateVector {
        lookup(&self.helio[body.index()], tt, || self.raw.heliocentric(body, tt))
    }

    fn sun_at_node(&self, k: f64) -> StateVector {
        lookup(&self.sun_node, k, || self.raw.sun_barycentric(k * SUN_GRID))
    }

    pub fn sun_barycentric(&self, tt: f64) -> StateVector {
        let x = tt / SUN_GRID;
        let k = x.floor();
        let f = x - k;
        let a = self.sun_at_node(k);
        let b = self.sun_at_node(k + 1.0);
        let lerp = |u: Vec3, v: Vec3| -> Vec3 {
            [u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f, u[2] + (v[2] - u[2]) * f]
        };
        StateVector { pos: lerp(a.pos, b.pos), vel: lerp(a.vel, b.vel) }
    }

    pub fn geocentric_moon(&self, tt: f64) -> StateVector {
        lookup(&self.moon, tt, || self.raw.geocentric_moon(tt))
    }

    /// State relative to the solar system barycentre, at a TT Julian day.
    pub fn barycentric(&self, body: EngineBody, tt: f64) -> StateVector {
        let s = self.sun_barycentric(tt);
        if body == EngineBody::Sun {
            return s;
        }
        let h = self.heliocentric(body, tt);
        StateVector { pos: add(h.pos, s.pos), vel: add(h.vel, s.vel) }
    }
}

thread_local! {
    static NEXT_ID: RefCell<u64> = const { RefCell::new(1) };
    static CURRENT: RefCell<Rc<ResolvedEngine>> =
        RefCell::new(Rc::new(ResolvedEngine::new(Rc::new(AstronomyEngine::new()), 0)));
}

/// The engine all calculations use, wrapped with caches and barycentric states.
/// Its `name` and `range` tell you the source and valid TT dates.
pub fn get_engine() -> Rc<ResolvedEngine> {
    CURRENT.with(|c| c.borrow().clone())
}

/// Replace the source of planet positions. Affects every later call on this thread.
/// The default is `AstronomyEngine`.
pub fn set_engine(engine: Rc<dyn EphemerisEngine>) {
    let id = NEXT_ID.with(|n| {
        let mut n = n.borrow_mut();
        let id = *n;
        *n += 1;
        id
    });
    CURRENT.with(|c| *c.borrow_mut() = Rc::new(ResolvedEngine::new(engine, id)));
}
