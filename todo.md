# To do

Open work on the `rust-core` branch. Most important first.

## 1. `pyswisseph` drop-in layer

**Goal:** `import open_ephemeris.swe as swe` works in code written for `pyswisseph`.

Today the Python package copies the JavaScript `sweph` API. The function names match `pyswisseph` (100 of 101), but the call style does not.

Add a module `open_ephemeris/swe.py` over the same core. It needs four things:

- [ ] **Tuples, not dicts.** `swe.calc_ut(jd, 0, 258)` returns `((lon, lat, dist, ...), flag)`. `swe.revjul(jd)` returns `(year, month, day, hour)`. `swe.solcross_ut(...)` returns a float.
- [ ] **`pyswisseph` constant names.** `swe.SUN`, `swe.FLG_SPEED`, `swe.MOD_PREC_IAU_2006` (ours: `SE_SUN`, `SEFLG_SPEED`, `SEMOD_PREC_IAU_2006`).
- [ ] **Its argument order and defaults.**
  - `swe.julday(2024, 4, 8, 18.3)` works without the calendar flag.
  - `swe.rise_trans(tjdut, body, rsmi, geopos, atpress, attemp, flags)`: `body` is a planet number or a star name.
  - `swe.houses(jd, lat, lon, b'P')`: house system as bytes.
- [ ] **`swe.Error`.** Raise it where `pyswisseph` raises. Ours returns `flag: -1` and an `error` text.
- [ ] `swe.version` is a string there, a function in ours.
- [ ] Test: run the same calls through real `pyswisseph` and through the layer, and compare shapes and numbers.

## 2. Small fixes

- [ ] `revjul` in Python returns `year`, `month`, `day` as floats (`2024.0`). Make them ints.
- [ ] `getEngine()` in JavaScript returns a new object each call. Return the same one.
- [ ] The version string is written in two places. Keep one.

## 3. Decide

- [ ] NaN time or invalid latitude: Rust returns NaN. The old TypeScript threw an error. Pick one.
- [ ] The old TypeScript in `src/` hangs at tt = J2000 + 584032.721903291 (about year 3599). Rust is capped at 100 steps. Fix the TypeScript too, or delete `src/` once the Rust tests no longer need it.
- [ ] `panic = "abort"` applies to the Python extension: a Rust panic ends the Python process.
- [ ] Settings (`set_sid_mode`, `set_topo`, the engine) are per thread. This matters for Python threads.

## 4. CI is red (was red before the Rust work too)

- [ ] Two of 343 tests fail on GitHub's Linux runner, the same two as before the rewrite. Both pass on macOS.
  - `houses_armc_ex2 speeds > system I`: relative speed error 1.92.
  - `fixstar` file mode: `'Zubenelgenubi,al-2Lib'` against `'Zuben Elgenubi,al-2Lib'`. The downloaded `sefstars.txt` differs from the local one.
- [ ] The `docs` workflow fails: GitHub Pages is not enabled for the repository.

## 5. Not tested yet

- [ ] The Cloudflare Workers bundle in a real Worker.
- [ ] The ESM bundle in a real browser.

## 6. Release

- [ ] Python: CI, and wheels for Linux, macOS and Windows on PyPI.
- [ ] Open a PR from `rust-core` to `main`.
