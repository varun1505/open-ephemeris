# Rise, set and horizon

These functions find **rising, setting and meridian times**, and convert positions to **azimuth and altitude**.
They also model **refraction**: the bending of light by the air, which lifts objects near the horizon.

| Function | What it does |
|---|---|
| [`rise_trans`](#rise_trans) | Next rise, set or meridian transit of a body or star |
| [`rise_trans_true_hor`](#rise_trans_true_hor) | Same, for a horizon that is higher or lower than flat (hills, sea) |
| [`azalt`](#azalt) | Ecliptic or equatorial position → azimuth and altitude |
| [`azalt_rev`](#azalt_rev) | Azimuth and altitude → ecliptic or equatorial position |
| [`refrac`](#refrac) | True altitude ↔ apparent altitude, simple model |
| [`refrac_extended`](#refrac_extended) | Same, for an observer above sea level, with the dip of the horizon |

## Words used on this page

- **Altitude**: height above the horizon in degrees. 0 is on the horizon, 90 is straight up.
- **True altitude**: where the body would be with no air.
- **Apparent altitude**: where you see it. Refraction makes it a little higher, about 0.5° at the horizon.
- **Azimuth**: direction along the horizon. In these functions it is measured **from south, turning west**: south = 0, west = 90, north = 180, east = 270. For the usual compass bearing (north = 0, east = 90), add 180 and normalise.
- **Meridian transit**: the moment a body crosses the meridian, the north-south line overhead. For the Sun that is local noon. The lower transit is the crossing below the horizon, 12 hours later.
- **Dip of the horizon**: from a height, the visible horizon lies below the flat (mathematical) horizon. The dip is that angle, a negative number.

## Location order

`geopos` is always **`[longitude, latitude, altitude]`**:

| Slot | Meaning |
|---|---|
| 0 | Longitude in degrees, east positive |
| 1 | Latitude in degrees, north positive |
| 2 | Height above sea level in metres |

This is the reverse of [`houses`](/api/houses#houses), which takes latitude first.

## Air pressure and temperature

Several functions take `atpress` and `attemp`.

| Argument | Meaning |
|---|---|
| `atpress` | Air pressure in hPa (same as mbar). Sea level is about 1013.25. Pass **0** to estimate it from `geopos[2]`. |
| `attemp` | Air temperature in °C. 15 is a normal value. |

For rise and set times you can pass `0, 0`. The difference is a few seconds at most.

## rise_trans

```ts
rise_trans(
  tjd_ut: number, ipl: number, starname: string | null, epheflag: number, rsmi: number,
  geopos: [number, number, number], atpress: number, attemp: number,
): { flag: number; error: string; data: number }
```

Finds the **next** rise, set or meridian transit after `tjd_ut`.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Start of the search, Julian day in UT. The function looks forward from here. |
| `ipl` | Body number, for example `SE_SUN` or `SE_MOON`. Ignored when `starname` is given. |
| `starname` | Fixed star name (see [Naming a star](/api/stars#naming-a-star)), or `null` |
| `epheflag` | Ephemeris flag, usually `SEFLG_SWIEPH` |
| `rsmi` | Which event, plus options. See [the rsmi bits](#the-rsmi-bits). |
| `geopos` | `[longitude, latitude, metres]` |
| `atpress` | Air pressure in hPa, 0 = estimate |
| `attemp` | Air temperature in °C |

| Field | Meaning |
|---|---|
| `data` | Julian day (UT) of the event |
| `flag` | **0** = found. **-2** = no such event: the body stays above or below the horizon (for example the midnight sun). **-1** = error, for example an unknown star. |
| `error` | Message for -1 and -2, else `''` |

Always check `flag` before you use `data`. When `flag` is -2, `data` is 0.

To get a local date and time, convert `data` with [`jdut1_to_utc`](/api/time#jdut1_to_utc), then apply your time zone ([`utc_time_zone`](/api/time#utc_time_zone)).

Tip: to find the sunrise of a given **local** day, start the search at local midnight converted to UT. Starting at noon finds the next morning's sunrise.

### The rsmi bits

Pick **one event**:

| Constant | Event |
|---|---|
| `SE_CALC_RISE` | Rise. This is also the default when no event bit is set. |
| `SE_CALC_SET` | Set |
| `SE_CALC_MTRANSIT` | Upper meridian transit (culmination) |
| `SE_CALC_ITRANSIT` | Lower meridian transit |

Then add any **options** with `|`:

| Constant | Effect |
|---|---|
| `SE_BIT_DISC_CENTER` | Use the centre of the disc. The default is the upper edge. |
| `SE_BIT_DISC_BOTTOM` | Use the lower edge of the disc |
| `SE_BIT_NO_REFRACTION` | Ignore refraction |
| `SE_BIT_CIVIL_TWILIGHT` | Sun at -6°: civil dawn (with RISE) or dusk (with SET) |
| `SE_BIT_NAUTIC_TWILIGHT` | Sun at -12°: nautical twilight |
| `SE_BIT_ASTRO_TWILIGHT` | Sun at -18°: astronomical twilight |
| `SE_BIT_GEOCTR_NO_ECL_LAT` | Use the body's position from the Earth's centre, with its ecliptic latitude set to 0 |
| `SE_BIT_FIXED_DISC_SIZE` | Use a fixed disc size: the Sun at 1 AU, the Moon at its mean distance |
| `SE_BIT_FORCE_SLOW_METHOD` | Use a slower, step-by-step search. It is already used for stars and near the poles. |
| `SE_BIT_HINDU_RISING` | Sunrise as many Indian almanacs define it: disc centre, no refraction, no ecliptic latitude. Equal to `SE_BIT_DISC_CENTER \| SE_BIT_NO_REFRACTION \| SE_BIT_GEOCTR_NO_ECL_LAT`. |

If you set both a rise/set bit and a transit bit, rise/set wins.

Side effect: `rise_trans` stores `geopos` as the observer position, as [`set_topo`](/api/settings#set_topo) would. Later calls with `SEFLG_TOPOCTR` use it. sweph does the same.

<<< @/examples/api/rise_trans.mjs

Output:

<<< @/examples/output/api/rise_trans.txt{text}

See the [sunrise recipe](/recipes/rise-set) for a full example in local time.

## rise_trans_true_hor

```ts
rise_trans_true_hor(
  tjd_ut: number, ipl: number, starname: string | null, epheflag: number, rsmi: number,
  geopos: [number, number, number], atpress: number, attemp: number, horhgt: number,
): { flag: number; error: string; data: number }
```

Like [`rise_trans`](#rise_trans), for a horizon that is not flat.

The extra argument:

| Argument | Meaning |
|---|---|
| `horhgt` | Height of the local horizon in degrees. Positive for hills or buildings. Negative for a horizon below eye level, such as the sea seen from a cliff. 0 gives the same result as `rise_trans`. |

The result is the same as `rise_trans`.

<<< @/examples/api/rise_trans_true_hor.mjs

Output:

<<< @/examples/output/api/rise_trans_true_hor.txt{text}

## azalt

```ts
azalt(
  tjd_ut: number, calc_flag: number, geopos: [number, number, number],
  atpress: number, attemp: number, xin: [number, number, number],
): [number, number, number]
```

Converts a position into **azimuth and altitude** for an observer.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT |
| `calc_flag` | `SE_ECL2HOR` if `xin` is ecliptic. `SE_EQU2HOR` if `xin` is equatorial. |
| `geopos` | `[longitude, latitude, metres]` |
| `atpress` | Air pressure in hPa, 0 = estimate |
| `attemp` | Air temperature in °C |
| `xin` | `[longitude, latitude, distance]` or `[right ascension, declination, distance]`, degrees. The distance is not used. |

Returns an array:

| Slot | Meaning |
|---|---|
| 0 | Azimuth in degrees, from south, turning west |
| 1 | True altitude in degrees |
| 2 | Apparent altitude in degrees (with refraction) |

For the most exact horizon position of a planet, compute it with `SEFLG_TOPOCTR` first (after [`set_topo`](/api/settings#set_topo)). That removes the parallax, which matters most for the Moon (up to 1°).

<<< @/examples/api/azalt.mjs

Output:

<<< @/examples/output/api/azalt.txt{text}

## azalt_rev

```ts
azalt_rev(
  tjd_ut: number, calc_flag: number, geopos: [number, number, number], xin: [number, number],
): [number, number]
```

The reverse of [`azalt`](#azalt). It turns azimuth and altitude back into sky coordinates.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT |
| `calc_flag` | `SE_HOR2ECL` for ecliptic output. `SE_HOR2EQU` for equatorial output. |
| `geopos` | `[longitude, latitude, metres]` |
| `xin` | `[azimuth, true altitude]`, degrees. Azimuth from south, turning west. |

Returns `[longitude, latitude]` or `[right ascension, declination]` in degrees.

The altitude must be the **true** altitude. If you measured an apparent altitude, convert it with [`refrac`](#refrac) first.

<<< @/examples/api/azalt_rev.mjs

Output:

<<< @/examples/output/api/azalt_rev.txt{text}

## refrac

```ts
refrac(inalt: number, atpress: number, attemp: number, calc_flag: number): number
```

Converts between true and apparent altitude with a simple refraction formula. It assumes an observer at sea level.

| Argument | Meaning |
|---|---|
| `inalt` | Altitude in degrees |
| `atpress` | Air pressure in hPa |
| `attemp` | Air temperature in °C |
| `calc_flag` | `SE_TRUE_TO_APP`: true → apparent. `SE_APP_TO_TRUE`: apparent → true. |

Returns the converted altitude in degrees.

If the result would be below 0°, the input comes back unchanged. The body is under the horizon and refraction does not apply.

<<< @/examples/api/refrac.mjs

Output:

<<< @/examples/output/api/refrac.txt{text}

## refrac_extended

```ts
refrac_extended(
  inalt: number, geoalt: number, atpress: number, attemp: number, lapse_rate: number, calc_flag: number,
): { data: number; extended: [number, number, number, number] }
```

Like [`refrac`](#refrac), for an observer above sea level. From a height you can see a little below the flat horizon, down to the **dip**.

| Argument | Meaning |
|---|---|
| `inalt` | Altitude in degrees |
| `geoalt` | Observer height in metres |
| `atpress` | Air pressure in hPa |
| `attemp` | Air temperature in °C |
| `lapse_rate` | How fast the air cools with height, in kelvin per metre. 0.0065 is the standard value. |
| `calc_flag` | `SE_TRUE_TO_APP` or `SE_APP_TO_TRUE` |

| Field | Meaning |
|---|---|
| `data` | The converted altitude in degrees |
| `extended[0]` | True altitude |
| `extended[1]` | Apparent altitude |
| `extended[2]` | Refraction (apparent minus true) |
| `extended[3]` | Dip of the horizon (0 or negative) |

If the body is below the dip, it cannot be seen. Then `data` is the input, and the refraction is 0.

<<< @/examples/api/refrac_extended.mjs

Output:

<<< @/examples/output/api/refrac_extended.txt{text}
