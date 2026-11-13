//! Fixed stars: catalogue records, name lookup, and apparent positions.
//!
//! A star moves on a straight line through space (space motion) from its
//! catalogue position at J2000: proper motion and radial velocity give the
//! velocity, the parallax gives the distance. The observer-to-star vector
//! then gets light deflection by the Sun and aberration, and the shared
//! swe_calc output pipeline adds precession, nutation, sidereal, xyz, speeds.
//! Formulas: Explanatory Supplement to the Astronomical Almanac (3rd ed.,
//! ch. 7), and IERS Conventions 2010 for the frame bias.
//!
//! Two catalogue sources:
//! - a `sefstars.txt` file in the user's ephemeris path (the file sweph
//!   users already have), parsed from its documented CSV layout;
//! - otherwise the built-in catalogue in stars_data.rs, built from
//!   public data by scripts/build-stars.mjs.

use std::cell::{OnceCell, RefCell};
use std::rc::Rc;

use crate::apparent::{aberrate, deflect};
use crate::calc::{calc_custom_tt, f, observer_state, CalcResult};
use crate::engine::{get_engine, EngineBody};
use crate::math::{add, cross, norm, scale, sub, Vec3, DEG, J2000, KM_PER_AU};
use crate::stars_data::STAR_DATA;
use crate::stars_fk4::fk4_to_fk5;
use crate::state;
use crate::Result;

#[derive(Debug, Clone)]
pub struct StarRecord {
    /// Traditional name, may be empty.
    pub name: String,
    /// Nomenclature (Bayer/Flamsteed or catalogue id), e.g. "alVir".
    pub nom: String,
    /// Catalogue frame: 'ICRS', '2000' (FK5 / mean J2000) or '1950' (FK4).
    pub frame: String,
    /// Right ascension and declination at J2000, degrees.
    pub ra: f64,
    pub dec: f64,
    /// Proper motion, mas/yr; RA motion already multiplied by cos(dec).
    pub pmra: f64,
    pub pmdec: f64,
    /// Radial velocity, km/s.
    pub rv: f64,
    /// Parallax, mas.
    pub plx: f64,
    pub mag: f64,
    /// True when the file line had too few fields.
    pub incomplete: bool,
    /// Result of `star_motion`, kept after the first call. Do not change the
    /// other fields after that call.
    motion: OnceCell<StarMotion>,
}

impl StarRecord {
    /// A complete record.
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        name: &str, nom: &str, frame: &str, ra: f64, dec: f64, pmra: f64, pmdec: f64, rv: f64, plx: f64, mag: f64,
    ) -> Self {
        StarRecord {
            name: name.to_string(),
            nom: nom.to_string(),
            frame: frame.to_string(),
            ra,
            dec,
            pmra,
            pmdec,
            rv,
            plx,
            mag,
            incomplete: false,
            motion: OnceCell::new(),
        }
    }

    /// A record for a file line with too few fields.
    fn new_incomplete(name: &str, nom: &str) -> Self {
        let mut r = StarRecord::new(name, nom, "", 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        r.incomplete = true;
        r
    }
}

/// Compares the catalogue fields. The cached motion is not part of the value.
impl PartialEq for StarRecord {
    fn eq(&self, o: &Self) -> bool {
        self.name == o.name
            && self.nom == o.nom
            && self.frame == o.frame
            && self.ra == o.ra
            && self.dec == o.dec
            && self.pmra == o.pmra
            && self.pmdec == o.pmdec
            && self.rv == o.rv
            && self.plx == o.plx
            && self.mag == o.mag
            && self.incomplete == o.incomplete
    }
}

// --- built-in catalogue ----------------------------------------------------------

/// JavaScript's `Number(text)` for the plain decimal numbers of the catalogue.
fn js_number(s: &str) -> f64 {
    let t = js_trim(s);
    if t.is_empty() {
        return 0.0;
    }
    t.parse::<f64>().unwrap_or(f64::NAN)
}

