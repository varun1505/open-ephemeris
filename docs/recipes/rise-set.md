# Sunrise, sunset, moonrise

Rise, set and meridian times for the Sun and Moon at one place, on one local date. It also shows twilight and what happens near the poles.

## The script

<<< @/examples/recipes/rise-set.mjs

Output:

<<< @/examples/output/recipes/rise-set.txt{text}

## How it works

`rise_trans(start, body, starName, epheFlag, event, geopos, pressure, temperature)` finds the **next** event after `start`.

| Argument | Value in the script |
|---|---|
| `start` | Local midnight, as a UT Julian day: `julday(y, m, d, 0) − offset / 24` |
| `body` | `C.SE_SUN` or `C.SE_MOON` (or any planet) |
| `starName` | `null` for a planet. A star name for a star |
| `epheFlag` | `C.SEFLG_SWIEPH` |
| `event` | `SE_CALC_RISE`, `SE_CALC_SET`, `SE_CALC_MTRANSIT` (upper meridian, "noon") or `SE_CALC_ITRANSIT` (lower meridian) |
| `geopos` | `[longitude, latitude, altitude in metres]`. **Longitude first** |
| `pressure`, `temperature` | Air pressure in hPa and temperature in °C, for refraction. `1013.25` and `15` are standard |

The result is `{ flag, error, data }`. `data` is the event time as a UT Julian day.

| `flag` | Meaning |
|---|---|
| `0` | Found |
| `-2` | The body does not rise or set that day. It stays above or below the horizon |
| `-1` | Error. See `error` |

## Starting from local midnight

`rise_trans` looks forward from `start`. Start at **local midnight**, not UT midnight. Otherwise, for places far from Greenwich, you can get the event for the wrong local day.

The Moon rises about 50 minutes later each day. So on some days it **does not rise at all** in local time. Then the "next moonrise" is on the next local date. Check the date of the result.

## Options

Add these bits to `event` with `|`:

| Bit | Effect |
|---|---|
| `SE_BIT_CIVIL_TWILIGHT` | Sun 6° below the horizon. The end of dusk, or the start of dawn |
| `SE_BIT_NAUTIC_TWILIGHT` | Sun 12° below |
| `SE_BIT_ASTRO_TWILIGHT` | Sun 18° below. True darkness |
| `SE_BIT_DISC_CENTER` | Use the centre of the disc instead of its upper edge |
| `SE_BIT_NO_REFRACTION` | Ignore the bending of light by the air |
| `SE_BIT_HINDU_RISING` | Disc centre, no refraction, and no ecliptic latitude: the Hindu definition |

See [Rise, set and horizon](/api/horizon) for all bits.

## Accuracy

Sun, Moon and star times agree with sweph to **under 1 second**. Planets to 5 seconds. Real sunrise varies by more than that with the weather, because refraction changes.
