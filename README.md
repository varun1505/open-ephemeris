# open-ephemeris

**A drop-in replacement for [`sweph`](https://github.com/timotejroiko/sweph) (the Swiss Ephemeris for Node), under the MIT license.**

Change one line:

```diff
- import sweph from 'sweph';
+ import sweph from 'open-ephemeris';
```

Every function and constant of `sweph` exists with the same name, arguments and return shape. It is pure TypeScript, with no native binary and no data files. It runs in Node, browsers, Deno, Bun and Cloudflare Workers.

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

```js
import sweph from 'open-ephemeris';          // or: import * as sweph from 'open-ephemeris'
const { constants: C } = sweph;          // or: const sweph = require('open-ephemeris')

sweph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const jd = sweph.julday(2024, 1, 1, 12, C.SE_GREG_CAL);
const moon = sweph.calc_ut(jd, C.SE_MOON, C.SEFLG_SPEED | C.SEFLG_SIDEREAL);
console.log(moon.data[0]); // sidereal longitude
```

## Accuracy

The ephemeris engine is swappable. The default engine is [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT). It is pure JavaScript and needs no data files.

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
| Delta T | within 0.1 s, 5000 BC – AD 2024 |
| Sidereal time | within 0.01 s, 1850–2049 |
| Calendar, dates, UTC, leap seconds | exact |

For astrology, 20″ is a few seconds of time at the ascendant. It is far below anything a chart shows. If you need Swiss-Ephemeris-level precision, plug in a more precise engine (see below).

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
| Heliacal events | 270 of 300 tested events on the same day or within 1 day |

### Known differences

- **Asteroids, Chiron, Pholus, and bodies 15–20 and 10000+** need asteroid data. The default engine has none, so these return `flag: -1` with an error message, as `sweph` does when an asteroid file is missing.
- **Interpolated apogee/perigee (21, 22)** use fitted series. For 1800–2150 they are within 80″ (apogee) and 400″ (perigee) of sweph. Outside 1800–2400 they get worse. **Planetary moons (9000+)** are not supported. Fictitious bodies 40–54 (Uranian planets etc.) are supported, within 20″ of sweph for 1800–2200.
- **Sidereal time outside 1850–2050**: `sweph` switches to its own long-term model. open-ephemeris uses the IAU 2006 model at all dates. They differ by 0.13 s in 2050–2100 and by more in antiquity, which moves house cusps for ancient dates.
- `SE_SIDBIT_SSY_PLANE` is not supported yet. `SE_SIDBIT_ECL_DATE` and `SE_SIDBIT_NO_PREC_OFFSET` are treated like the default; they change results by under 0.2″.
- **House system 'J' (Savard-A)** is not implemented. It returns `flag: -1` and Porphyry cusps.
- **`heliacal_pheno_ut`** does not fill the Yallop crescent slots or `minTAV`. `SE_HELFLAG_AV` falls back to the default method.
- **`nod_aps` with `SEFLG_J2000`**: latitudes differ by up to about 100″.
- **Osculating elements and `helio_cross`** inherit the engine's velocity error. For example, `helio_cross` for Neptune is off by up to 17 hours.
- `version()` returns `"2.10.03-open-ephemeris.<version>"`.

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

```bash
npm install
npm run typecheck
npm test
```

The tests compare every function with the real `sweph`. For full precision they need the Swiss Ephemeris data files in `test/ephe/` (`sepl_18.se1`, `semo_18.se1`, `seas_18.se1`, `sefstars.txt`), downloaded from the [Swiss Ephemeris repository](https://github.com/aloistr/swisseph/tree/master/ephe). They are not committed. Without them, the reference falls back to its Moshier model and some tolerances fail.

## License

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Part of the precession and nutation code is ported from ERFA (BSD-3-Clause).

"Swiss Ephemeris" is a trademark of Astrodienst AG. This project is not affiliated with or endorsed by Astrodienst.