/// Loader for the built-in star catalogue (see scripts/build-stars.mjs).
///
/// Each line: names (separated by '|'); nomenclature; RA and Dec (ICRS,
/// epoch J2000, degrees); pm RA * cos(dec) and pm Dec (mas/yr); radial
/// velocity (km/s); parallax (mas); V magnitude. One record per name.
pub fn load_builtin_stars() -> Vec<StarRecord> {
    let mut out: Vec<StarRecord> = Vec::new();
    for line in STAR_DATA.split('\n') {
        if line.is_empty() {
            continue;
        }
        let p: Vec<&str> = line.split(';').collect();
        let s = |i: usize| p.get(i).copied().unwrap_or("");
        let n = |i: usize| p.get(i).map_or(f64::NAN, |x| js_number(x));
        for name in s(0).split('|') {
            out.push(StarRecord::new(name, s(1), "ICRS", n(2), n(3), n(4), n(5), n(6), n(7), n(8)));
        }
    }
    out
}

// --- sefstars.txt format ---------------------------------------------------------

/// White space as JavaScript's `String.prototype.trim` defines it.
fn is_js_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}'
            | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}'
    )
}

fn js_trim(s: &str) -> &str {
    s.trim_matches(is_js_space)
}

/// JavaScript's `Number.parseFloat`: the longest leading decimal number, or NaN.
fn js_parse_float(s: &str) -> f64 {
    let s = s.trim_start_matches(is_js_space);
    let b = s.as_bytes();
    let digits = |mut i: usize| {
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
        i
    };
    let mut i = 0;
    if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
        i += 1;
    }
    if s[i..].starts_with("Infinity") {
        return if b[0] == b'-' { f64::NEG_INFINITY } else { f64::INFINITY };
    }
    let start = i;
    i = digits(i);
    let mut count = i - start;
    if i < b.len() && b[i] == b'.' {
        let k = digits(i + 1);
        count += k - (i + 1);
        if count > 0 {
            i = k;
        }
    }
    if count == 0 {
        return f64::NAN;
    }
    if i < b.len() && (b[i] == b'e' || b[i] == b'E') {
        let mut j = i + 1;
        if j < b.len() && (b[j] == b'+' || b[j] == b'-') {
            j += 1;
        }
        let k = digits(j);
        if k > j {
            i = k;
        }
    }
    s[..i].parse::<f64>().unwrap_or(f64::NAN)
}

/// Parse the sefstars.txt CSV layout: name, nomenclature, equinox, RA h m s,
/// Dec d m s, pm RA (mas/yr * cos dec), pm Dec (mas/yr), radial velocity
/// (km/s), parallax (mas), magnitude V, then optional fields we ignore.
/// Lines starting with '#' and blank lines are skipped.
pub fn parse_star_file(text: &str) -> Vec<StarRecord> {
    let mut out: Vec<StarRecord> = Vec::new();
    // Lines end with "\n" or "\r\n".
    let pieces: Vec<&str> = text.split('\n').collect();
    let last = pieces.len() - 1;
    for (i, piece) in pieces.iter().enumerate() {
        let raw = if i < last { piece.strip_suffix('\r').unwrap_or(piece) } else { piece };
        if js_trim(raw).is_empty() || raw.starts_with('#') {
            continue;
        }
        let f: Vec<&str> = raw.split(',').map(js_trim).collect();
        let name = f[0];
        let nom = f.get(1).copied().unwrap_or("");
        if f.len() < 14 {
            out.push(StarRecord::new_incomplete(name, nom));
            continue;
        }
        // `Number.parseFloat(x) || 0`: NaN and both zeros become 0.
        let num = |i: usize| {
            let v = js_parse_float(f[i]);
            if v.is_nan() || v == 0.0 { 0.0 } else { v }
        };
        let ra = (num(3) + num(4) / 60.0 + num(5) / 3600.0) * 15.0;
        let neg = f[6].starts_with('-');
        let dec = (num(6).abs() + num(7) / 60.0 + num(8) / 3600.0) * (if neg { -1.0 } else { 1.0 });
        out.push(StarRecord::new(name, nom, &f[2].to_uppercase(), ra, dec, num(9), num(10), num(11), num(12), num(13)));
    }
    out
}

