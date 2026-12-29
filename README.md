# open-ephemeris

![open-ephemeris: planet positions, houses and eclipses. MIT licensed.](https://raw.githubusercontent.com/varun1505/open-ephemeris/main/.github/social-preview.png)

**Planet positions, houses, ayanamsas, nakshatras, eclipses and rise times for JavaScript, TypeScript, Python and Rust. MIT licensed.**

The core is written in Rust. The npm package runs it as WebAssembly, with no native binary and no data files. It runs in Node, browsers, Deno, Bun and Cloudflare Workers. The Python package is a native extension over the same core.

This project is not affiliated with openephemeris.com, a separate hosted astrology API.

Use it in two ways:

- **Start a new project with it.** See the [Quick start](#quick-start).
- **Use it as a drop-in replacement for [`sweph`](https://github.com/timotejroiko/sweph)**, the Node binding of the Swiss Ephemeris. Change one import and nothing else. See [Coming from sweph](#coming-from-sweph).

```diff
- import sweph from 'sweph';
+ import sweph from 'open-ephemeris';
```

## Why

The Swiss Ephemeris is licensed AGPL-3.0, or under a paid commercial license. If you run it behind a network service, the AGPL requires you to offer your source code to its users. open-ephemeris is an independent reimplementation under MIT. You can use it anywhere.

It contains **no Swiss Ephemeris code**. It is written from public astronomy literature: IAU/IERS standards, the Explanatory Supplement, Meeus and published papers. The real `sweph` is used only as a black box in the test suite, to check that results match. It is never shipped.

## Who it's for

- **Astrology apps, websites and APIs**: Western, Vedic (Jyotish), Hellenistic, Uranian.
- **Closed-source and paid products.** The MIT license only asks you to keep its notice.
- **Calendars and almanacs**: panchang, sunrise and moonrise, eclipse and moon-phase tools.
- **Education** and hobby astronomy.

It is not meant for work that needs sub-arcsecond positions, such as spacecraft navigation or research-grade occultation timing. Use a JPL ephemeris for that.

## Install

```bash
npm install open-ephemeris
```

Python (build from source for now, needs Rust and [maturin](https://www.maturin.rs)):

```bash
cd crates/open-ephemeris-py && maturin build --release
pip install ../../target/wheels/open_ephemeris-*.whl
```

```python
import open_ephemeris as eph

jd = eph.julday(2000, 1, 1, 12, eph.SE_GREG_CAL)
sun = eph.calc_ut(jd, eph.SE_SUN, eph.SEFLG_SPEED)["data"][0]
```

## Quick start

```js
import eph from 'open-ephemeris';     // or: const eph = require('open-ephemeris')
const C = eph.constants;
```

The name `eph` is only a choice. You can also import just the functions you use:

```js
import { calc_ut, houses, constants as C } from 'open-ephemeris';
```

Every function returns plain objects. Positions are in degrees. Times are Julian days.

**1. Turn a birth time into a Julian day.** Give the time in UTC. For a birth at 10:00 IST, pass 04:30.

```js
const t = eph.utc_to_jd(1990, 8, 15, 4, 30, 0, C.SE_GREG_CAL);
const jd = t.data[1]; // [0] is TT, [1] is UT. Most functions ending in _ut want [1].
```

**2. Planet positions (tropical).**

```js
const sun = eph.calc_ut(jd, C.SE_SUN, C.SEFLG_SPEED);
sun.data[0];          // longitude: 142.1051
sun.data[3] < 0;      // speed below zero means retrograde
```

Bodies: `SE_SUN`, `SE_MOON`, `SE_MERCURY` … `SE_PLUTO`, `SE_MEAN_NODE`, `SE_TRUE_NODE`, `SE_MEAN_APOG` (Lilith).

**3. Sidereal positions (Vedic).** Set the ayanamsa once, then add `SEFLG_SIDEREAL`.

```js
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const flags = C.SEFLG_SIDEREAL | C.SEFLG_SPEED;

const moon = eph.calc_ut(jd, C.SE_MOON, flags).data[0];      // 48.6327 (Taurus)
const rahu = eph.calc_ut(jd, C.SE_TRUE_NODE, flags).data[0]; // 283.5023
const ketu = (rahu + 180) % 360;
const nakshatra = Math.floor(moon / (360 / 27));             // 3 = Rohini (0 = Ashwini)
const ayanamsa = eph.get_ayanamsa_ex_ut(jd, C.SEFLG_SWIEPH).data; // 23.7301
```

All 47 ayanamsas are available: `SE_SIDM_RAMAN`, `SE_SIDM_KRISHNAMURTI`, `SE_SIDM_TRUE_CITRA` and the rest.

**4. Ascendant and houses.** Latitude and longitude are in degrees, east and north positive.

```js
const h = eph.houses(jd, 12.97, 77.59, 'P'); // Placidus, Bangalore
h.data.points[0]; // ascendant: 198.18
h.data.points[1]; // MC: 106.99
h.data.houses;    // 12 cusps

// Sidereal whole-sign houses
const w = eph.houses_ex2(jd, C.SEFLG_SIDEREAL, 12.97, 77.59, 'W');
w.data.points[0]; // sidereal ascendant: 174.45
```

House systems: `'P'` Placidus, `'K'` Koch, `'W'` whole sign, `'E'` equal, `'O'` Porphyry, `'B'` Alcabitius, and more.

**5. Sunrise.** The location is `[longitude, latitude, altitude in metres]`.

```js
const r = eph.rise_trans(jd - 0.5, C.SE_SUN, null, C.SEFLG_SWIEPH, C.SE_CALC_RISE, [77.59, 12.97, 920], 0, 0);
eph.jdut1_to_utc(r.data, C.SE_GREG_CAL); // { year: 1990, month: 8, day: 15, hour: 0, minute: 37, ... } UTC
```

Use `SE_CALC_SET` for sunset. Pass `SE_MOON` for moonrise.

**6. Next solar eclipse.**

```js
const e = eph.sol_eclipse_when_glob(jd, C.SEFLG_SWIEPH, 0, false);
eph.revjul(e.data[0], C.SE_GREG_CAL); // { year: 1991, month: 1, day: 15, hour: 23.88 }
```

There are 102 functions in all, covering lunar eclipses, occultations, fixed stars, planetary phenomena, heliacal risings and crossings. Each one works the same way as in sweph. The [Swiss Ephemeris programmer's documentation](https://www.astro.com/swisseph/swephprg.htm) describes what each function does. The TypeScript types in this package list every argument.

## Coming from sweph

Change one line:

```diff
- import sweph from 'sweph';
+ import sweph from 'open-ephemeris';
```

Every function and constant of `sweph` exists with the same name, arguments and return shape. You can delete your `.se1` data files. Leaving them does no harm. Keep the `set_ephe_path` call only if you use your own `sefstars.txt` for fixed stars: open-ephemeris reads it from that path.

## Accuracy

The ephemeris engine is swappable. The default engine is a Rust port of [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT). It is built into the core and needs no data files.

Worst-case differences from `sweph` (with its full `.se1` files), 1900–2100:

| What | Difference |
|---|---|
| Sun | under 3″ |
| Moon | under 5″ |
| Mercury – Pluto | 10–22″ |
| Mean node, mean apogee | under 1″ |
| True node | under 25″ |
| Osculating apogee | under 800″ (very sensitive to the Moon model) |
| All 47 ayanamsas | under 0.01″ (precession-based); under 0.1″ (star-based, AD 1000–3000) |
| Delta T | within 0.3 s, 5000 BC – AD 2024 (0.05 s for 720 BC – AD 1620). `set_tid_acc` works as in sweph |
| Sidereal time | within 0.01 s, 1850–2049 |
| Calendar, dates, UTC, leap seconds | exact |

For astrology, 20″ is a few seconds of time at the ascendant. It is far below anything a chart shows. If you need Swiss-Ephemeris-level precision, load a NASA JPL file (see [Using a JPL file](#using-a-jpl-file)).

With the JPL file DE440s:

| What | Worst difference from sweph, 1900–2100 |
|---|---|
| Geometric positions, Sun to Pluto | under 0.01″ (sweph's files come from DE431) |
| Apparent positions, from a TT date | under 0.05″. Up to 0.7″ for a planet right behind the Sun, where light bending is computed differently |
| Apparent positions, from a UT date | add the Delta T difference: up to 0.9″ for the Moon |


Other modules (worst case vs sweph):

| Module | Difference |
|---|---|
| Houses (`houses_armc`) | 1e-10° closed-form systems, 1e-7° Placidus/Gauquelin |
| Houses by date | 0.006″ (1900–2030) |
| `rise_trans` | Sun, Moon, stars under 1 s; planets 5 s |
| `azalt`, refraction | under 0.02″ |
| Fixed stars | 0.003″ with your own `sefstars.txt`; 0.07″ with the built-in catalogue (1,677 stars) |
| Solar / lunar eclipses | contact times within 10 s, magnitudes within 0.002 |
| Occultations | within 20 s (grazing events up to 77 s) |
| `pheno` | magnitude within 0.002 mag, phase angle within 0.015° |
| `solcross` / `mooncross` | 43 s / 6 s |
| Heliacal events | 23 of 30 tested events within 1 day, all within 7 days. `vis_limit_mag` median 0.27 mag, up to about 0.6 mag (Schaefer's published model, not sweph's variant) |

### Known differences

- **Asteroids, Chiron, Pholus, and bodies 15–20 and 10000+** need asteroid data. The default engine has none, so these return `flag: -1` with an error message, as `sweph` does when an asteroid file is missing.
- **Interpolated apogee/perigee (21, 22)** use fitted series. For 1800–2150 they are within 80″ (apogee) and 400″ (perigee) of sweph. Outside 1800–2400 they get worse. **Planetary moons (9000+)** are not supported.
- **Fictitious bodies 40–54** use orbits from the original publications, so they differ from sweph by different amounts (1800–2200):
  - Uranian planets 40–47 (Neely 1980): 10–60″
  - Harrington (1988): exact
  - Adams (1846): 2′. Le Verrier (1846): 6′. Lowell (1915): 30′
  - Isis-Transpluto, Nibiru and Pickering have no usable published orbit. They use orbits fitted to conventional positions, within 20″
- **Sidereal time outside 1850–2050**: `sweph` switches to its own long-term model. open-ephemeris uses the IAU 2006 model at all dates. They differ by 0.13 s in 2050–2100 and by more in antiquity, which moves house cusps for ancient dates.
- `SE_SIDBIT_SSY_PLANE` is not supported yet. `SE_SIDBIT_ECL_DATE` and `SE_SIDBIT_NO_PREC_OFFSET` are treated like the default; they change results by under 0.2″.
- **House system 'J' (Savard-A)** is not implemented. It returns `flag: -1` and Porphyry cusps.
- **`heliacal_pheno_ut`** does not fill the Yallop crescent slots or `minTAV`. `SE_HELFLAG_AV` falls back to the default method.
- **`nod_aps` with `SEFLG_J2000`**: latitudes differ by up to about 100″.
- **Osculating elements and `helio_cross`** inherit the engine's velocity error. For example, `helio_cross` for Neptune is off by up to 17 hours.
- `version()` returns `"2.10.03-open-ephemeris.<version>"`.

## Using a JPL file

For the highest precision, load a NASA JPL ephemeris file. JPL files are public domain. Download one from [NAIF](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/):

| File | Size | Years |
|---|---|---|
| `de440s.bsp` | 32 MB | 1849–2150 |
| `de440.bsp` | 114 MB | 1550–2650 |

```ts
import { readFileSync } from 'node:fs';
import { setEngine, createJplEngine } from 'open-ephemeris';

setEngine(createJplEngine(readFileSync('de440s.bsp')));
```

In a browser or a Worker, pass the bytes from `fetch`: `createJplEngine(await res.arrayBuffer())`. In Python: `set_jpl_engine('de440s.bsp')`.

The core reads the file itself, so it is as fast as the built-in engine. The file stays in memory. Mars to Pluto are the barycentres of their systems, as in the Swiss Ephemeris. Asteroids are not supported yet.

## Swapping the engine

```ts
import { setEngine, type EphemerisEngine } from 'open-ephemeris';

// All vectors: ICRS (J2000 equator), geometric, AU and AU/day, at a TT Julian day.
const myEngine: EphemerisEngine = {
  name: 'my-engine',
  bodies: new Set(['Sun', 'Moon', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']),
  range: [startJdTT, endJdTT],
  heliocentric(body, tt) { /* { pos: [x, y, z], vel: [vx, vy, vz] }; zero for the Sun */ },
  sunBarycentric(tt) { /* the Sun relative to the solar system barycentre */ },
  geocentricMoon(tt) { /* the Moon relative to the Earth */ },
};
setEngine(myEngine);
```

An engine only supplies geometric positions. open-ephemeris does everything else: light time, aberration, deflection, precession, nutation, sidereal, houses, eclipses and so on.

## Development

You need Node 18 or later and Rust with the `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`).

```bash
npm install
npm run typecheck
npm test          # builds the WebAssembly core, then runs the suite against it
npm run test:bundles   # runs the packed npm package in Node, a local Cloudflare Worker and Chrome
cargo test -p open-ephemeris
```

Layout:

| Path | What it is |
|---|---|
| `crates/open-ephemeris` | The Rust core. No dependencies. |
| `crates/open-ephemeris-wasm` | The WebAssembly build of the core. |
| `crates/open-ephemeris-py` | The Python package (PyO3). `scripts/gen-python.mjs` writes its functions. |
| `js/src` | The TypeScript wrapper that npm publishes. |
| `src` | The original TypeScript implementation. Kept as the reference: the Rust tests compare with it. `OE_IMPL=ts npm test` runs the suite against it. |

The tests compare every function with the real `sweph`. For full precision they need the Swiss Ephemeris data files in `test/ephe/` (`sepl_18.se1`, `semo_18.se1`, `seas_18.se1`, `sefstars.txt`), downloaded from the [Swiss Ephemeris repository](https://github.com/aloistr/swisseph/tree/master/ephe). They are not committed. Without them, the reference falls back to its Moshier model and some tolerances fail.

## License

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Part of the precession and nutation code is ported from ERFA (BSD-3-Clause).

"Swiss Ephemeris" is a trademark of Astrodienst AG. This project is not affiliated with or endorsed by Astrodienst.
