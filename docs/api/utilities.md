# Utilities

Small helpers for **angle arithmetic**, **formatting**, and **turning ecliptic coordinates into equatorial ones**.
None of them need a date or an ephemeris.

| Function | What it does |
|---|---|
| [`degnorm`](#degnorm) | Bring degrees into 0 to 360 |
| [`radnorm`](#radnorm) | Bring radians into 0 to 2π |
| [`difdegn`](#difdegn) | Distance from one angle to another, 0 to 360 |
| [`difdeg2n`](#difdeg2n) | Signed distance between angles, -180 to 180 |
| [`difrad2n`](#difrad2n) | Signed distance in radians, -π to π |
| [`deg_midp`](#deg_midp) | Midpoint of two longitudes |
| [`rad_midp`](#rad_midp) | Midpoint in radians |
| [`d2l`](#d2l) | Round to the nearest whole number |
| [`csnorm`](#csnorm) | Bring centiseconds into 0 to 360° |
| [`difcsn`](#difcsn) | Distance in centiseconds, 0 to 360° |
| [`difcs2n`](#difcs2n) | Signed distance in centiseconds |
| [`csroundsec`](#csroundsec) | Round centiseconds to whole arc seconds |
| [`cs2degstr`](#cs2degstr) | Format as degrees within a sign |
| [`cs2lonlatstr`](#cs2lonlatstr) | Format as a geographic coordinate, like `77E35'24` |
| [`cs2timestr`](#cs2timestr) | Format as a time, like `13:30:00` |
| [`split_deg`](#split_deg) | Split degrees into sign, degrees, minutes, seconds |
| [`cotrans`](#cotrans) | Ecliptic ↔ equatorial coordinates |
| [`cotrans_sp`](#cotrans_sp) | Same, with speeds |

## Angle helpers

All angle helpers return a plain number. This example covers all of them:

<<< @/examples/api/angles.mjs

Output:

<<< @/examples/output/api/angles.txt{text}

### degnorm

```ts
degnorm(deg: number): number
```

Returns the same angle in the range **0 ≤ x < 360**. `-30` becomes `330`.

### radnorm

```ts
radnorm(rad: number): number
```

Like `degnorm`, for radians. Range 0 ≤ x < 2π.

### difdegn

```ts
difdegn(deg1: number, deg2: number): number
```

How far you go from `deg2` to reach `deg1`, moving forward through the zodiac. Range 0 to 360. `difdegn(10, 350)` is `20`.

### difdeg2n

```ts
difdeg2n(deg1: number, deg2: number): number
```

`deg1 - deg2`, taking the **short way** round the circle. Range -180 to 180. Positive means `deg1` is ahead of `deg2`. Use it for **aspects** and **orbs**.

### difrad2n

```ts
difrad2n(rad1: number, rad2: number): number
```

Like `difdeg2n`, for radians. Range -π to π.

### deg_midp

```ts
deg_midp(deg1: number, deg2: number): number
```

The **midpoint** of two longitudes, on the shorter arc between them. `deg_midp(350, 20)` is `5`, not `185`.

### rad_midp

```ts
rad_midp(rad1: number, rad2: number): number
```

Like `deg_midp`, for radians.

### d2l

```ts
d2l(x: number): number
```

Rounds to the nearest whole number. Halves round **away from zero**: `2.5` gives `3`, `-2.5` gives `-3`. (`Math.round(-2.5)` gives `-2`.)

## Centisecond helpers

Some older code stores angles as whole numbers of **centiseconds**: hundredths of an arc second.

- 1° = 3,600″ = **360,000 centiseconds**
- 360° = 129,600,000 centiseconds

To convert: `cs = Math.round(deg * 360000)` and `deg = cs / 360000`.

New code rarely needs these. Use plain degrees and [`split_deg`](#split_deg) instead.

<<< @/examples/api/centiseconds.mjs

Output:

<<< @/examples/output/api/centiseconds.txt{text}

### csnorm

```ts
csnorm(csec: number): number
```

Brings a centisecond angle into 0 to 360°.

### difcsn

```ts
difcsn(csec1: number, csec2: number): number
```

Distance from `csec2` forward to `csec1`, in 0 to 360°. The centisecond twin of [`difdegn`](#difdegn).

### difcs2n

```ts
difcs2n(csec1: number, csec2: number): number
```

Signed short distance, -180° to 180°. The centisecond twin of [`difdeg2n`](#difdeg2n).

### csroundsec

```ts
csroundsec(csec: number): number
```

Rounds to whole arc seconds (a multiple of 100). It never rounds up into the next sign. So 29°59′59.7″ stays at 29°59′59″, not 0° of the next sign.

### cs2degstr

```ts
cs2degstr(csec: number): string
```

Formats the position **within its sign**, like `" 3°27'24"`. The sign itself is dropped: 123° prints as 3°. Seconds are cut off, not rounded. The degrees are padded to two characters.

### cs2lonlatstr

```ts
cs2lonlatstr(csec: number, pchar: string, mchar: string): string
```

Formats a geographic coordinate, like `77E35'24`.

| Argument | Meaning |
|---|---|
| `csec` | The angle in centiseconds |
| `pchar` | Letter for positive values, for example `'N'` or `'E'` |
| `mchar` | Letter for negative values, for example `'S'` or `'W'` |

It rounds to whole seconds. It leaves out the seconds when they are zero.

### cs2timestr

```ts
cs2timestr(csec: number, sep: string, suppresszero: boolean): string
```

Formats a time, like `13:30:00`. Here the input counts **time** centiseconds: 1 hour = 360,000.

| Argument | Meaning |
|---|---|
| `csec` | Time in hundredths of a second |
| `sep` | Separator, usually `':'` |
| `suppresszero` | `true` drops `:00` seconds |

## split_deg

```ts
split_deg(ddeg: number, roundflag: number): {
  degree: number; minute: number; second: number; fraction: number; sign: number;
}
```

Splits decimal degrees into parts. It can also find the **zodiac sign** or the **nakshatra**.

A **nakshatra** is one of 27 equal parts of the zodiac used in Vedic astrology. Each is 13°20′ wide.

| Argument | Meaning |
|---|---|
| `ddeg` | Angle in decimal degrees |
| `roundflag` | Sum of the `SE_SPLIT_DEG_*` bits below, or 0 |

| Bit | Effect |
|---|---|
| `SE_SPLIT_DEG_ROUND_SEC` | Round to the nearest second |
| `SE_SPLIT_DEG_ROUND_MIN` | Round to the nearest minute |
| `SE_SPLIT_DEG_ROUND_DEG` | Round to the nearest degree |
| `SE_SPLIT_DEG_ZODIACAL` | Split into 30° signs. `degree` is then the degree within the sign. |
| `SE_SPLIT_DEG_NAKSHATRA` | Split into 27 nakshatras. `degree` is then the degree within the nakshatra. |
| `SE_SPLIT_DEG_KEEP_SIGN` | Rounding never pushes the value into the next sign or nakshatra |
| `SE_SPLIT_DEG_KEEP_DEG` | Rounding never pushes the value into the next whole degree |

The result:

| Field | Meaning |
|---|---|
| `degree` | Whole degrees |
| `minute` | Whole arc minutes |
| `second` | Whole arc seconds |
| `fraction` | Rest of the second, 0 to 1. Always 0 when you round. |
| `sign` | With `ZODIACAL`: the sign, 0 = Aries … 11 = Pisces. With `NAKSHATRA`: the nakshatra, 0 = Ashwini … 26 = Revati. Otherwise: `1` for a positive angle, `-1` for a negative one. |

Without a rounding bit, floating-point noise can show: 0°10′ may come out as 0°9′59.9999″. Add `SE_SPLIT_DEG_ROUND_SEC` for display.

`ZODIACAL` wins if you pass both `ZODIACAL` and `NAKSHATRA`. Negative angles are not split into nakshatras.

<<< @/examples/api/split_deg.mjs

Output:

<<< @/examples/output/api/split_deg.txt{text}

## cotrans

```ts
cotrans(xpo: [number, number, number], eps: number): [number, number, number]
```

Turns **ecliptic** coordinates into **equatorial** ones, or back. See [Coordinates](/guide/coordinates).

| Argument | Meaning |
|---|---|
| `xpo` | `[longitude, latitude, distance]` or `[right ascension, declination, distance]`, degrees |
| `eps` | Obliquity in degrees. **Negative** for ecliptic → equatorial. **Positive** for equatorial → ecliptic. |

Returns the new `[angle, angle, distance]`. The distance is passed through unchanged.

The sign rule is easy to get wrong. Mathematically the function rotates by `eps` about the x axis. Going from the ecliptic to the equator is a rotation by minus the obliquity.

For a planet, [`calc_ut`](/api/calc#calc_ut) with `SEFLG_EQUATORIAL` gives the same answer directly. Use `cotrans` for points you computed yourself, such as a house cusp.

## cotrans_sp

```ts
cotrans_sp(
  xpo: [number, number, number, number, number, number], eps: number,
): [number, number, number, number, number, number]
```

Like [`cotrans`](#cotrans), and also turns the daily speeds.

| Argument | Meaning |
|---|---|
| `xpo` | `[lon, lat, dist, lonSpeed, latSpeed, distSpeed]`, degrees and degrees per day. The output of `calc_ut` with `SEFLG_SPEED` fits directly. |
| `eps` | Obliquity in degrees, same sign rule as `cotrans` |

Returns six values in the same order.

<<< @/examples/api/cotrans.mjs

Output:

<<< @/examples/output/api/cotrans.txt{text}
