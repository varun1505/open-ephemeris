mod common;
use common::*;
use open_ephemeris::calc::CalcResult;
use open_ephemeris::stars::{self, FileSystem, StarCatalogue, StarRecord};
use open_ephemeris::state::{self, SiderealSettings, Topo};
use open_ephemeris::Result;
use serde_json::Value;
use std::cell::{Cell, RefCell};
use std::rc::Rc;

/// Positions go through sin/cos chains.
const TOL: f64 = 1e-9;

fn setup() {
    state::reset_state();
    state::update(|s| {
        s.ephe_path = String::new();
        s.topo = Some(Topo { lon: 73.86, lat: 18.52, alt: 560.0 });
        s.sid = SiderealSettings { mode: 1, bits: 0, t0: 0.0, ayan_t0: 0.0 };
    });
}

fn fields(r: &StarRecord) -> [f64; 7] {
    [r.ra, r.dec, r.pmra, r.pmdec, r.rv, r.plx, r.mag]
}

#[track_caller]
fn check_rec(got: &StarRecord, want: &Value, what: &str) {
    assert_eq!(got.name, want["name"].as_str().unwrap(), "{what}: name");
    assert_eq!(got.nom, want["nom"].as_str().unwrap(), "{what}: nom");
    assert_eq!(got.frame, want["frame"].as_str().unwrap(), "{what}: frame");
    assert_eq!(got.incomplete, want["incomplete"].as_bool().unwrap(), "{what}: incomplete");
    assert_all_close(&fields(got), &nums(&want["num"]), 1e-15, what);
}

fn motion(r: &StarRecord) -> [f64; 6] {
    let m = stars::star_motion(r);
    [m.r0[0], m.r0[1], m.r0[2], m.v[0], m.v[1], m.v[2]]
}

/// A record from the fixture's `{name, nom, frame, num}`.
fn rec_from(v: &Value) -> StarRecord {
    let n = nums(&v["num"]);
    StarRecord::new(v["name"].as_str().unwrap(), v["nom"].as_str().unwrap(), v["frame"].as_str().unwrap(), n[0], n[1], n[2], n[3], n[4], n[5], n[6])
}

#[test]
fn parse_star_file_matches_typescript() {
    let fx = load("stars");
    for c in fx["parse"].as_array().unwrap() {
        let text = c["text"].as_str().unwrap();
        let got = stars::parse_star_file(text);
        let want = c["out"].as_array().unwrap();
        assert_eq!(got.len(), want.len(), "record count for {text:?}");
        for (i, (g, w)) in got.iter().zip(want).enumerate() {
            check_rec(g, w, &format!("parse {text:.20?} record {i}"));
        }
    }
}

#[test]
fn builtin_catalogue_matches_typescript() {
    let fx = load("stars");
    let b = &fx["builtin"];
    let recs = stars::load_builtin_stars();
    assert_eq!(recs.len() as i64, b["count"].as_i64().unwrap());
    let sums: Vec<f64> = (0..7).map(|i| recs.iter().map(|r| fields(r)[i]).sum()).collect();
    // The same numbers added in the same order: the sums are equal to the last bit.
    assert_all_close(&sums, &nums(&b["sums"]), 0.0, "sums");
    let joined = |f: &dyn Fn(&StarRecord) -> &str| recs.iter().map(f).collect::<Vec<_>>().join("|").len() as i64;
    assert_eq!(joined(&|r| &r.name), b["names"].as_i64().unwrap());
    assert_eq!(joined(&|r| &r.nom), b["noms"].as_i64().unwrap());
    for s in b["sample"].as_array().unwrap() {
        let i = s["i"].as_u64().unwrap() as usize;
        check_rec(&recs[i], &s["rec"], &format!("builtin {i}"));
        assert_all_close(&motion(&recs[i]), &nums(&s["motion"]), 1e-13, &format!("builtin motion {i}"));
    }
    let cat = StarCatalogue::new(recs, false);
    assert!(!cat.from_file);
    assert_eq!(cat.sorted.len() as i64, b["sorted"].as_i64().unwrap());
    for s in b["sortedSample"].as_array().unwrap() {
        let r = &cat.sorted[s[0].as_u64().unwrap() as usize];
        assert_eq!((r.name.as_str(), r.nom.as_str()), (s[1].as_str().unwrap(), s[2].as_str().unwrap()), "sorted {s}");
    }
    // The active catalogue is the built-in one, built once.
    setup();
    let a = stars::active_catalogue();
    assert_eq!(a.records.len(), cat.records.len());
    assert!(Rc::ptr_eq(&a, &stars::active_catalogue()));
}

