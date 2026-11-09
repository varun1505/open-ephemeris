# Coming from sweph

**Change one import.** Every function and constant of `sweph` exists with the same name, arguments and return shape.

```diff
- import sweph from 'sweph';
+ import sweph from 'open-ephemeris';
```

CommonJS works the same way:

```diff
- const sweph = require('sweph');
+ const sweph = require('open-ephemeris');
```

Named imports work too:

```js
import { calc_ut, houses_ex2, constants } from 'open-ephemeris';
```

## Steps

1. `npm uninstall sweph && npm install open-ephemeris`
2. Change the import.
3. Delete your `.se1` files (optional, see below).
4. Run your tests. Expect differences of a few arcseconds. See [Accuracy](/guide/accuracy).

## What you can delete

| Thing | Keep? |
|---|---|
| `.se1` data files (`sepl_*.se1`, `semo_*.se1`, `seas_*.se1`) | **Delete.** open-ephemeris does not read them. Leaving them does no harm |
| JPL files (`de431.eph` etc.) | Delete. They are not read |
| Native build tools, `node-gyp` setup, prebuilt binaries | Delete. There is no native code |
| `set_ephe_path(...)` call | Keep it **only** if you use your own `sefstars.txt` |
| `sefstars.txt` | Keep it if you edited it or need its exact star data. Otherwise the built-in catalogue (1,677 stars) is used |
| `close()` call | Works as in sweph: resets the sidereal mode and `set_topo` place |

## `set_ephe_path` and fixed stars

open-ephemeris has a built-in star catalogue. You do not need a star file.

If you call `set_ephe_path(dir)` and that folder contains `sefstars.txt`, open-ephemeris reads stars from **that file** instead. Use this if you added your own stars or want the exact positions from your file (agreement 0.003″ instead of 0.07″).

See [Fixed stars](/api/stars).

## What is the same

- All **102 functions**, with the same names and argument order.
- All **constants** in `sweph.constants`, with the same values.
- The same result shapes: `{ flag, error, data }`, `houses` with `data.houses` and `data.points`, eclipse `attributes`, and so on.
- The same TypeScript types. Code typed against sweph's declarations compiles unchanged.
- The same **argument checks**. A wrong type throws the same `TypeError` message.
- The same **global state**: `set_sid_mode`, `set_topo` and friends affect later calls, as in sweph.
- The same **error behaviour** when sweph has no data: asteroid calls return `flag: -1` with an error, like sweph without `seas_*.se1`.

## What is different

| Area | Difference |
|---|---|
| Asteroids (15–20, 10000+) | Not available. `flag: -1`. sweph needs `seas_*.se1` for these anyway |
| Planetary moons (9000+) | Not available |
| Precision | Planets within about 20″ of sweph with full `.se1` files. Sun and Moon within 5″. See [Accuracy](/guide/accuracy) |
| House system `'J'` (Savard-A) | Not implemented. `flag: -1` and Porphyry cusps |
| `SE_SIDBIT_SSY_PLANE` | Not supported |
| Ephemeris flags | `SEFLG_JPLEPH` and `SEFLG_MOSEPH` give the same result as `SEFLG_SWIEPH`. There is one engine |
| `set_jpl_file`, `set_interpolate_nut` | Accepted. No effect |
| `get_current_file_data` | Reports the engine's name and date range instead of a file |
| `get_library_path` | Returns `'open-ephemeris'` |
| `version()` | `"2.10.03-open-ephemeris.<version>"` |
| Sidereal time before 1850 or after 2050 | IAU 2006 model at all dates. sweph uses its own long-term model. Ancient house cusps differ slightly |
| `heliacal_pheno_ut` | Yallop crescent slots and `minTAV` are not filled |

The full list is on [Accuracy and differences](/guide/accuracy#known-differences).

## Testing your migration

Run old and new side by side for a sample of your real inputs:

```js
import sweph from 'sweph';
import eph from 'open-ephemeris';

const a = sweph.calc_ut(jd, 4, 256).data[0];
const b = eph.calc_ut(jd, 4, 256).data[0];
console.log('difference in arcseconds:', Math.abs(a - b) * 3600);
```

Differences of a few arcseconds are expected. A difference of degrees means a bug. Please [open an issue](https://github.com/varun1505/open-ephemeris/issues).

## Licence

sweph is AGPL-3.0 (or a paid Swiss Ephemeris licence). open-ephemeris is **MIT**. You only need to keep its licence notice. See the [LICENSE](https://github.com/varun1505/open-ephemeris/blob/main/LICENSE) file.
