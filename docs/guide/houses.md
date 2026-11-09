# Houses

**Short version:** `houses(jd_ut, lat, lon, 'P')` gives 12 cusps and the ascendant and MC. For sidereal houses use `houses_ex2(jd_ut, C.SEFLG_SIDEREAL, lat, lon, hsys)`.

## What houses are

The **houses** divide the sky around one place, at one moment, into 12 parts. They depend on the time and place of birth. That is why they need latitude and longitude, and planets do not.

The key points:

| Point | What it is |
|---|---|
| **Ascendant** (Asc, lagna) | The degree of the ecliptic rising on the eastern horizon |
| **Midheaven** (MC) | The degree of the ecliptic crossing the meridian (due south in the northern hemisphere) |
| **Descendant** | Opposite the ascendant. Asc + 180° |
| **IC** | Opposite the MC. MC + 180° |

A **cusp** is the start of a house. Cusp 1 is usually the ascendant. Cusp 10 is usually the MC.

## The functions

| Function | Takes | Gives | Sidereal? |
|---|---|---|---|
| `houses(jd, lat, lon, hsys)` | Date and place | Cusps and points | No |
| `houses_ex(jd, flags, lat, lon, hsys)` | Same, plus flags | Cusps and points | Yes, with `SEFLG_SIDEREAL` |
| `houses_ex2(jd, flags, lat, lon, hsys)` | Same, plus flags | Cusps, points **and their speeds** | Yes |
| `houses_armc(armc, lat, eps, hsys)` | ARMC instead of a date | Cusps and points | No |
| `houses_armc_ex2(armc, lat, eps, hsys)` | ARMC | With speeds | No |
| `house_pos(armc, lat, eps, hsys, [lon, lat])` | A body's position | Its house, as 1.0 to 12.999 | – |

::: warning Argument order
House functions take **latitude, then longitude**, as two numbers. `rise_trans` and others take a `[longitude, latitude, altitude]` array. This matches sweph.
:::

## The result

```js
{
  flag: 0,
  data: {
    houses: [c1, c2, …, c12],   // cusps in degrees (36 for Gauquelin 'G')
    points: [asc, mc, armc, vertex, equasc, coasc1, coasc2, polasc],
    // houses_ex2 also has housesSpeed and pointsSpeed
  }
}
```

| `points[i]` | Constant | Meaning |
|---|---|---|
| 0 | `SE_ASC` | Ascendant |
| 1 | `SE_MC` | Midheaven |
| 2 | `SE_ARMC` | ARMC (see below) |
| 3 | `SE_VERTEX` | Vertex: where the ecliptic meets the prime vertical in the west |
| 4 | `SE_EQUASC` | Equatorial ascendant |
| 5 | `SE_COASC1` | Co-ascendant (Walter Koch) |
| 6 | `SE_COASC2` | Co-ascendant (Michael Munkasey) |
| 7 | `SE_POLASC` | Polar ascendant (Munkasey) |

`houses[0]` is cusp 1. **The index is one less than the house number.**

## Example

<<< @/examples/guide/houses.mjs

Output:

<<< @/examples/output/guide/houses.txt{text}

## ARMC

**ARMC** is the right ascension of the MC. In plain terms: the local sidereal time, in degrees. It says how far the sky has turned at that place.

You need it for `houses_armc` and `house_pos`. Get it from `points[2]` of any house call. You also need the **obliquity** `eps`. Get it with `calc_ut(jd, C.SE_ECL_NUT, 0).data[0]`.

`houses_armc` is useful when you already have sidereal time (for example, in a progression or direction technique), or to draw a chart for a moment without a date.

## Which house is a planet in?

Comparing longitudes with cusps works for most systems. But a planet with ecliptic latitude can fall in a different house in quadrant systems. `house_pos` handles that:

```js
const pos = eph.house_pos(armc, lat, eps, 'P', [planetLon, planetLat]).data; // 11.16
const house = Math.floor(pos);                                               // 11
```

For whole-sign houses, count signs from the ascendant's sign instead. See the [Vedic chart recipe](/recipes/vedic-chart).

## House systems

Pass a one-letter code as `hsys`.

| Code | System | Notes |
|---|---|---|
| `'P'` | Placidus | The most common Western system |
| `'K'` | Koch | |
| `'W'` | Whole sign | Each house is one sign. Common in Vedic and Hellenistic work |
| `'E'` | Equal | 30° houses from the ascendant |
| `'O'` | Porphyry | |
| `'R'` | Regiomontanus | |
| `'C'` | Campanus | |
| `'B'` | Alcabitius | |
| `'M'` | Morinus | |
| `'T'` | Polich/Page (Topocentric) | |
| `'G'` | Gauquelin sectors | Returns **36** cusps, not 12 |

There are more. The full table is in [Houses API](/api/houses).

**Placidus and Koch fail near the poles.** Above about 66° latitude some cusps do not exist. The functions then return `flag: -1` and Porphyry cusps. Whole sign, equal and Porphyry work everywhere.

## Sidereal houses

Pass `SEFLG_SIDEREAL` to `houses_ex` or `houses_ex2`. Call `set_sid_mode` first.

```js
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const h = eph.houses_ex2(jd, C.SEFLG_SIDEREAL, lat, lon, 'W');
h.data.points[0]; // sidereal ascendant (lagna)
```

The cusps and points are shifted by the ayanamsa. For whole sign (`'W'`), the cusps are laid out again on sidereal sign boundaries. So cusp 1 is the start of the lagna's sidereal sign.

ARMC (`points[2]`) is never shifted. It is not a zodiac position.

## Accuracy

| What | Difference from sweph |
|---|---|
| `houses_armc` | about 1e-10° (closed-form systems), 1e-7° (Placidus, Gauquelin) |
| Houses by date, 1900–2030 | 0.006″ |

For ancient dates, sidereal time differs a little from sweph, and so do the cusps. See [Accuracy](/guide/accuracy).