// --- catalogue and name lookup ------------------------------------------------------

fn squash(s: &str) -> String {
    s.replace(' ', "")
}
fn lower_key(s: &str) -> String {
    squash(s).to_lowercase()
}

/// True when the text starts with an ASCII digit (`/^[0-9]/`).
fn starts_with_digit(s: &str) -> bool {
    s.as_bytes().first().is_some_and(|c| c.is_ascii_digit())
}

/// `Number.parseInt(key, 10)` for a text that starts with a digit.
fn leading_int(s: &str) -> f64 {
    let end = s.bytes().position(|c| !c.is_ascii_digit()).unwrap_or(s.len());
    s[..end].parse::<f64>().unwrap_or(f64::NAN)
}

/// A whole number as JavaScript prints it in a template string.
fn js_int_string(n: f64) -> String {
    if n < 1e21 {
        return format!("{n}");
    }
    if n.is_infinite() {
        return "Infinity".to_string();
    }
    format!("{n:e}").replace('e', "e+")
}

/// The nomenclature without its component number: the first '-' that a digit
/// follows is removed together with that digit (`nom.replace(/-\d/, '')`).
fn without_component(nom: &str) -> String {
    let b = nom.as_bytes();
    for i in 0..b.len().saturating_sub(1) {
        if b[i] == b'-' && b[i + 1].is_ascii_digit() {
            return format!("{}{}", &nom[..i], &nom[i + 2..]);
        }
    }
    nom.to_string()
}

#[derive(Debug, Clone, PartialEq)]
pub struct LookupResult {
    pub rec: Option<Rc<StarRecord>>,
    pub error: String,
}

fn miss(error: String) -> LookupResult {
    LookupResult { rec: None, error }
}

#[derive(Debug, Clone, PartialEq)]
pub struct StarCatalogue {
    pub records: Vec<Rc<StarRecord>>,
    /// Records sorted by nomenclature, consecutive duplicates removed (fixstar2 numbering).
    pub sorted: Vec<Rc<StarRecord>>,
    keys: Vec<String>,
    pub from_file: bool,
}

impl StarCatalogue {
    /// `from_file` selects sweph's exact rules for a sefstars.txt file. The
    /// built-in catalogue prefers exact name matches before prefix matches.
    pub fn new(records: Vec<StarRecord>, from_file: bool) -> Self {
        let records: Vec<Rc<StarRecord>> = records.into_iter().map(Rc::new).collect();
        let keys = records.iter().map(|r| lower_key(&r.name)).collect();
        let mut sorted: Vec<Rc<StarRecord>> = Vec::new();
        for (i, r) in records.iter().enumerate() {
            if i == 0 || records[i - 1].nom != r.nom {
                sorted.push(r.clone());
            }
        }
        // Byte order, like C strcmp; the sort is stable.
        sorted.sort_by(|a, b| a.nom.cmp(&b.nom));
        StarCatalogue { records, sorted, keys, from_file }
    }