#[track_caller]
fn check_lookups(cat: &StarCatalogue, cases: &Value, what: &str) {
    for c in cases.as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        for (ver, got) in [("v1", cat.lookup_v1(name)), ("v2", cat.lookup_v2(name))] {
            let want = &c[ver];
            let got_rec = got.rec.as_ref().map(|r| vec![r.name.clone(), r.nom.clone()]);
            let want_rec = want["rec"].as_array().map(|a| a.iter().map(|x| x.as_str().unwrap().to_string()).collect::<Vec<_>>());
            assert_eq!(got_rec, want_rec, "{what} {ver} {name:?}: record");
            assert_eq!(got.error, want["error"].as_str().unwrap(), "{what} {ver} {name:?}: error");
        }
    }
}

#[test]
fn lookups_match_typescript() {
    let fx = load("stars");
    let text = fx["fileText"].as_str().unwrap();
    check_lookups(&StarCatalogue::new(stars::load_builtin_stars(), false), &fx["lookups"]["builtin"], "builtin");
    check_lookups(&StarCatalogue::new(stars::parse_star_file(text), true), &fx["lookups"]["file"], "file");
    check_lookups(&StarCatalogue::new(stars::parse_star_file(text), false), &fx["lookups"]["fileAsBuiltin"], "fileAsBuiltin");
    // A lookup hands out the catalogue's own record, not a copy.
    let cat = StarCatalogue::new(stars::parse_star_file(text), true);
    assert!(Rc::ptr_eq(&cat.lookup_v1("Spica").rec.unwrap(), &cat.lookup_v2(",alVir").rec.unwrap()));
}

#[test]
fn motion_matches_typescript() {
    let fx = load("stars");
    let recs = stars::parse_star_file(fx["fileText"].as_str().unwrap());
    let want = fx["fileMotion"].as_array().unwrap();
    assert_eq!(recs.len(), want.len());
    for (r, w) in recs.iter().zip(want) {
        assert_eq!(r.nom, w["nom"].as_str().unwrap());
        assert_all_close(&motion(r), &nums(&w["motion"]), 1e-13, &format!("file motion {}", r.nom));
        // The second call returns the kept value.
        assert_all_close(&motion(r), &nums(&w["motion"]), 1e-13, &format!("file motion again {}", r.nom));
    }
    for c in fx["customMotion"].as_array().unwrap() {
        let r = rec_from(&c["rec"]);
        assert_all_close(&motion(&r), &nums(&c["motion"]), 1e-13, &format!("custom motion {}", r.nom));
        assert_eq!(r.clone(), r);
    }
}

#[track_caller]
fn check_calc(got: Result<CalcResult>, want: &Value, what: &str) {
    if let Some(msg) = want.get("throws") {
        let e = got.expect_err(what);
        assert_eq!(e.message, msg.as_str().unwrap(), "{what}: error text");
        return;
    }
    let got = got.unwrap_or_else(|e| panic!("{what}: unexpected error {e}"));
    assert_eq!(got.flag as i64, want["flag"].as_i64().unwrap(), "{what}: flag");
    assert_eq!(got.error, want["error"].as_str().unwrap(), "{what}: error");
    let data = nums(&want["data"]);
    // A star is 1e5 to 1e9 AU away. Speeds are differences of two positions
    // 0.002 days apart, so one last-bit change in a distance of d AU moves
    // the speed by d * 1e-13. Allow a few of those, on top of the usual tolerance.
    let far = data[..3].iter().fold(0.0f64, |m, x| m.max(x.abs())) * 1e-12;
    for i in 0..6 {
        let what = format!("{what}: data[{i}]");
        if i >= 3 {
            if (got.data[i] - data[i]).abs() <= far { continue; }
            // Speeds are differences over 0.002 days, so their noise is 500 times larger.
            assert_close(got.data[i], data[i], TOL * 1000.0, &what);
        } else {
            assert_close(got.data[i], data[i], TOL, &what);
        }
    }
}

