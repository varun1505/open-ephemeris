# Transits and ingresses

Find **when a body reaches a given longitude**. An **ingress** is the moment a body enters a new sign. The same tools find returns, aspects to a natal point, and sankrantis.

## The script

<<< @/examples/recipes/transits.mjs

Output:

<<< @/examples/output/recipes/transits.txt{text}

## Which function?

| Body | Function | Returns |
|---|---|---|
| Sun | `solcross_ut(lon, startUt, flags)` | `{ date, error }` |
| Moon | `mooncross_ut(lon, startUt, flags)` | `{ date, error }` |
| A planet, heliocentric | `helio_cross_ut(body, lon, startUt, flags, dir)` | `{ date, flag, error }` |
| A planet, geocentric | No built-in function. Search with `calc_ut` (step 5 in the script) | – |
| The Moon crossing its node | `mooncross_node_ut(startUt, flags)` | `{ date, longitude, latitude, error }` |

`date` is a UT Julian day. Each function finds the **next** crossing after the start.

## How it works

**1. Tropical ingress.** `solcross_ut(0, start, flags)` finds the Sun at 0° Aries: the March equinox. Use 90, 180 and 270 for the other equinoxes and solstices.

**2. Sidereal ingress.** Add `SEFLG_SIDEREAL` to the flags, after `set_sid_mode`. The target is then a sidereal longitude. The Sun at sidereal 270° is **Makara Sankranti**.

**3. The Moon.** `mooncross_ut` works the same way. The script loops: each search starts from the last result.

**4. Heliocentric.** `helio_cross_ut` is for heliocentric longitudes, seen from the Sun. Planets never go retrograde from the Sun, so there is exactly one next crossing. `dir` is `1` to search forward and `-1` to search back.

**5. Geocentric planets.** Seen from the Earth, planets go retrograde. A planet can cross the same degree three times. There is no built-in function for this. The script checks the sign once a day, then narrows each change down to a minute by bisection. It reports whether the planet moved forward or back into the sign.

## Errors

| Function | On failure |
|---|---|
| `solcross_ut`, `mooncross_ut`, `mooncross_node_ut` | `error` is set and `date` is **one day before the start** |
| `helio_cross_ut` | `flag` is -1, `error` is set and `date` is 0 |

Always check `error` (or `flag`) before using `date`.

## Natal transits

To find when transiting Saturn reaches your natal Sun at 142.1°, use the step-5 search with a target longitude instead of a sign boundary. Test `eph.difdeg2n(lon, 142.1)` for a sign change between two days. `difdeg2n` gives the signed shortest distance from −180 to 180, so it works across 0° Aries.

## Accuracy

`solcross` agrees with sweph within 43 seconds, `mooncross` within 6 seconds. `helio_cross` follows the engine's velocity error. For slow outer planets it can be off by hours (up to 17 hours for Neptune).
