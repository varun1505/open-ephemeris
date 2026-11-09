# Calc and bodies

These functions give the **position of a body** (planet, Moon, node, apogee) at a moment in time. `calc_ut` is the one most apps need.

| Function | What it does |
|---|---|
| [`calc_ut`](#calc_ut) | Position of a body at a UT Julian day |
| [`calc`](#calc) | Same, at a TT Julian day |
| [`calc_pctr`](#calc_pctr) | Position of a body seen from another planet |
| [`get_planet_name`](#get_planet_name) | Name of a body number |

All three `calc` functions return the same shape. It is described once, under [The result](#the-result).

## The result

```ts
{ flag: number; error: string; data: [number, number, number, number, number, number] }
```

| Field | Meaning |
|---|---|
| `flag` | The flags actually used. **Below 0 means it failed.** |
| `error` | Empty on success. A message on failure, or a warning. |
| `data` | Six numbers. See the table below. |

What `data` holds depends on the flags. With no special flags you get ecliptic coordinates:

| Slot | Default (ecliptic) | With `SEFLG_EQUATORIAL` | With `SEFLG_XYZ` |
|---|---|---|---|
| `data[0]` | Longitude, degrees | Right ascension, degrees | x, AU |
| `data[1]` | Latitude, degrees | Declination, degrees | y, AU |
| `data[2]` | Distance, AU | Distance, AU | z, AU |
| `data[3]` | Speed in longitude, degrees/day | Speed in RA, degrees/day | x speed, AU/day |
| `data[4]` | Speed in latitude, degrees/day | Speed in declination, degrees/day | y speed, AU/day |
| `data[5]` | Speed in distance, AU/day | Speed in distance, AU/day | z speed, AU/day |

- **AU** (astronomical unit) is the mean Earth–Sun distance, about 149.6 million km.
- Slots 3 to 5 are **0 unless you pass `SEFLG_SPEED`**.
- A negative `data[3]` means the body is **retrograde** (moving backwards through the zodiac).
- With `SEFLG_RADIANS`, angles are in radians instead of degrees.

See [Calculation flags](/guide/flags) for every flag, and [Results and errors](/guide/results) for how to check `flag`.

**Special body `SE_ECL_NUT` (-1).** It does not give a position. It gives the obliquity and nutation at that time:

| Slot | Meaning |
|---|---|
| `data[0]` | True obliquity of the ecliptic, degrees |
| `data[1]` | Mean obliquity of the ecliptic, degrees |
| `data[2]` | Nutation in longitude, degrees |
| `data[3]` | Nutation in obliquity, degrees |

The **obliquity** is the tilt between the Earth's equator and the ecliptic (about 23.44°). **Nutation** is a small wobble of the Earth's axis, under 0.005°.

## calc_ut

```ts
calc_ut(tjd_ut: number, ipl: number, iflag: number): Calc
```

Computes the position of body `ipl` at a moment given in **Universal Time**. Use this one unless you already work in TT.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT. Get it from [`utc_to_jd`](/api/time#utc_to_jd) (`data[1]`) or [`julday`](/api/time#julday). |
| `ipl` | Body number, such as `C.SE_MARS`. See [Bodies](/guide/bodies). |
| `iflag` | Calculation flags, combined with `\|`. Use `0` for plain tropical ecliptic positions. |

Returns [the result](#the-result).

**Example**

<<< @/examples/api/calc_ut.mjs

Output:

<<< @/examples/output/api/calc_ut.txt{text}

The returned `flag` is 258. That is `SEFLG_SPEED` (256) plus `SEFLG_SWIEPH` (2). The library always reports the ephemeris bit, as sweph does.

## calc

```ts
calc(tjd_et: number, ipl: number, iflag: number): Calc
```

Same as `calc_ut`, but the time is in **Terrestrial Time** (TT). TT is a uniform clock that runs ahead of UT by **Delta T** (about 69 seconds in 2025). See [Time](/guide/time).

| Argument | Meaning |
|---|---|
| `tjd_et` | Julian day in TT. TT = UT + [`deltat`](/api/time#deltat)(UT). |
| `ipl` | Body number. |
| `iflag` | Calculation flags. |

Returns [the result](#the-result).

**Example**

<<< @/examples/api/calc.mjs

Output:

<<< @/examples/output/api/calc.txt{text}

**open-ephemeris difference:** asteroids, Chiron, Pholus, bodies 15–20 and numbers from 10000 need asteroid data. The default engine has none, so they return `flag: -1` with an error. Planetary moons (9000+) are not supported. See [Accuracy and differences](/guide/accuracy).

## calc_pctr

```ts
calc_pctr(tjd_et: number, ipl: number, iplctr: number, iflag: number): Calc
```

Computes the position of body `ipl` as seen from the centre of another body `iplctr`. For example, the Earth seen from Mars. The time is in **TT**.

| Argument | Meaning |
|---|---|
| `tjd_et` | Julian day in TT. |
| `ipl` | The body you look at. |
| `iplctr` | The body you look from. Must be a real body (Sun, Moon, planets, Earth). Nodes and apogees are refused. |
| `iflag` | Calculation flags. `SEFLG_HELCTR`, `SEFLG_BARYCTR` and `SEFLG_TOPOCTR` are ignored. |

Returns [the result](#the-result). An unknown centre gives `flag: -1` and the error `illegal center planet number …`.

Light bending by the Sun is not applied when the centre is not the Earth.

**Example**

<<< @/examples/api/calc_pctr.mjs

Output:

<<< @/examples/output/api/calc_pctr.txt{text}

## get_planet_name

```ts
get_planet_name(ipl: number): string
```

Returns the name of a body number. Useful for labels and log messages.

| Argument | Meaning |
|---|---|
| `ipl` | Body number. |

Returns a string. Asteroid numbers (10000 and up) give `"<n>: not found (asteroid)"`, because there is no asteroid name file. Unknown numbers give `"name not found"`.

**Example**

<<< @/examples/api/get_planet_name.mjs

Output:

<<< @/examples/output/api/get_planet_name.txt{text}
