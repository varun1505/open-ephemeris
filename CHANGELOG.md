# Changelog

Notable changes to open-ephemeris. The npm package, the Python package and the Rust crate share one version number.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/).

## 0.2.0 - 2026-12-17

### Added

- **A NASA JPL engine** (`createJplEngine` in npm, `set_jpl_engine` in Python, `JplEngine` in Rust). It reads JPL files such as DE440, and matches sweph to under 0.05″.

### Changed

- With an engine that covers a limited range of dates, such as a JPL file, `calc` and `calc_ut` return an error for dates outside that range, as sweph does.

## 0.1.0 - 2026-11-29

The first release.

### Added

- **The Rust core.** All the astronomy, with no dependencies.
- **The npm package.** The core as WebAssembly, with no native binary and no data files. Three bundles: CommonJS, ESM and Cloudflare Workers.
- **The Python package.** A native extension over the same core. One wheel per platform works on Python 3.9 and later.
- **The `sweph` API.** All 102 functions and 325 constants, with the same names, arguments and return shapes as the `sweph` npm package.
  - Planet positions, nodes and apsides, fictitious bodies
  - Houses, 47 ayanamsas, fixed stars
  - Rise, set and transit times, azimuth and altitude, refraction
  - Solar and lunar eclipses, occultations
  - Planetary phenomena, crossings, heliacal events
  - Calendar, Delta T, sidereal time
- **A swappable ephemeris engine** (`setEngine`). The built-in engine is a Rust port of Astronomy Engine.
- **A built-in star catalogue** of 1,677 stars. Your own `sefstars.txt` is used instead when `set_ephe_path` points at one.
- **TypeScript types** that can replace the types of `sweph`.

### Known limits

- Asteroids, Chiron, Pholus and planetary moons are not supported.
- House system 'J' (Savard-A) is not implemented.
- `SE_SIDBIT_SSY_PLANE` is not supported.

The README lists the measured differences from `sweph` under [Accuracy](README.md#accuracy).