    /// swe_fixstar / swe_fixstar_ut / swe_fixstar_mag name rules.
    pub fn lookup_v1(&self, input: &str) -> LookupResult {
        let key = squash(input);
        if key.is_empty() {
            return miss("swe_fixstar(): star name empty".to_string());
        }
        let not_found = || miss(format!("star {input} not found"));
        if starts_with_digit(&key) {
            let n = leading_int(&key);
            return if n >= 1.0 && n <= self.records.len() as f64 {
                self.check(&self.records[n as usize - 1])
            } else {
                not_found()
            };
        }
        let comma = key.find(',');
        if comma == Some(0) {
            let nk = &key[1..];
            let exact = if self.from_file { None } else { self.find_nom(&self.records, nk) };
            let hit = exact.or_else(|| self.records.iter().find(|r| r.nom.starts_with(nk)));
            return match hit {
                Some(r) => self.check(r),
                None => not_found(),
            };
        }
        let tk = match comma {
            Some(c) => key[..c].to_lowercase(),
            None => key.to_lowercase(),
        };
        if !self.from_file {
            if let Some(i) = self.keys.iter().position(|k| *k == tk) {
                return self.check(&self.records[i]);
            }
        }
        match self.keys.iter().position(|k| k.starts_with(&tk)) {
            Some(i) => self.check(&self.records[i]),
            None => not_found(),
        }
    }

    /// swe_fixstar2 family name rules: exact matches only, sorted numbering.
    pub fn lookup_v2(&self, input: &str) -> LookupResult {
        let key = squash(input);
        if key.is_empty() {
            return miss("swe_fixstar(): star name empty".to_string());
        }
        if starts_with_digit(&key) {
            let n = leading_int(&key);
            if n > 0.0 {
                if n <= self.sorted.len() as f64 {
                    return self.check(&self.sorted[n as usize - 1]);
                }
                return miss(format!(
                    "error, swe_fixstar(): sequential fixed star number {} is not available",
                    js_int_string(n)
                ));
            }
        }
        if let Some(comma) = key.find(',') {
            let nk = &key[comma..];
            return match self.find_nom(&self.sorted, &nk[1..]) {
                Some(r) => self.check(r),
                None => miss(format!("error, swe_fixstar(): could not find star name {nk}")),
            };
        }
        let tk = key.to_lowercase();
        // Several records may share a name (Revati is zePsc and zePscA); sweph
        // then takes the one with the lowest designation.
        let mut best: Option<&Rc<StarRecord>> = None;
        for i in 0..self.records.len() {
            if self.keys[i] != tk {
                continue;
            }
            let r = &self.records[i];
            if best.is_none_or(|b| r.nom < b.nom) {
                best = Some(r);
            }
        }
        match best {
            Some(r) => self.check(r),
            None => miss(format!("error, swe_fixstar(): could not find star name {tk}")),
        }
    }

    /// Exact nomenclature match. The built-in catalogue numbers components
    /// ("al-1Cen") where sefstars.txt often does not ("alCen"), so it also
    /// accepts the designation without the component number.
    fn find_nom<'a>(&self, list: &'a [Rc<StarRecord>], nk: &str) -> Option<&'a Rc<StarRecord>> {
        let hit = list.iter().find(|r| r.nom == nk);
        if hit.is_some() || self.from_file {
            return hit;
        }
        list.iter().find(|r| without_component(&r.nom) == nk)
    }

    fn check(&self, rec: &Rc<StarRecord>) -> LookupResult {
        if rec.incomplete {
            return miss(format!("data of star '{},{}' incomplete", rec.name, rec.nom));
        }
        LookupResult { rec: Some(rec.clone()), error: String::new() }
    }
}

// --- catalogue selection -------------------------------------------------------------

/// Access to files outside the library (the user's sefstars.txt).
pub trait FileSystem {
    /// Modification time of a regular file, in milliseconds. None if it does not exist or is not a file.
    fn mtime_ms(&self, path: &str) -> Option<f64>;
    /// The file's bytes decoded as Latin-1. None if it cannot be read.
    fn read_latin1(&self, path: &str) -> Option<String>;
}

/// Files read with `std::fs`.
#[cfg(not(target_arch = "wasm32"))]
struct StdFileSystem;

