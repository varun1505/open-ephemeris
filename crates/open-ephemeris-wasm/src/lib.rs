//! WebAssembly interface of open-ephemeris.
//!
//! The host (JavaScript) calls one function, `oe_call`, with a function name
//! and encoded arguments, and reads back an encoded result. The encoding is
//! `open_ephemeris::value`. No wasm-bindgen: the glue on the JavaScript side
//! is a few dozen lines.
//!
//! Memory: the host gets buffers with `oe_alloc`, and frees every buffer it
//! was given or handed out with `oe_free`.

use std::rc::Rc;

use open_ephemeris::dispatch;
use open_ephemeris::engine::{self, EngineBody, EphemerisEngine, StateVector};
use open_ephemeris::stars::{self, FileSystem};
use open_ephemeris::state;
use open_ephemeris::value::{decode, encode, Value};
use open_ephemeris::ErrorKind;

#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "env")]
extern "C" {
    /// Ask the host's custom engine for a state. `what`: 0 heliocentric,
    /// 1 Sun barycentric, 2 geocentric Moon. Writes 6 f64 to `out`.
    fn oe_host_engine(what: u32, body: u32, tt: f64, out: *mut f64);
    /// Modification time (ms) of the regular file at a UTF-8 path, or NaN.
    fn oe_host_file_mtime(path: *const u8, len: usize) -> f64;
    /// Read a file as Latin-1 and hand it over as UTF-8 in a buffer the host
    /// got from `oe_alloc`. Returns `(pointer << 32) | length`, or 0.
    fn oe_host_file_read(path: *const u8, len: usize) -> u64;
}

#[cfg(not(target_arch = "wasm32"))]
unsafe fn oe_host_engine(_what: u32, _body: u32, _tt: f64, _out: *mut f64) {}
#[cfg(not(target_arch = "wasm32"))]
unsafe fn oe_host_file_mtime(_path: *const u8, _len: usize) -> f64 {
    f64::NAN
}
#[cfg(not(target_arch = "wasm32"))]
unsafe fn oe_host_file_read(_path: *const u8, _len: usize) -> u64 {
    0
}

/// Files as the host sees them (Node's fs; nothing in a browser).
struct HostFiles;

impl FileSystem for HostFiles {
    fn mtime_ms(&self, path: &str) -> Option<f64> {
        let t = unsafe { oe_host_file_mtime(path.as_ptr(), path.len()) };
        if t.is_nan() { None } else { Some(t) }
    }
    fn read_latin1(&self, path: &str) -> Option<String> {
        let packed = unsafe { oe_host_file_read(path.as_ptr(), path.len()) };
        if packed == 0 {
            return None;
        }
        let (ptr, len) = ((packed >> 32) as usize as *mut u8, (packed & 0xffff_ffff) as usize);
        let bytes = unsafe { Vec::from_raw_parts(ptr, len, len.max(1)) };
        String::from_utf8(bytes).ok()
    }
}

/// Set up the host hooks. The host calls this once after instantiating.
#[no_mangle]
pub extern "C" fn oe_init() {
    stars::set_file_system(Some(Rc::new(HostFiles)));
}

/// Allocate `len` bytes for the host to write into.
#[no_mangle]
pub extern "C" fn oe_alloc(len: usize) -> *mut u8 {
    let mut buf = Vec::<u8>::with_capacity(len.max(1));
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

/// Free a buffer from `oe_alloc` or returned by `oe_call`.
///
/// # Safety
/// `ptr` and `len` must describe such a buffer, not freed before.
#[no_mangle]
pub unsafe extern "C" fn oe_free(ptr: *mut u8, len: usize) {
    drop(Vec::from_raw_parts(ptr, 0, len.max(1)));
}

fn error_kind(kind: ErrorKind) -> &'static str {
    match kind {
        ErrorKind::Type => "type",
        _ => "error",
    }
}

/// An engine whose positions come from the host.
struct HostEngine {
    name: String,
    bodies: Vec<EngineBody>,
    range: (f64, f64),
}

fn host_state(what: u32, body: u32, tt: f64) -> StateVector {
    let mut out = [0.0f64; 6];
    unsafe { oe_host_engine(what, body, tt, out.as_mut_ptr()) };
    StateVector { pos: [out[0], out[1], out[2]], vel: [out[3], out[4], out[5]] }
}

impl EphemerisEngine for HostEngine {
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
        host_state(0, body as u32, tt)
    }
    fn sun_barycentric(&self, tt: f64) -> StateVector {
        host_state(1, 0, tt)
    }
    fn geocentric_moon(&self, tt: f64) -> StateVector {
        host_state(2, 0, tt)
    }
}