#[test]
fn positions_match_typescript() {
    let fx = load("stars");
    setup();
    let builtin = StarCatalogue::new(stars::load_builtin_stars(), false);
    let file = stars::parse_star_file(fx["fileText"].as_str().unwrap());
    let find = |star: &str| -> StarRecord {
        match star.split_once(':').unwrap() {
            ("builtin", n) => (*builtin.lookup_v1(n).rec.unwrap()).clone(),
            (_, n) => file.iter().find(|r| r.nom == n).unwrap().clone(),
        }
    };
    for c in fx["positions"].as_array().unwrap() {
        let star = c["star"].as_str().unwrap();
        let (tt, fl) = (num(&c["tt"]), c["fl"].as_i64().unwrap() as i32);
        check_calc(stars::star_calc_tt(&find(star), tt, fl), &c["out"], &format!("{star} tt {tt} flags {fl}"));
    }
    state::update(|s| s.sid.mode = 99);
    for c in fx["badMode"].as_array().unwrap() {
        let fl = c["fl"].as_i64().unwrap() as i32;
        check_calc(stars::star_calc_tt(&find("builtin:Spica"), 2451545.0, fl), &c["out"], &format!("bad mode, flags {fl}"));
    }
}

/// A directory that is removed when the test ends.
struct TempDir(std::path::PathBuf);
impl TempDir {
    fn new(tag: &str) -> Self {
        let p = std::env::temp_dir().join(format!("open-ephemeris-rust-{tag}-{}", std::process::id()));
        std::fs::create_dir_all(&p).unwrap();
        TempDir(p)
    }
    fn path(&self) -> &str { self.0.to_str().unwrap() }
}
impl Drop for TempDir {
    fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
}

fn latin1(text: &str) -> Vec<u8> {
    text.chars().map(|c| u8::try_from(c as u32).unwrap()).collect()
}

#[test]
fn star_file_from_the_ephemeris_path() {
    let fx = load("stars");
    setup();
    let dir = TempDir::new("stars");
    let empty = TempDir::new("stars-empty");
    std::fs::write(dir.0.join("sefstars.txt"), latin1(fx["fileText"].as_str().unwrap())).unwrap();
    // A directory with that name is not a file: it is passed over.
    std::fs::create_dir_all(empty.0.join("sefstars.txt")).unwrap();
    let (d, e) = (dir.path(), empty.path());
    let paths = [
        format!("{d}/"), d.to_string(), format!("{d}//"), format!("{d}/\\/"), format!("/no/such/dir:{d}"), format!("{e}:{d}/"),
        format!("{e};;{d}/;"), format!(":{d}"),
    ];
    for p in &paths {
        state::update(|s| s.ephe_path = p.clone());
        let cat = stars::active_catalogue();
        assert_eq!(cat.from_file, fx["viaPathFromFile"].as_bool().unwrap(), "path {p}");
        check_lookups(&cat, &fx["viaPath"], &format!("path {p}"));
        // The parsed file is kept while its modification time stays the same.
        assert!(Rc::ptr_eq(&cat, &stars::active_catalogue()), "path {p}");
    }
    // No file in the path: the built-in catalogue.
    for p in [e.to_string(), "/no/such/dir".to_string(), String::new(), ":".to_string(), format!("{e};{e}/")] {
        state::update(|s| s.ephe_path = p.clone());
        let cat = stars::active_catalogue();
        assert!(!cat.from_file, "path {p:?}");
        assert!(cat.lookup_v1("Vega").rec.is_some());
    }
    // With no file system, no file is read.
    state::update(|s| s.ephe_path = d.to_string());
    stars::set_file_system(None);
    assert!(!stars::active_catalogue().from_file);
    stars::set_file_system(stars::default_file_system());
    assert!(stars::active_catalogue().from_file);
}

