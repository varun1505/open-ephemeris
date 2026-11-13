//! stars_fk4.rs against the TypeScript implementation (scripts/rust-fixtures/stars_fk4.ts).

mod common;

use common::{assert_all_close, load, nums};
use open_ephemeris::stars_fk4::fk4_to_fk5;

#[test]
fn fk4_to_fk5_matches() {
    let fx = load("stars_fk4");
    let cases = fx["cases"].as_array().unwrap();
    assert!(!cases.is_empty());
    for c in cases {
        let r = nums(c);
        let s = fk4_to_fk5(r[0], r[1], r[2], r[3], r[4], r[5]);
        let got = [s.ra, s.dec, s.pmra, s.pmdec, s.rv, s.plx];
        assert_all_close(&got, &r[6..12], 1e-12, &format!("fk4_to_fk5{:?}", &r[..6]));
    }
}
