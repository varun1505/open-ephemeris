# Swapping the engine

**Short version:** most people never need this. The default engine is good to about 20″. For higher precision, load a NASA JPL file with `createJplEngine`. It matches sweph to under 0.05″.

## What the engine does

open-ephemeris has two layers:

| Layer | Job |
|---|---|
| **Engine** | Gives raw positions of the Sun, Moon, Earth and planets. Nothing else |
| **Core** | Everything else: light time, aberration, precession, nutation, sidereal, houses, nodes, eclipses, rise times, stars |

The default engine is a Rust port of [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT). It is built into the core and needs no data files. It covers 1001 BC to AD 5000.

You can replace it with a NASA JPL file, or with any object that has the right shape.

## Use a JPL file

JPL ephemeris files are made by NASA's Jet Propulsion Laboratory. They are public domain, and they are what the Swiss Ephemeris itself is built from. Download one from [NAIF](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/):

| File | Size | Years |
|---|---|---|
| `de440s.bsp` | 32 MB | 1849–2150 |
| `de440.bsp` | 114 MB | 1550–2650 |

Node:

```ts
import { readFileSync } from 'node:fs';
import { setEngine, createJplEngine } from 'open-ephemeris';

setEngine(createJplEngine(readFileSync('de440s.bsp')));
```

Browser or Cloudflare Worker:

```ts
const bytes = await (await fetch('/de440s.bsp')).arrayBuffer();
setEngine(createJplEngine(bytes));
```

Python:

```python
import open_ephemeris as swe
swe.set_jpl_engine('de440s.bsp')
swe.set_engine(None)  # back to the built-in engine
```

Rust:

```rust
use std::rc::Rc;
use open_ephemeris::engine::{set_engine, JplEngine};

set_engine(Rc::new(JplEngine::open("de440s.bsp")?));
```

What to know:

- **Precision.** Under 0.05″ from sweph with its full files, 1900–2100. See [Accuracy](/guide/accuracy#with-a-jpl-file).
- **Speed.** The core reads the file itself. It is as fast as the built-in engine.
- **Memory.** The whole file stays in memory. In a browser, prefer `de440s.bsp`.
- **Dates.** `getEngine().range` reports the dates the file covers, as TT Julian days. Outside them, `calc` and `calc_ut` return `flag: -1` with an error, as sweph does.
- **Bodies.** The file must hold the Sun, the Earth and the Moon. Mars to Pluto are the barycentres of their systems, as in the Swiss Ephemeris.

## The interface

```ts
import { setEngine, type EphemerisEngine } from 'open-ephemeris';

const myEngine: EphemerisEngine = {
  name: 'my-engine',
  bodies: new Set(['Sun', 'Moon', 'Mercury', 'Venus', 'Earth', 'Mars',
                   'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']),
  range: [startJdTT, endJdTT],
  heliocentric(body, tt) { /* return { pos: [x, y, z], vel: [vx, vy, vz] } */ },
  sunBarycentric(tt)     { /* the Sun relative to the solar system barycentre */ },
  geocentricMoon(tt)     { /* the Moon relative to the Earth */ },
};

setEngine(myEngine);
```

Rules for every vector you return:

| Rule | Value |
|---|---|
| Frame | ICRS: the J2000 mean equator |
| Kind | **Geometric**. No light time, no aberration. The core adds those |
| Units | AU for position, AU per day for velocity |
| Time argument | A **TT** Julian day |
| `heliocentric('Sun', tt)` | All zeros |

The **barycentre** is the centre of mass of the whole solar system. The Sun wobbles around it, mostly because of Jupiter.

## Example: wrap the default engine

This engine counts how often the core asks for a planet.

<<< @/examples/guide/engine.mjs

Output:

<<< @/examples/output/guide/engine.txt{text}

`setEngine` affects **every later call** in the process. `getEngine().name` and `get_current_file_data(0).path` report the engine in use.

## What an engine cannot add

- **Asteroids, Chiron, planetary moons.** The interface only covers the 11 bodies above. JPL publishes asteroid files too; support for them is planned.
- **Stars.** Fixed stars come from a catalogue, not the engine.

## Reference

See [Engine API](/api/engine) for each export and type.