#[cfg(not(target_arch = "wasm32"))]
impl FileSystem for StdFileSystem {
    fn mtime_ms(&self, path: &str) -> Option<f64> {
        let meta = std::fs::metadata(path).ok()?;
        if !meta.is_file() {
            return None;
        }
        let ms = |d: std::time::Duration| d.as_secs() as f64 * 1000.0 + d.subsec_nanos() as f64 / 1e6;
        Some(match meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH) {
            Ok(d) => ms(d),
            Err(e) => -ms(e.duration()),
        })
    }

    fn read_latin1(&self, path: &str) -> Option<String> {
        let bytes = std::fs::read(path).ok()?;
        Some(bytes.iter().map(|&b| b as char).collect())
    }
}

/// The file system used until `set_file_system` is called: `std::fs`, or
/// none on WebAssembly, where there are no files.
pub fn default_file_system() -> Option<Rc<dyn FileSystem>> {
    #[cfg(not(target_arch = "wasm32"))]
    {
        Some(Rc::new(StdFileSystem))
    }
    #[cfg(target_arch = "wasm32")]
    {
        None
    }
}

struct CachedFile {
    file: String,
    mtime: f64,
    cat: Option<Rc<StarCatalogue>>,
}

thread_local! {
    static BUILTIN: RefCell<Option<Rc<StarCatalogue>>> = const { RefCell::new(None) };
    static FILE_SYSTEM: RefCell<Option<Rc<dyn FileSystem>>> = RefCell::new(default_file_system());
    static FILE_CACHE: RefCell<Vec<CachedFile>> = const { RefCell::new(Vec::new()) };
}

/// Replace the file system used to find star files. None means no files are read.
/// Star files read before the call are forgotten.
pub fn set_file_system(fs: Option<Rc<dyn FileSystem>>) {
    FILE_SYSTEM.with(|f| *f.borrow_mut() = fs);
    FILE_CACHE.with(|c| c.borrow_mut().clear());
}

/// The user's sefstars.txt from the ephemeris path, if there is one.
fn file_catalogue() -> Option<Rc<StarCatalogue>> {
    let path = state::ephe_path();
    if path.is_empty() {
        return None;
    }
    let fs = FILE_SYSTEM.with(|f| f.borrow().clone())?;
    // sweph accepts several directories separated by ':' (';' on Windows).
    let sep = if path.contains(';') { ';' } else { ':' };
    for d in path.split(sep).filter(|d| !d.is_empty()) {
        let file = format!("{}/sefstars.txt", d.trim_end_matches(['\\', '/']));
        let Some(mtime) = fs.mtime_ms(&file) else { continue };
        let hit = FILE_CACHE.with(|c| c.borrow().iter().find(|e| e.file == file).map(|e| (e.mtime, e.cat.clone())));
        if let Some((m, cat)) = hit {
            if m == mtime {
                return cat;
            }
        }
        let cat = fs.read_latin1(&file).map(|text| Rc::new(StarCatalogue::new(parse_star_file(&text), true)));
        FILE_CACHE.with(|c| {
            let mut c = c.borrow_mut();
            let entry = CachedFile { file: file.clone(), mtime, cat: cat.clone() };
            match c.iter().position(|e| e.file == file) {
                Some(i) => c[i] = entry,
                None => c.push(entry),
            }
        });
        if cat.is_some() {
            return cat;
        }
    }
    None
}

/// The catalogue in use: the user's file if present, else the built-in one.
pub fn active_catalogue() -> Rc<StarCatalogue> {
    if let Some(f) = file_catalogue() {
        return f;
    }
    if let Some(b) = BUILTIN.with(|b| b.borrow().clone()) {
        return b;
    }
    let cat = Rc::new(StarCatalogue::new(load_builtin_stars(), false));
    BUILTIN.with(|b| *b.borrow_mut() = Some(cat.clone()));
    cat
}

// --- positions ---------------------------------------------------------------------------