/// Files held in memory. `None` content means the file cannot be read.
#[derive(Default)]
struct FakeFs {
    files: RefCell<Vec<(String, f64, Option<String>)>>,
    reads: Cell<usize>,
}
impl FakeFs {
    fn put(&self, path: &str, mtime: f64, text: Option<&str>) {
        let mut f = self.files.borrow_mut();
        f.retain(|x| x.0 != path);
        f.push((path.to_string(), mtime, text.map(str::to_string)));
    }
}
impl FileSystem for FakeFs {
    fn mtime_ms(&self, path: &str) -> Option<f64> {
        self.files.borrow().iter().find(|f| f.0 == path).map(|f| f.1)
    }
    fn read_latin1(&self, path: &str) -> Option<String> {
        self.reads.set(self.reads.get() + 1);
        self.files.borrow().iter().find(|f| f.0 == path).and_then(|f| f.2.clone())
    }
}

#[test]
fn fake_file_system() {
    setup();
    let line = |name: &str| format!("{name},xxTst,ICRS,01,00,00,+01,00,00,0,0,0,0,1,0,0\n");
    let fs = Rc::new(FakeFs::default());
    stars::set_file_system(Some(fs.clone()));
    let first = |cat: &StarCatalogue| cat.records[0].name.clone();

    fs.put("/a/sefstars.txt", 1.0, Some(&line("Alpha")));
    fs.put("/b/sefstars.txt", 1.0, Some(&line("Beta")));
    state::update(|s| s.ephe_path = "/a:/b".to_string());
    let a = stars::active_catalogue();
    assert!(a.from_file);
    assert_eq!(first(&a), "Alpha");
    assert_eq!(fs.reads.get(), 1);
    // Same modification time: not read again.
    assert!(Rc::ptr_eq(&a, &stars::active_catalogue()));
    assert_eq!(fs.reads.get(), 1);
    // A new modification time: read again.
    fs.put("/a/sefstars.txt", 2.0, Some(&line("Gamma")));
    assert_eq!(first(&stars::active_catalogue()), "Gamma");
    assert_eq!(fs.reads.get(), 2);
    // The second directory is used when the first has no file. Slashes at the end are dropped.
    state::update(|s| s.ephe_path = "/none/;/b\\//;".to_string());
    assert_eq!(first(&stars::active_catalogue()), "Beta");
    assert_eq!(fs.reads.get(), 3);

    // A file that cannot be read is passed over, and the next directory is tried.
    fs.put("/bad/sefstars.txt", 5.0, None);
    state::update(|s| s.ephe_path = "/bad:/b".to_string());
    assert_eq!(first(&stars::active_catalogue()), "Beta");
    assert_eq!(fs.reads.get(), 4);
    // As in the TypeScript code, the failure is remembered: the next call
    // stops at that file and falls back to the built-in catalogue.
    let c = stars::active_catalogue();
    assert!(!c.from_file);
    assert_eq!(fs.reads.get(), 4);
    // Once the file changes, it is read again.
    fs.put("/bad/sefstars.txt", 6.0, Some(&line("Delta")));
    assert_eq!(first(&stars::active_catalogue()), "Delta");

    // An empty file is a catalogue with no stars.
    fs.put("/empty/sefstars.txt", 1.0, Some(""));
    state::update(|s| s.ephe_path = "/empty".to_string());
    let c = stars::active_catalogue();
    assert!(c.from_file && c.records.is_empty());
    assert_eq!(c.lookup_v1("Vega").error, "star Vega not found");

    // set_file_system forgets the files read before.
    let reads = fs.reads.get();
    stars::set_file_system(Some(fs.clone()));
    state::update(|s| s.ephe_path = "/a".to_string());
    stars::active_catalogue();
    assert_eq!(fs.reads.get(), reads + 1);
    stars::set_file_system(None);
    assert!(!stars::active_catalogue().from_file);
}
