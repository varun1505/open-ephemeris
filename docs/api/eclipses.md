# Eclipses and occultations

These functions find **solar eclipses**, **lunar eclipses** and **occultations** (the Moon passing in front of a planet or star). They give the times, the type, and how the event looks from a place.

All times in and out are **Julian days in UT**. See [Time](/guide/time) if that is new to you.

| Function | What it does |
|---|---|
| [`sol_eclipse_when_glob`](#sol_eclipse_when_glob) | Next solar eclipse anywhere on Earth |
| [`sol_eclipse_when_loc`](#sol_eclipse_when_loc) | Next solar eclipse visible from a place |
| [`sol_eclipse_where`](#sol_eclipse_where) | Where the centre of the shadow is at a given moment |
| [`sol_eclipse_how`](#sol_eclipse_how) | How a solar eclipse looks from a place at a given moment |
| [`lun_eclipse_when`](#lun_eclipse_when) | Next lunar eclipse |
| [`lun_eclipse_when_loc`](#lun_eclipse_when_loc) | Next lunar eclipse visible from a place |
| [`lun_eclipse_how`](#lun_eclipse_how) | How a lunar eclipse looks from a place at a given moment |
| [`lun_occult_when_glob`](#lun_occult_when_glob) | Next occultation of a planet or star anywhere on Earth |
| [`lun_occult_when_loc`](#lun_occult_when_loc) | Next occultation visible from a place |
| [`lun_occult_where`](#lun_occult_where) | Where the centre of an occultation is at a given moment |

## Words used on this page

| Word | Meaning |
|---|---|
| **Umbra** | The dark core of a shadow. Inside it, the light source is fully hidden. |
| **Penumbra** | The lighter outer part of a shadow. Inside it, the light source is partly hidden. |
| **Total** solar eclipse | The Moon covers the whole Sun. |
| **Annular** solar eclipse | The Moon is too far away to cover the Sun. A ring of Sun stays visible. |
| **Hybrid** solar eclipse | Total along part of its path and annular along the rest. |
| **Partial** eclipse | Only part of the Sun (or Moon) is covered. |
| **Penumbral** lunar eclipse | The Moon passes only through the Earth's penumbra. It dims slightly. |
| **Central** eclipse | The axis of the Moon's shadow touches the Earth. |
| **Contacts** | The moments the edges of the two discs touch. First contact starts the eclipse, fourth contact ends it. Second and third contact start and end totality (or annularity). |
| **Magnitude** | How deep the eclipse is. For a solar eclipse, the fraction of the Sun's diameter covered. Above 1 means total. |
| **Saros** | A cycle of about 18 years. Eclipses one saros apart look alike. Each eclipse belongs to a numbered saros series and has a member number within it. |

## Common arguments

| Name | Meaning |
|---|---|
| `tjd_start` | Julian day (UT) to start searching from. |
| `tjd_ut` | Julian day (UT) of the moment to look at. |
| `ifl` | Ephemeris flag. Pass `C.SEFLG_SWIEPH`. open-ephemeris has one engine, so the value does not change the result. |
| `ifltype` | Which eclipse types to look for. `0` means any type. See [The type filter](#the-type-filter). |
| `backwards` | `false` searches forward in time. `true` searches back and finds the previous event. It must be a real boolean. |
| `geopos` | The observer: `[longitude, latitude, altitude]`. Degrees, east and north positive. Altitude in metres above sea level. |
| `ipl` | Body number for occultations, for example `C.SE_VENUS`. Use `0` with a star name. |
| `starname` | A fixed star name, such as `'Regulus'`, or `null` for a planet. See [Fixed stars](/api/stars). |

## Reading the flag

Every function returns `{ flag, error, data }`, and some add `attributes`.

- `flag` below 0 means failure. `error` says why.
- Otherwise `flag` is a **bitmask**. Each bit is one fact about the eclipse. Test bits with `&`.

```js
if (r.flag < 0) throw new Error(r.error);
const isTotal = (r.flag & C.SE_ECL_TOTAL) !== 0;
```

**Type bits**

| Constant | Value | Meaning |
|---|---|---|
| `SE_ECL_CENTRAL` | 1 | The shadow axis touches the Earth |
| `SE_ECL_NONCENTRAL` | 2 | The shadow axis misses the Earth |
| `SE_ECL_TOTAL` | 4 | Total |
| `SE_ECL_ANNULAR` | 8 | Annular (solar only) |
| `SE_ECL_PARTIAL` | 16 | Partial |
| `SE_ECL_ANNULAR_TOTAL` (also `SE_ECL_HYBRID`) | 32 | Hybrid (solar only) |
| `SE_ECL_PENUMBRAL` | 64 | Penumbral (lunar only) |

**Visibility bits** (only from the `_loc` and `_how` functions)

| Constant | Value | Meaning |
|---|---|---|
| `SE_ECL_VISIBLE` | 128 | Some part of the event can be seen from the place |
| `SE_ECL_MAX_VISIBLE` | 256 | The maximum can be seen |
| `SE_ECL_1ST_VISIBLE` | 512 | First contact can be seen (lunar: partial phase begins) |
| `SE_ECL_2ND_VISIBLE` | 1024 | Second contact can be seen (lunar: total phase begins) |
| `SE_ECL_3RD_VISIBLE` | 2048 | Third contact can be seen (lunar: total phase ends) |
| `SE_ECL_4TH_VISIBLE` | 4096 | Fourth contact can be seen (lunar: partial phase ends) |
| `SE_ECL_PENUMBBEG_VISIBLE` | 8192 | Lunar: penumbral phase begins above the horizon |
| `SE_ECL_PENUMBEND_VISIBLE` | 16384 | Lunar: penumbral phase ends above the horizon |
| `SE_ECL_OCC_BEG_DAYLIGHT` | 8192 | Occultation: the Sun is up at the start |
| `SE_ECL_OCC_END_DAYLIGHT` | 16384 | Occultation: the Sun is up at the end |

The lunar names `SE_ECL_PARTBEG_VISIBLE`, `SE_ECL_TOTBEG_VISIBLE`, `SE_ECL_TOTEND_VISIBLE` and `SE_ECL_PARTEND_VISIBLE` have the same values as the 1st to 4th contact bits.

A small decoder:

```js
function solarType(flag) {
  if (flag & C.SE_ECL_TOTAL) return 'total';
  if (flag & C.SE_ECL_ANNULAR) return 'annular';
  if (flag & C.SE_ECL_ANNULAR_TOTAL) return 'hybrid';
  if (flag & C.SE_ECL_PARTIAL) return 'partial';
  return 'none';
}
```

## The type filter

`ifltype` picks which eclipses a search accepts.

- `0` accepts every type.
- A **single type bit** accepts that type, central or not. For example `C.SE_ECL_ANNULAR`.
- To combine several types, also add a centrality bit. For example `C.SE_ECL_TOTAL | C.SE_ECL_ANNULAR | C.SE_ECL_CENTRAL` finds central total or annular eclipses.
- Several type bits **without** a centrality bit match nothing. The search then fails with `flag: -1`.
- Some combinations cannot exist: central partial eclipses, non-central hybrid eclipses, and annular lunar eclipses. These fail at once with an error message.
- For lunar eclipses the centrality bits are ignored. Use `SE_ECL_TOTAL`, `SE_ECL_PARTIAL`, `SE_ECL_PENUMBRAL`, or a mix.

**open-ephemeris difference:** when no matching eclipse exists, sweph can search for a very long time. open-ephemeris gives up after about 600 years and returns `flag: -1` with the error `open-ephemeris: no eclipse of the requested type exists`. Unused data slots are always `0`.

## Accuracy

Contact times are within **10 seconds** of sweph and magnitudes within **0.002**. Occultation times are within 20 seconds; grazing occultations can differ by up to 77 seconds. See [Accuracy](/guide/accuracy).

---

## sol_eclipse_when_glob

```ts
sol_eclipse_when_glob(tjd_start: number, ifl: number, ifltype: number, backwards: boolean):
  { flag: number; error: string; data: EclipseTimes3 }
```

Finds the next (or previous) solar eclipse anywhere on Earth. The times are for the Earth as a whole, not for one place.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_start` | Julian day (UT) to search from |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |
| `ifltype` | Types to accept, `0` for any. See [The type filter](#the-type-filter) |
| `backwards` | `true` to search back in time |

**Returns** `flag`: the eclipse type bits, or -1. `data`: 10 Julian days (UT). `0` means the phase does not happen.

| Slot | Meaning |
|---|---|
| 0 | Greatest eclipse (the maximum) |
| 1 | When the eclipse happens at local noon somewhere |
| 2 | Eclipse begins anywhere on Earth |
| 3 | Eclipse ends everywhere |
| 4 | Total or annular phase begins |
| 5 | Total or annular phase ends |
| 6 | Central phase begins |
| 7 | Central phase ends |
| 8 | Hybrid: annular changes to total |
| 9 | Hybrid: total changes to annular |

**Example**

<<< @/examples/api/sol_eclipse_when_glob.mjs

Output:

<<< @/examples/output/api/sol_eclipse_when_glob.txt{text}

## sol_eclipse_when_loc

```ts
sol_eclipse_when_loc(tjd_start: number, ifl: number, geopos: [number, number, number], backwards: boolean):
  { flag: number; error: string; data: EclipseTimes4; attributes: EclipseAttributes2 }
```

Finds the next (or previous) solar eclipse that can be seen from one place. It skips eclipses that happen below the horizon there.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_start` | Julian day (UT) to search from |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |
| `geopos` | `[longitude, latitude, altitude in metres]` |
| `backwards` | `true` to search back in time |

**Returns** `flag`: type bits plus visibility bits, or -1.

`data`: 7 Julian days (UT). `0` means it does not happen.

| Slot | Meaning |
|---|---|
| 0 | Maximum as seen from the place. If the maximum is below the horizon, this is sunrise or sunset instead |
| 1 | First contact |
| 2 | Second contact (total or annular begins) |
| 3 | Third contact (total or annular ends) |
| 4 | Fourth contact |
| 5 | Sunrise, if the Sun rises during the eclipse |
| 6 | Sunset, if the Sun sets during the eclipse |

`attributes`: the same 11 values as [`sol_eclipse_how`](#sol_eclipse_how), at the time in `data[0]`.

**Example**

<<< @/examples/api/sol_eclipse_when_loc.mjs

Output:

<<< @/examples/output/api/sol_eclipse_when_loc.txt{text}

## sol_eclipse_where

```ts
sol_eclipse_where(tjd_ut: number, ifl: number):
  { flag: number; error: string; data: EclipseCoords; attributes: EclipseAttributes2 }
```

Finds where on Earth the centre of the Moon's shadow falls at a given moment. Use it to draw the central line of an eclipse path.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_ut` | Julian day (UT) of the moment |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |

**Returns** `flag`: type bits at that moment. `0` (with an error message) if there is no eclipse at that time.

`data`: 10 numbers, as longitude/latitude pairs in degrees.

| Slot | Meaning |
|---|---|
| 0, 1 | Longitude and latitude of the central line. If the axis misses the Earth, the point nearest to it |
| 2, 3 | Northern limit of the umbra |
| 4, 5 | Southern limit of the umbra |
| 6, 7 | Northern limit of the penumbra |
| 8, 9 | Southern limit of the penumbra |

`attributes`: the same 11 values as [`sol_eclipse_how`](#sol_eclipse_how), for an observer at that central point.

**open-ephemeris difference:** only slots 0 and 1 are filled. Slots 2 to 9 are `0`. sweph leaves them unset too.

**Example**

<<< @/examples/api/sol_eclipse_where.mjs

Output:

<<< @/examples/output/api/sol_eclipse_where.txt{text}

## sol_eclipse_how

```ts
sol_eclipse_how(tjd_ut: number, ifl: number, geopos: [number, number, number]):
  { flag: number; error: string; data: EclipseAttributes2 }
```

Describes a solar eclipse as seen from one place at one moment: how much of the Sun is covered and where the Sun is in the sky.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_ut` | Julian day (UT) of the moment |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |
| `geopos` | `[longitude, latitude, altitude in metres]` |

**Returns** `flag`: type bits plus `SE_ECL_VISIBLE`, or `0` if no eclipse is visible from there at that time.

`data`: 11 numbers.

| Slot | Meaning |
|---|---|
| 0 | Fraction of the Sun's diameter covered by the Moon |
| 1 | Diameter of the Moon divided by diameter of the Sun |
| 2 | Fraction of the Sun's disc (area) covered. In a total eclipse this is the square of slot 1, so it can be above 1 |
| 3 | Width of the umbra on the Earth, in km. Negative for a total eclipse |
| 4 | Azimuth of the Sun, in degrees |
| 5 | True altitude of the Sun above the horizon, in degrees |
| 6 | Apparent altitude of the Sun, with refraction |
| 7 | Angular distance between the centres of the Moon and Sun, in degrees |
| 8 | Eclipse magnitude (slot 1 if total or annular, otherwise slot 0) |
| 9 | Saros series number |
| 10 | Member number within that saros series |

When nothing is visible, only slots 4 to 7 are filled.

**Example**

<<< @/examples/api/sol_eclipse_how.mjs

Output:

<<< @/examples/output/api/sol_eclipse_how.txt{text}

## lun_eclipse_when

```ts
lun_eclipse_when(tjd_start: number, ifl: number, ifltype: number, backwards: boolean):
  { flag: number; error: string; data: EclipseTimes }
```

Finds the next (or previous) lunar eclipse. A lunar eclipse looks the same from everywhere the Moon is up, so the times are global.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_start` | Julian day (UT) to search from |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |
| `ifltype` | `0`, or any mix of `SE_ECL_TOTAL`, `SE_ECL_PARTIAL`, `SE_ECL_PENUMBRAL` |
| `backwards` | `true` to search back in time |

**Returns** `flag`: the type bit, or -1. `data`: 8 Julian days (UT). `0` means the phase does not happen.

| Slot | Meaning |
|---|---|
| 0 | Maximum |
| 1 | Not used (always 0) |
| 2 | Partial phase begins (Moon enters the umbra) |
| 3 | Partial phase ends |
| 4 | Total phase begins |
| 5 | Total phase ends |
| 6 | Penumbral phase begins |
| 7 | Penumbral phase ends |

**Example**

<<< @/examples/api/lun_eclipse_when.mjs

Output:

<<< @/examples/output/api/lun_eclipse_when.txt{text}

## lun_eclipse_when_loc

```ts
lun_eclipse_when_loc(tjd_start: number, ifl: number, geopos: [number, number, number], backwards: boolean):
  { flag: number; error: string; data: EclipseTimes2; attributes: LunEclipseAttributes }
```

Finds the next (or previous) lunar eclipse that can be seen from one place. It skips eclipses that happen while the Moon is below the horizon there.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_start` | Julian day (UT) to search from |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |
| `geopos` | `[longitude, latitude, altitude in metres]` |
| `backwards` | `true` to search back in time |

**Returns** `flag`: type bits plus visibility bits, or -1. The type is the deepest phase visible from the place. For example, a total eclipse where only the partial phase is above the horizon is reported as partial.

`data`: 10 Julian days (UT). A phase that happens while the Moon is below the horizon is `0`.

| Slot | Meaning |
|---|---|
| 0 | Maximum. If it is below the horizon, moonrise or moonset instead |
| 1 | Not used (always 0) |
| 2 | Partial phase begins |
| 3 | Partial phase ends |
| 4 | Total phase begins |
| 5 | Total phase ends |
| 6 | Penumbral phase begins |
| 7 | Penumbral phase ends |
| 8 | Moonrise, if the Moon rises during the eclipse |
| 9 | Moonset, if the Moon sets during the eclipse |

`attributes`: the same 11 values as [`lun_eclipse_how`](#lun_eclipse_how), at the time in `data[0]`.

**Example**

<<< @/examples/api/lun_eclipse_when_loc.mjs

Output:

<<< @/examples/output/api/lun_eclipse_when_loc.txt{text}

## lun_eclipse_how

```ts
lun_eclipse_how(tjd_ut: number, ifl: number, geopos: [number, number, number]):
  { flag: number; error: string; data: LunEclipseAttributes }
```

Describes a lunar eclipse at one moment: how deep it is and where the Moon is in the sky from one place.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_ut` | Julian day (UT) of the moment |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |
| `geopos` | `[longitude, latitude, altitude in metres]`. Used only for slots 4 to 6 |

**Returns** `flag`: the type bit if the Moon is above the horizon and in shadow, otherwise `0`.

`data`: 11 numbers.

| Slot | Meaning |
|---|---|
| 0 | Umbral magnitude: how far the Moon is inside the umbra, in Moon diameters |
| 1 | Penumbral magnitude: the same for the penumbra |
| 2 | Not used (always 0) |
| 3 | Not used (always 0) |
| 4 | Azimuth of the Moon, in degrees |
| 5 | True altitude of the Moon, in degrees |
| 6 | Apparent altitude of the Moon, with refraction |
| 7 | Distance of the Moon from the point opposite the Sun, in degrees |
| 8 | Eclipse magnitude (same as slot 0) |
| 9 | Saros series number |
| 10 | Member number within that saros series |

**Example**

<<< @/examples/api/lun_eclipse_how.mjs

Output:

<<< @/examples/output/api/lun_eclipse_how.txt{text}

## lun_occult_when_glob

```ts
lun_occult_when_glob(tjd_start: number, ipl: number, starname: string | null, ifl: number, ifltype: number, backwards: boolean):
  { flag: number; error: string; data: EclipseTimes3 }
```

Finds the next (or previous) time the Moon passes in front of a planet or a fixed star, as seen from somewhere on Earth.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_start` | Julian day (UT) to search from |
| `ipl` | Body number, for example `C.SE_SATURN`. Ignored when `starname` is given |
| `starname` | Star name, or `null` for a planet |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |
| `ifltype` | Types to accept, `0` for any. Same rules as for solar eclipses. "Total" means the Moon covers the whole object |
| `backwards` | `true` to search back in time |

**Returns** the same shape as [`sol_eclipse_when_glob`](#sol_eclipse_when_glob). Slot 2 is when the occultation begins anywhere, slot 3 when it ends everywhere.

You cannot occult the Moon or the Earth. Those return `flag: -1`.

**Example**

<<< @/examples/api/lun_occult_when_glob.mjs

Output:

<<< @/examples/output/api/lun_occult_when_glob.txt{text}

## lun_occult_when_loc

```ts
lun_occult_when_loc(tjd_start: number, ipl: number, starname: string | null, ifl: number, geopos: [number, number, number], backwards: boolean):
  { flag: number; error: string; data: EclipseTimes4; attributes: EclipseAttributes }
```

Finds the next (or previous) occultation that can be seen from one place.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_start` | Julian day (UT) to search from |
| `ipl` | Body number. Ignored when `starname` is given |
| `starname` | Star name, or `null` for a planet |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |
| `geopos` | `[longitude, latitude, altitude in metres]` |
| `backwards` | `true` to search back in time |

**Returns** `flag`: type bits plus visibility bits, or -1. `SE_ECL_OCC_BEG_DAYLIGHT` and `SE_ECL_OCC_END_DAYLIGHT` tell you if the Sun is up at the start or end.

`data`: 7 Julian days (UT), like [`sol_eclipse_when_loc`](#sol_eclipse_when_loc).

| Slot | Meaning |
|---|---|
| 0 | Maximum |
| 1 | First contact (the object starts to disappear) |
| 2 | Second contact (the object is fully hidden) |
| 3 | Third contact (the object starts to reappear) |
| 4 | Fourth contact (the object is fully back) |
| 5 | The object rises during the occultation |
| 6 | The object sets during the occultation |

`attributes`: the first 8 values of [`sol_eclipse_how`](#sol_eclipse_how), with the object in place of the Sun. There is no magnitude or saros.

**Example**

<<< @/examples/api/lun_occult_when_loc.mjs

Output:

<<< @/examples/output/api/lun_occult_when_loc.txt{text}

## lun_occult_where

```ts
lun_occult_where(tjd_ut: number, ipl: number, starname: string | null, ifl: number):
  { flag: number; error: string; data: EclipseCoords; attributes: LunEclipseAttributes2 }
```

Finds where on Earth the centre of an occultation falls at a given moment. It works like [`sol_eclipse_where`](#sol_eclipse_where), for a planet or star.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_ut` | Julian day (UT) of the moment |
| `ipl` | Body number. Ignored when `starname` is given |
| `starname` | Star name, or `null` for a planet |
| `ifl` | Ephemeris flag, `C.SEFLG_SWIEPH` |

**Returns** `flag`: type bits, or `0` with an error if there is no occultation at that time. The message says "no solar eclipse", as in sweph.

`data`: same layout as [`sol_eclipse_where`](#sol_eclipse_where). Only slots 0 and 1 are filled.

`attributes`: 8 numbers.

| Slot | Meaning |
|---|---|
| 0 | How much of the object's diameter the Moon covers. For a small object that is fully hidden, this is much larger than 1 |
| 1 | Diameter of the Moon divided by diameter of the object |
| 2 | Fraction of the object's disc covered |
| 3 | Width of the shadow core on the Earth, in km. Negative when the object is fully hidden |
| 4 | Azimuth of the object, in degrees |
| 5 | True altitude of the object, in degrees |
| 6 | Apparent altitude, with refraction |
| 7 | Angular distance between the Moon and the object, in degrees |

**Example**

<<< @/examples/api/lun_occult_where.mjs

Output:

<<< @/examples/output/api/lun_occult_where.txt{text}

See also the recipe [Next eclipse from a place](/recipes/eclipses).