/// Calls that only make sense for this binding.
fn host_call(name: &str, args: &[Value]) -> Option<Value> {
    match name {
        // (name, body names, range start, range end): use the host's engine.
        "__set_host_engine" => {
            let bodies = args.get(1).and_then(Value::as_list).unwrap_or(&[]);
            let bodies = bodies.iter().filter_map(|b| b.as_str().and_then(EngineBody::from_name)).collect();
            engine::set_engine(Rc::new(HostEngine {
                name: args.first().and_then(Value::as_str).unwrap_or("custom").to_string(),
                bodies,
                range: (
                    args.get(2).and_then(Value::as_f64).unwrap_or(f64::NEG_INFINITY),
                    args.get(3).and_then(Value::as_f64).unwrap_or(f64::INFINITY),
                ),
            }));
            Some(Value::Null)
        }
        // Forget the observer place, as before any set_topo call.
        "__clear_topo" => {
            state::update(|s| s.topo = None);
            Some(Value::Null)
        }
        "__get_topo" => Some(match state::topo() {
            Some(t) => Value::map(vec![("lon", t.lon.into()), ("lat", t.lat.into()), ("alt", t.alt.into())]),
            None => Value::Null,
        }),
        "__set_default_engine" => {
            engine::set_engine(Rc::new(engine::AstronomyEngine::new()));
            Some(Value::Null)
        }
        // (what, body name, tt): a state from the built-in engine.
        "__default_engine_state" => {
            let e = engine::AstronomyEngine::new();
            let tt = args.get(2).and_then(Value::as_f64).unwrap_or(f64::NAN);
            let s = match args.first().and_then(Value::as_f64).unwrap_or(0.0) as u32 {
                1 => e.sun_barycentric(tt),
                2 => e.geocentric_moon(tt),
                _ => match args.get(1).and_then(Value::as_str).and_then(EngineBody::from_name) {
                    Some(b) => e.heliocentric(b, tt),
                    None => return Some(Value::Null),
                },
            };
            Some(Value::nums(&[s.pos[0], s.pos[1], s.pos[2], s.vel[0], s.vel[1], s.vel[2]]))
        }
        // (what, body name, tt): a state from the active engine, with its caches.
        "__engine_state" => {
            let e = engine::get_engine();
            let tt = args.get(2).and_then(Value::as_f64).unwrap_or(f64::NAN);
            let body = args.get(1).and_then(Value::as_str).and_then(EngineBody::from_name);
            let s = match (args.first().and_then(Value::as_f64).unwrap_or(0.0) as u32, body) {
                (1, _) => e.sun_barycentric(tt),
                (2, _) => e.geocentric_moon(tt),
                (3, Some(b)) => e.barycentric(b, tt),
                (_, Some(b)) => e.heliocentric(b, tt),
                _ => return Some(Value::Null),
            };
            Some(Value::nums(&[s.pos[0], s.pos[1], s.pos[2], s.vel[0], s.vel[1], s.vel[2]]))
        }
        "__engine_info" => {
            let e = engine::get_engine();
            let (a, b) = e.range();
            Some(Value::map(vec![
                ("name", e.name().into()),
                ("bodies", Value::List(e.bodies().iter().map(|b| b.name().into()).collect())),
                ("range", Value::nums(&[a, b])),
            ]))
        }
        _ => None,
    }
}

/// Call an API function.
///
/// `name` is UTF-8; `args` is an encoded list. Returns a buffer packed as
/// `(pointer << 32) | length`. Its first byte is 0 for a result and 1 for an
/// error; the rest is an encoded value. An error is a map `{ kind, message }`.
///
/// # Safety
/// The pointers must describe readable buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn oe_call(name: *const u8, name_len: usize, args: *const u8, args_len: usize) -> u64 {
    let name = std::str::from_utf8(std::slice::from_raw_parts(name, name_len)).unwrap_or("");
    let args = std::slice::from_raw_parts(args, args_len);
    let result = decode(args).and_then(|v| {
        let list = match &v {
            Value::List(items) => items.as_slice(),
            _ => &[],
        };
        match host_call(name, list) {
            Some(v) => Ok(v),
            None => dispatch::call(name, list),
        }
    });
    let mut out = Vec::with_capacity(64);
    match result {
        Ok(v) => {
            out.push(0);
            encode(&v, &mut out);
        }
        Err(e) => {
            out.push(1);
            encode(&Value::map(vec![("kind", error_kind(e.kind).into()), ("message", e.message.into())]), &mut out);
        }
    }
    out.shrink_to_fit();
    let len = out.len();
    let ptr = out.as_mut_ptr();
    std::mem::forget(out);
    ((ptr as u64) << 32) | len as u64
}
