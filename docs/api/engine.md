# Engine

The **engine** is the part that supplies raw planet positions. Everything else is built on top of it: light time, aberration, precession, nutation, sidereal positions, houses, eclipses. You can replace the engine with your own. These functions are **not part of sweph**. They exist only in open-ephemeris.

| Export | What it is |
|---|---|
| [`getEngine`](#getengine) | The engine in use |
| [`setEngine`](#setengine) | Replace the engine |
| [`createAstronomyEngine`](#createastronomyengine) | Make the default engine |
| [`createJplEngine`](#createjplengine) | Make an engine from a NASA JPL file |
| [`EphemerisEngine`](#ephemerisengine) | The type your engine must match |
| [`EngineBody`](#enginebody) | Body names an engine handles |
| [`StateVector`](#statevector) | A position and a velocity |

See [Swapping the engine](/guide/engine) for when and why you would do this.

These are named exports. They are not on the default export object:

```js
import { setEngine, getEngine, createAstronomyEngine, createJplEngine } from 'open-ephemeris';
```

## getEngine

```ts
getEngine(): ResolvedEngine
```

Returns the engine in use. The result has the same fields as [`EphemerisEngine`](#ephemerisengine), plus a `barycentric(body, tt)` method that the library adds. It also adds small caches.

## setEngine

```ts
setEngine(engine: EphemerisEngine): void
```

Replaces the engine. It affects **every later call** in the process.

| Argument | Meaning |
|---|---|
| `engine` | An object that matches [`EphemerisEngine`](#ephemerisengine). |

To go back to the default, call `setEngine(createAstronomyEngine())`.

## createAstronomyEngine

```ts
createAstronomyEngine(): EphemerisEngine
```

Creates the default engine. It is built on [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT licence). It needs no data files. Its name is `"astronomy-engine"`. It covers about 1000 BC to AD 5000.

You can also wrap it, to log or change what it returns.

**Example** (shows `getEngine`, `setEngine` and `createAstronomyEngine`)

<<< @/examples/api/engine.mjs

Output:

<<< @/examples/output/api/engine.txt{text}

## createJplEngine

```ts
createJplEngine(file: Uint8Array | ArrayBuffer): EphemerisEngine
```

Creates an engine from a NASA JPL ephemeris file in SPK format (`.bsp`), such as `de440s.bsp` or `de440.bsp`. Pass it to `setEngine` to use it. The core reads the file itself, so it is as fast as the built-in engine.

| Argument | Meaning |
|---|---|
| `file` | The file's bytes. From `readFileSync` in Node, or `arrayBuffer()` of a `fetch` response. |

Its name is `"jpl:"` followed by the name stored in the file. Its `range` is the dates the file covers. The core keeps a copy of the file in memory, and frees it when the engine object is garbage-collected and no longer in use.

Throws an `Error` if the file is not an SPK file, or if it lacks the Sun, the Earth or the Moon.

```ts
import { readFileSync } from 'node:fs';
import { setEngine, createJplEngine } from 'open-ephemeris';

setEngine(createJplEngine(readFileSync('de440s.bsp')));
```

See [Use a JPL file](/guide/engine#use-a-jpl-file) for where to get the files.

## EphemerisEngine

```ts
interface EphemerisEngine {
  readonly name: string;
  readonly bodies: ReadonlySet<EngineBody>;
  readonly range: readonly [number, number];
  heliocentric(body: EngineBody, tt: number): StateVector;
  sunBarycentric(tt: number): StateVector;
  geocentricMoon(tt: number): StateVector;
}
```

| Member | Meaning |
|---|---|
| `name` | Any name. [`get_current_file_data`](/api/settings#get_current_file_data) reports it. |
| `bodies` | The bodies your engine can give. |
| `range` | First and last valid date, as TT Julian days. |
| `heliocentric(body, tt)` | Position and velocity of `body` relative to the **Sun**. For `'Sun'`, return zeros. |
| `sunBarycentric(tt)` | Position and velocity of the Sun relative to the **solar system barycentre** (the centre of mass of the solar system). It changes slowly, so the library interpolates it on a half-day grid. |
| `geocentricMoon(tt)` | Position and velocity of the Moon relative to the **Earth**. |

Rules for every vector:

- **Frame:** ICRS, which is the J2000 mean equator. Not the ecliptic.
- **Geometric:** no light time, no aberration. The library applies those.
- **Units:** AU for position, AU per day for velocity.
- **Time:** `tt` is a Julian day in TT.

## EngineBody

```ts
type EngineBody =
  | 'Sun' | 'Moon' | 'Mercury' | 'Venus' | 'Earth' | 'Mars'
  | 'Jupiter' | 'Saturn' | 'Uranus' | 'Neptune' | 'Pluto';
```

These are the only bodies an engine provides. Nodes, apogees, fictitious bodies, stars, houses and ayanamsas are computed from them by the library.

## StateVector

```ts
interface StateVector {
  pos: [number, number, number]; // AU
  vel: [number, number, number]; // AU per day
}
```

A position and a velocity, in the frame and units above.
