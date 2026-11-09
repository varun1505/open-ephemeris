# Houses

These functions work out **house cusps**, the **ascendant and MC**, and **which house a body is in**.
For the ideas behind houses, read the [Houses guide](/guide/houses) first.

| Function | What it does |
|---|---|
| [`houses`](#houses) | Cusps and angles for a date and place |
| [`houses_ex`](#houses_ex) | Same, with flags (sidereal, radians, no nutation) |
| [`houses_ex2`](#houses_ex2) | Same as `houses_ex`, plus daily speeds and an error message |
| [`houses_armc`](#houses_armc) | Cusps from ARMC, latitude and obliquity, with no date |
| [`houses_armc_ex2`](#houses_armc_ex2) | Same as `houses_armc`, plus speeds |
| [`house_name`](#house_name) | The name of a house system letter |
| [`house_pos`](#house_pos) | The house position of a body, as a number like 8.81 |
| [`gauquelin_sector`](#gauquelin_sector) | The Gauquelin sector (1 to 36) of a body |

## Words used on this page

- **Cusp**: the line where a house starts. Cusp 1 is the start of house 1.
- **Ascendant**: the point of the ecliptic rising on the eastern horizon.
- **MC** (Medium Coeli): the point of the ecliptic due south, on the meridian.
- **ARMC**: the right ascension of the MC. It equals the local sidereal time in degrees.
- **Obliquity**: the tilt of the Earth's axis against the ecliptic, about 23.44°.

All angles are in degrees. Latitude is positive north. Longitude is positive east.

## The result

The dated functions and the ARMC functions all return the same shape.

```ts
{
  flag: number,          // 0 = fine, -1 = problem (see below)
  error?: string,        // only in the _ex2 functions
  data: {
    houses: number[],    // 12 cusps (36 for system 'G')
    points: number[],    // 8 special points, see the table
    housesSpeed?: number[], // _ex2 only: daily speed of each cusp
    pointsSpeed?: number[], // _ex2 only: daily speed of each point
  }
}
```

`houses[0]` is cusp 1, `houses[11]` is cusp 12.

The `points` array:

| Slot | Constant | Meaning |
|---|---|---|
| 0 | `SE_ASC` | Ascendant |
| 1 | `SE_MC` | MC |
| 2 | `SE_ARMC` | ARMC (sidereal time in degrees) |
| 3 | `SE_VERTEX` | Vertex: where the ecliptic crosses the prime vertical in the west |
| 4 | `SE_EQUASC` | Equatorial ascendant (also called the east point) |
| 5 | `SE_COASC1` | Co-ascendant, after Walter Koch |
| 6 | `SE_COASC2` | Co-ascendant, after Michael Munkasey |
| 7 | `SE_POLASC` | Polar ascendant, after Munkasey |

**When `flag` is -1**: the system has no answer for that place. This happens with Placidus (`P`), Koch (`K`), Gauquelin (`G`) and Sunshine/alt. (`i`) inside the polar circles. You still get cusps: they are **Porphyry** cusps instead. The `_ex2` functions say this in `error`.

**An unknown system letter** is treated as Placidus, with `flag` 0. Check the letter yourself if it comes from user input.

## House systems

Pass one letter as `hsys`. This table is the real output of [`house_name`](#house_name):

| Letter | Name |
|---|---|
| `A` | equal |
| `B` | Alcabitius |
| `C` | Campanus |
| `D` | equal (MC) |
| `E` | equal |
| `F` | Carter poli-equ. |
| `G` | Gauquelin sectors |
| `H` | horizon/azimut |
| `I` | Sunshine |
| `i` | Sunshine/alt. |
| `J` | Savard-A |
| `K` | Koch |
| `L` | Pullen SD |
| `M` | Morinus |
| `N` | equal/1=Aries |
| `O` | Porphyry |
| `P` | Placidus |
| `Q` | Pullen SR |
| `R` | Regiomontanus |
| `S` | Sripati |
| `T` | Polich/Page |
| `U` | Krusinski-Pisa-Goelzer |
| `V` | equal/Vehlow |
| `W` | equal/ whole sign |
| `X` | axial rotation system/Meridian houses |
| `Y` | APC houses |

Notes:

- `A` and `E` are the same system: equal houses from the ascendant.
- `W` is **whole sign**: house 1 is the whole sign the ascendant is in.
- `G` returns **36 sectors**, not 12.
- `I` and `i` (Sunshine) need the Sun's declination. The dated functions find it for you. The ARMC functions take it as the `decl` argument.

**open-ephemeris difference:** `J` (Savard-A) is not implemented. It returns `flag: -1` and Porphyry cusps.

## houses

```ts
houses(tjd_ut: number, geolat: number, geolon: number, hsys: string): {
  flag: number;
  data: { houses: number[]; points: number[] };
}
```

Cusps and angles for a moment and a place. The result is **tropical**. For sidereal houses use [`houses_ex`](#houses_ex).

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT. See [Time](/guide/time). |
| `geolat` | Latitude in degrees, north positive |
| `geolon` | Longitude in degrees, east positive |
| `hsys` | House system letter |

Note the order: **latitude before longitude** here. Most other functions take `[longitude, latitude, altitude]`.

Returns the [result shape](#the-result) without speeds.

<<< @/examples/api/houses.mjs

Output:

<<< @/examples/output/api/houses.txt{text}

## houses_ex

```ts
houses_ex(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: string): {
  flag: number;
  data: { houses: number[]; points: number[] };
}
```

Like [`houses`](#houses), with a flag argument.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT |
| `iflag` | Flags. These three matter: `SEFLG_SIDEREAL`, `SEFLG_RADIANS`, `SEFLG_NONUT`. Others are ignored. |
| `geolat` | Latitude in degrees |
| `geolon` | Longitude in degrees |
| `hsys` | House system letter |

What the flags do:

| Flag | Effect |
|---|---|
| `SEFLG_SIDEREAL` | Cusps and points are sidereal. Call [`set_sid_mode`](/api/ayanamsa#set_sid_mode) first. |
| `SEFLG_RADIANS` | Cusps and points come back in radians |
| `SEFLG_NONUT` | Uses mean sidereal time and mean obliquity (no nutation) |

With `SEFLG_SIDEREAL`, whole sign (`W`) houses are laid out on the **sidereal** signs. System `N` always starts at 0° of the sidereal zodiac. `points[2]` (ARMC) never changes with the zodiac.

<<< @/examples/api/houses_ex.mjs

Output:

<<< @/examples/output/api/houses_ex.txt{text}

## houses_ex2

```ts
houses_ex2(tjd_ut: number, iflag: number, geolat: number, geolon: number, hsys: string): {
  flag: number;
  error: string;
  data: { houses: number[]; points: number[]; housesSpeed: number[]; pointsSpeed: number[] };
}
```

Like [`houses_ex`](#houses_ex). It also gives the **daily speed** of every cusp and point, and an error message.

The arguments are the same as `houses_ex`.

| Field | Meaning |
|---|---|
| `flag` | 0 = fine, -1 = system failed and Porphyry was used |
| `error` | Why it failed, or `''` |
| `data.houses`, `data.points` | As in [the result](#the-result) |
| `data.housesSpeed[i]` | Speed of cusp `i + 1`, degrees per day |
| `data.pointsSpeed[i]` | Speed of `points[i]`, degrees per day |

Cusps move fast: a full turn in about a day. So speeds are around 300 to 400 degrees per day.

<<< @/examples/api/houses_ex2.mjs

Output:

<<< @/examples/output/api/houses_ex2.txt{text}

## houses_armc

```ts
houses_armc(armc: number, geolat: number, eps: number, hsys: string, decl?: number): {
  flag: number;
  data: { houses: number[]; points: number[] };
}
```

Cusps from the ARMC, latitude and obliquity. No date is needed. Use it for **composite charts**, progressed charts, or any chart where you already have the ARMC.

| Argument | Meaning |
|---|---|
| `armc` | ARMC in degrees (local sidereal time × 15) |
| `geolat` | Latitude in degrees |
| `eps` | Obliquity of the ecliptic in degrees. For the true obliquity, read slot 0 of `calc_ut(jd, SE_ECL_NUT, 0)`. |
| `hsys` | House system letter |
| `decl` | Optional. The Sun's declination in degrees. Only the Sunshine systems (`I`, `i`) use it. Default 0. |

The result is always tropical.

<<< @/examples/api/houses_armc.mjs

Output:

<<< @/examples/output/api/houses_armc.txt{text}

## houses_armc_ex2

```ts
houses_armc_ex2(armc: number, geolat: number, eps: number, hsys: string, decl?: number): {
  flag: number;
  error: string;
  data: { houses: number[]; points: number[]; housesSpeed: number[]; pointsSpeed: number[] };
}
```

Like [`houses_armc`](#houses_armc), plus speeds and an error message. The arguments are the same.

Speeds are in degrees per day. They assume the ARMC turns at the normal sidereal rate (about 360.99° per day). The obliquity and declination are held fixed.

<<< @/examples/api/houses_armc_ex2.mjs

Output:

<<< @/examples/output/api/houses_armc_ex2.txt{text}

## house_name

```ts
house_name(hsys: string): string
```

The name of a house system. Only the first character counts. An unknown letter returns `'Placidus'`.

| Argument | Meaning |
|---|---|
| `hsys` | House system letter |

<<< @/examples/api/house_name.mjs

The output is the [house systems table](#house-systems) above.

## house_pos

```ts
house_pos(armc: number, geolat: number, eps: number, hsys: string, xpin: [number, number]): {
  error: string;
  data: number;
}
```

Which house a body is in, and how far through it. The answer is a number from 1 up to (not including) 13. `8.81` means house 8, 81% of the way to cusp 9.

| Argument | Meaning |
|---|---|
| `armc` | ARMC in degrees |
| `geolat` | Latitude in degrees |
| `eps` | Obliquity in degrees |
| `hsys` | House system letter |
| `xpin` | `[longitude, latitude]` of the body, ecliptic, degrees. **Tropical**, even for a sidereal chart. |

| Field | Meaning |
|---|---|
| `data` | House position, 1.0 to 12.999… (1 to 36.999… for `G`) |
| `error` | A warning, or `''` |

The body's ecliptic latitude counts. A planet a few degrees off the ecliptic can fall in a different house than its longitude alone suggests. Pass `0` as the latitude to ignore it.

<<< @/examples/api/house_pos.mjs

Output:

<<< @/examples/output/api/house_pos.txt{text}

## gauquelin_sector

```ts
gauquelin_sector(
  tjd_ut: number, ipl: number, starname: string | null, iflag: number, imeth: number,
  geopos: [number, number, number], atpress: number, attemp: number,
): { flag: number; error: string; data: number }
```

The **Gauquelin sector** of a body. Michel Gauquelin split the daily circle into 36 sectors. Sector 1 starts at the rising point. Sectors run clockwise: 1 to 18 above the horizon, 19 to 36 below.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT |
| `ipl` | Body number. Ignored when `starname` is given. |
| `starname` | Fixed star name, or `null` for a planet |
| `iflag` | Ephemeris flag, for example `SEFLG_SWIEPH` |
| `imeth` | Method, 0 to 5. See below. |
| `geopos` | `[longitude, latitude, altitude in metres]` |
| `atpress` | Air pressure in hPa (mbar). 0 = estimate from altitude. Methods 3 and 5 use it. |
| `attemp` | Air temperature in °C. Methods 3 and 5 use it. |

Methods:

| `imeth` | How the sector is found |
|---|---|
| 0 | From the ecliptic position, with the body's latitude |
| 1 | From the ecliptic position, latitude set to 0 |
| 2 | From rise and set times of the disc centre, no refraction |
| 3 | From rise and set times of the disc centre, with refraction |
| 4 | From rise and set times of the disc edge, no refraction |
| 5 | From rise and set times of the disc edge, with refraction |

| Field | Meaning |
|---|---|
| `data` | Sector, 1.0 to 36.999… |
| `flag` | 0 = fine, -1 = error |
| `error` | Error message, or `''`. Methods 2 to 5 fail for a body that never rises or never sets that day. |

<<< @/examples/api/gauquelin_sector.mjs

Output:

<<< @/examples/output/api/gauquelin_sector.txt{text}
