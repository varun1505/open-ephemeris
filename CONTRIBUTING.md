# Contributing

Bug reports, fixes and new features are welcome.

## The one hard rule: no Swiss Ephemeris code

open-ephemeris is MIT licensed. The Swiss Ephemeris is AGPL. Code copied or translated from it cannot go in this repository.

- **Do not copy or port Swiss Ephemeris source code.** That includes `swisseph`, `sweph`, `pyswisseph` and the `.se1` data files.
- **Work from public sources**: IAU and IERS standards, the Explanatory Supplement, Meeus, published papers.
- **Name your source** in a comment or in the pull request, so a reviewer can check the formula.
- You may run `sweph` and compare its numbers with ours. The tests do this.

Code from another project needs a license that fits MIT. Add its notice to `THIRD_PARTY_NOTICES.md`.

## Report a bug

Open an [issue](https://github.com/varun1505/open-ephemeris/issues) with:

- the function and the exact arguments,
- what you got and what you expected (the `sweph` result, if you have it),
- the package (npm, Python or Rust) and its version.

Differences of a few arcseconds from `sweph` are expected. The README lists them under [Accuracy](README.md#accuracy).

## Set up

You need Node 18 or later, and Rust with the WebAssembly target:

```bash
rustup target add wasm32-unknown-unknown
npm install
```

## Run the tests

| Command | What it checks |
|---|---|
| `cargo test -p open-ephemeris` | The Rust core, against saved reference values |
| `npm test` | Every function against the real `sweph` |
| `npm run typecheck` | The TypeScript wrapper |
| `npm run check:types` | Our types can replace the types of `sweph` |
| `npm run test:bundles` | The packed npm package in Node, a local Cloudflare Worker and Chrome |

`npm test` downloads the Swiss Ephemeris data files into `test/ephe/` on the first run. `sweph` needs them to give full-precision reference values. They are not committed and not shipped.

`npm run test:bundles` needs Google Chrome installed.

Python:

```bash
cd crates/open-ephemeris-py
maturin develop --release
pytest tests
```

## Where things are

| Path | What it is |
|---|---|
| `crates/open-ephemeris` | The Rust core. All the astronomy is here. It has no dependencies |
| `crates/open-ephemeris-wasm` | The WebAssembly build of the core |
| `crates/open-ephemeris-py` | The Python package |
| `js/src` | The TypeScript wrapper that npm publishes |
| `src` | The first implementation, in TypeScript. Kept as a reference for the Rust tests |
| `test` | The comparison tests against `sweph` |
| `docs` | The documentation site |

Fix a calculation in the Rust core. The npm and Python packages pick it up from there.

## Generated files

Do not edit these by hand. Change the source and run the script.

| File | Script |
|---|---|
| `crates/open-ephemeris-py/python/open_ephemeris/__init__.py`, `constants.py` | `node scripts/gen-python.mjs` |
| `test/types/compat.ts` | `npm run gen:type-compat` |
| `crates/open-ephemeris/src/*_data.rs` | `scripts/rust-gen/` |
| `crates/open-ephemeris/tests/fixtures/*.json` | `scripts/rust-fixtures/` |
| `js/src/wasm-data.ts` (not committed) | `npm run build:wasm` |

If you add or change a function in `js/src/api`, run `node scripts/gen-python.mjs`. CI fails when the Python files are out of date.

## Pull requests

- Keep one change per pull request.
- Add a test. For a calculation, compare with `sweph` in `test/`.
- If results change, update the numbers in the README's Accuracy section.
- Run `cargo test -p open-ephemeris` and `npm test` before you push.
- Add a line to `CHANGELOG.md` under "Unreleased".

By contributing, you agree that your work is released under the MIT license.
