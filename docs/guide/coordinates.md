# Coordinates

A position in the sky needs two angles. There are **three common ways** to measure them. Each uses a different "equator" and a different starting point.

| System | Measured along | Angles | Get it with |
|---|---|---|---|
| **Ecliptic** | The Sun's yearly path | Longitude, latitude | `calc_ut(jd, body, 0)` (the default) |
| **Equatorial** | The Earth's equator, projected on the sky | Right ascension, declination | `calc_ut(jd, body, C.SEFLG_EQUATORIAL)` |
| **Horizontal** | Your local horizon | Azimuth, altitude | `azalt(...)` |

## Ecliptic

The **ecliptic** is the path the Sun seems to follow through the year. The zodiac is laid out along it.

- **Longitude** (`data[0]`): 0 to 360°, starting at the March equinox point (0° Aries). This is the number astrologers use.
- **Latitude** (`data[1]`): degrees north (+) or south (−) of the ecliptic. The Sun's is always near 0. The Moon's goes up to about ±5°.

## Equatorial

The Earth's equator, extended onto the sky, is the **celestial equator**. It is tilted about 23.44° to the ecliptic. That tilt is the **obliquity**.

- **Right ascension** (RA, `data[0]`): like longitude, but along the celestial equator. open-ephemeris gives it in **degrees**. Divide by 15 for hours.
- **Declination** (`data[1]`): degrees north or south of the celestial equator.

Declination is used for parallels and contra-parallels, and for primary directions.

## Horizontal

The **horizontal** system is tied to one place and one moment.

- **Altitude**: degrees above the horizon. Negative means below it.
- **Azimuth**: the compass direction.

::: warning Azimuth starts in the south
`azalt` measures azimuth **from south, through west**. So 0° is south and 90° is west. This matches sweph. For a normal compass bearing (0° = north, 90° = east), add 180° and take the result modulo 360.
:::

`azalt` returns two altitudes:

- **True altitude**: the geometric one.
- **Apparent altitude**: including **refraction**. The air bends light, so a body near the horizon looks about half a degree higher than it is.

## All three for one moment

<<< @/examples/guide/coordinates.mjs

Output:

<<< @/examples/output/guide/coordinates.txt{text}

The Moon is 5° above the western horizon in Bangalore, shortly after sunset.

## Converting between them

| From → to | Function |
|---|---|
| Ecliptic ↔ equatorial | `cotrans(xyz, -eps)` / `cotrans(xyz, eps)`, or just ask `calc_ut` with or without `SEFLG_EQUATORIAL` |
| Ecliptic or equatorial → horizontal | `azalt(jd, C.SE_ECL2HOR or C.SE_EQU2HOR, geopos, pressure, temperature, xin)` |
| Horizontal → ecliptic or equatorial | `azalt_rev(jd, C.SE_HOR2ECL or C.SE_HOR2EQU, geopos, [az, alt])` |
| True ↔ apparent altitude | `refrac` |

`eps` is the obliquity. Get it from `calc_ut(jd, C.SE_ECL_NUT, 0).data[0]`.

For `cotrans`, a negative obliquity turns ecliptic into equatorial, and a positive one turns equatorial into ecliptic. See [Utilities](/api/utilities#cotrans) and [Rise, set and horizon](/api/horizon#azalt).

## Centre of the view

By default the observer is at the **Earth's centre** (geocentric). Two flags move it:

| Flag | Observer |
|---|---|
| `SEFLG_TOPOCTR` | A place on the Earth's surface. Set it with `set_topo(lon, lat, alt)` |
| `SEFLG_HELCTR` | The Sun's centre |

See [Calculation flags](/guide/flags).
