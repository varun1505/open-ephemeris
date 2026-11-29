# Swapping the engine

**Short version:** most people never need this. The default engine is good to about 20″. Swap it only if you need higher precision or a different date range.

## What the engine does

open-ephemeris has two layers:

| Layer | Job |
|---|---|
| **Engine** | Gives raw positions of the Sun, Moon, Earth and planets. Nothing else |
| **Core** | Everything else: light time, aberration, precession, nutation, sidereal, houses, nodes, eclipses, rise times, stars |

The default engine is a Rust port of [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT). It is built into the core and needs no data files. It covers 1001 BC to AD 5000.

You can replace it with any object that has the right shape. For example, an engine that reads a JPL ephemeris file.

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

- **Asteroids, Chiron, planetary moons.** The interface only covers the 11 bodies above.
- **Stars.** Fixed stars come from a catalogue, not the engine.

## Reference

See [Engine API](/api/engine) for each export and type.