/// Barycentric distance (AU) used when the parallax is zero or unknown.
const NO_PARALLAX_DIST: f64 = 1e9;
/// AU per parsec.
const AU_PER_PC: f64 = 206264.80624709636;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct StarMotion {
    pub r0: Vec3,
    pub v: Vec3,
}

/// Rotation vector from FK5 to ICRS, radians.
const MAS: f64 = DEG / 3.6e6;
const FK5_TO_ICRS: Vec3 = [-26.719998539 * MAS, 25.717134398 * MAS, -8.299815357 * MAS];

/// ICRS barycentric position at J2000 (AU) and velocity (AU/day).
pub fn star_motion(rec: &StarRecord) -> StarMotion {
    *rec.motion.get_or_init(|| compute_motion(rec))
}

fn compute_motion(rec: &StarRecord) -> StarMotion {
    let (mut ra, mut dec, mut pmra, mut pmdec, mut rv, mut plx) = (rec.ra, rec.dec, rec.pmra, rec.pmdec, rec.rv, rec.plx);
    if rec.frame == "1950" {
        let k = fk4_to_fk5(ra, dec, pmra, pmdec, rv, plx);
        (ra, dec, pmra, pmdec, rv, plx) = (k.ra, k.dec, k.pmra, k.pmdec, k.rv, k.plx);
    }
    let a = ra * DEG;
    let d = dec * DEG;
    let (ca, sa, cd, sd) = (a.cos(), a.sin(), d.cos(), d.sin());
    let u: Vec3 = [cd * ca, cd * sa, sd];
    let e_ra: Vec3 = [-sa, ca, 0.0];
    let e_dec: Vec3 = [-sd * ca, -sd * sa, cd];
    let dist = if plx > 0.0 { AU_PER_PC / (plx / 1000.0) } else { NO_PARALLAX_DIST };
    // mas/yr to radians per day.
    let k = DEG / 3.6e6 / 365.25;
    let vr = rv * 86400.0 / KM_PER_AU;
    let mut r0 = scale(u, dist);
    let mut v = add(add(scale(e_ra, pmra * k * dist), scale(e_dec, pmdec * k * dist)), scale(u, vr));
    if rec.frame != "ICRS" {
        // FK5 (J2000) to ICRS: a small fixed rotation r' = r + w x r. The
        // vector w was measured from sweph's output for test stars spread over
        // the sky (residual below 1e-5 mas), so '2000' entries agree with it.
        r0 = add(r0, cross(FK5_TO_ICRS, r0));
        v = add(v, cross(FK5_TO_ICRS, v));
    }
    StarMotion { r0, v }
}

/// Apparent observer-to-star vector in the ICRS (AU), for the normalised flags.
fn star_icrs(rec: &StarRecord, tt: f64, flags: i32) -> Vec3 {
    let StarMotion { r0, v } = star_motion(rec);
    let obs = observer_state(tt, flags);
    let r = add(r0, scale(v, tt - J2000));
    let rel = sub(r, obs.pos);
    let dist = norm(rel);
    let mut p = scale(rel, 1.0 / dist);
    if flags & f::NOGDEFL == 0 {
        let sun = get_engine().barycentric(EngineBody::Sun, tt).pos;
        p = deflect(p, sub(r, sun), sub(obs.pos, sun));
    }
    if flags & f::NOABERR == 0 {
        p = aberrate(p, obs.vel);
    }
    scale(p, dist)
}

/// Star position on TT with swe_calc flags. Speeds only with SEFLG_SPEED, as in sweph.
pub fn star_calc_tt(rec: &StarRecord, tt: f64, iflag: i32) -> Result<CalcResult> {
    let work = if iflag & f::SPEED != 0 { iflag } else { iflag & !f::SPEED3 };
    let r = calc_custom_tt(tt, work, &|t, fl| Ok(star_icrs(rec, t, fl)))?;
    Ok(CalcResult { flag: iflag, error: String::new(), data: r.data })
}
