# Results and errors

Most functions return a plain object: **`{ flag, error, data }`**. Check `flag` before you use `data`.

## The shape

| Field | Meaning |
|---|---|
| `flag` | A number. **Below 0 means the call failed.** On success it often echoes the flags that were used. |
| `error` | A string. Empty on success. On failure it says why. Sometimes it holds a warning even on success. |
| `data` | The answer. An array of numbers, a single number or an object, depending on the function. |

Some functions add more fields. For example, `sol_eclipse_when_loc` adds `attributes`, and fixed-star functions add `name`.

## Checking for errors

<<< @/examples/guide/results.mjs

Output:

<<< @/examples/output/guide/results.txt{text}

Three things to notice:

1. **Mars worked.** `flag` is 258. That is `SEFLG_SPEED` (256) plus `SEFLG_SWIEPH` (2). The library always adds the ephemeris bit, as sweph does.
2. **Chiron failed.** `flag` is -1 and `data` is all zeros. The default engine has no asteroid data. Never use `data` when `flag` is below 0.
3. **A wrong argument type throws.** Passing a string where a number belongs raises a `TypeError`. These are programming mistakes, so they throw instead of returning a flag.

## Not every function has a flag

A few functions have a different shape:

| Function | Returns |
|---|---|
| `julday`, `deltat`, `sidtime`, `get_ayanamsa_ut`, `degnorm` and other simple helpers | A plain number |
| `revjul`, `jdut1_to_utc`, `utc_time_zone` | A date object `{ year, month, day, hour, ... }` |
| `houses` | `{ flag, data: { houses, points } }`, no `error` field |
| `solcross_ut`, `mooncross_ut` | `{ date, error }`. On failure `date` is one day **before** the start time |
| `helio_cross_ut` | `{ date, flag, error }` |
| `azalt`, `cotrans` | A plain array |
| `set_*` functions | Nothing |

Each [API page](/api/) shows the exact shape.

## Special flag values

Some functions use more than "below 0":

| Function | `flag` value | Meaning |
|---|---|---|
| `rise_trans` | `0` | Found |
| `rise_trans` | `-2` | The body never rises or never sets that day (near the poles) |
| `houses*` | `-1` | The system failed at this latitude (Placidus and Koch above the polar circles). Porphyry cusps are returned instead |
| eclipse functions | above `0` | A set of bits that describe the eclipse. See [Eclipses](/api/eclipses) |
| eclipse "how" functions | `0` | No eclipse at that place and time. Not an error |

## A helper you can copy

```js
function must(result) {
  if (result.flag < 0) throw new Error(result.error || 'calculation failed');
  return result.data;
}

const [lon, lat, dist, speed] = must(eph.calc_ut(jd, C.SE_MOON, C.SEFLG_SPEED));
```
