# Getting started

You need three things: **install**, **turn a date into a Julian day**, **call a function**. This page shows all three, then points you to the rest.

## Install

```bash
npm install open-ephemeris
```

It works in Node 18+, browsers, Deno, Bun and Cloudflare Workers. There is nothing else to download.

## Import

```js
import eph from 'open-ephemeris';      // ES modules
// const eph = require('open-ephemeris'); // CommonJS

const C = eph.constants;               // all the named numbers: bodies, flags, modes
```

You can also import only what you use:

```js
import { calc_ut, houses, utc_to_jd, constants as C } from 'open-ephemeris';
```

The name `eph` is only a choice. sweph users often call it `sweph`.

TypeScript types ship with the package. You do not need a separate `@types` package.

## The three steps

<<< @/examples/guide/quick-start.mjs

Output:

<<< @/examples/output/guide/quick-start.txt{text}

### 1. Turn the time into a Julian day

A **Julian day** is a count of days since 4713 BC. It is one plain number, so it is easy to add and subtract. Every function takes time this way.

- Convert **local time to UTC first**. 10:00 in India (UTC+5:30) is 04:30 UTC. See [Local time to UTC](/recipes/local-time).
- `utc_to_jd` returns two Julian days: `data[0]` is TT and `data[1]` is UT.
- Functions ending in `_ut` want **`data[1]`**. Most functions you will use end in `_ut`.

[Time: Julian days, UT and TT](/guide/time) explains why there are two.

### 2. Call a function

`calc_ut(jd, body, flags)` gives the position of one body.

- `body` is a number. Use the constants: `C.SE_SUN`, `C.SE_MOON`, `C.SE_MARS`… See [Bodies](/guide/bodies).
- `flags` changes what you get back. `C.SEFLG_SPEED` adds speeds. `C.SEFLG_SIDEREAL` gives sidereal positions. Combine flags with `|`. See [Calculation flags](/guide/flags).

### 3. Read the result

Most functions return `{ flag, error, data }`.

- **`flag` below 0 means it failed.** `error` says why.
- `data` holds the numbers. For `calc_ut`, `data[0]` is the **longitude** in degrees (0 = 0° Aries, 30 = 0° Taurus, and so on).

See [Results and errors](/guide/results).

## Units and conventions

| Thing | Unit or rule |
|---|---|
| Angles | Degrees, unless you pass `SEFLG_RADIANS` |
| Longitude on the zodiac | 0 to 360. 0 is 0° Aries |
| Time | Julian day number (a decimal day count) |
| Time zone | Functions take **UTC**. Convert local time first |
| Geographic longitude | Degrees, **east positive**, west negative |
| Geographic latitude | Degrees, **north positive**, south negative |
| Location arrays (`geopos`) | `[longitude, latitude, altitude in metres]`. Longitude comes first |
| Distance | AU (astronomical units, about 149.6 million km) |
| Speed | Per day (degrees per day, AU per day) |

::: warning Two orders for a location
`houses(jd, lat, lon, hsys)` takes **latitude first**. `rise_trans(..., geopos, ...)` takes a `[lon, lat, alt]` array, **longitude first**. This matches sweph. Check the order when you switch between them.
:::

## Where to go next

| I want to… | Read |
|---|---|
| Draw a Western chart | [Western natal chart](/recipes/western-chart) |
| Draw a Vedic chart | [Vedic chart](/recipes/vedic-chart) |
| Build a panchang or calendar | [Panchang basics](/recipes/panchang), [Sunrise and moonrise](/recipes/rise-set) |
| Find eclipses | [Next eclipse from a place](/recipes/eclipses) |
| Understand the concepts | Start with [Time](/guide/time), then [Flags](/guide/flags) |
| Look up a function | [API reference](/api/) |
| Move from sweph | [Coming from sweph](/migrating) |
