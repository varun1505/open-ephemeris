# Fixed stars

These functions give the **position** and **brightness** of fixed stars.
A built-in catalogue of **1,677 stars** ships with the library. You need no data file.

| Function | What it does |
|---|---|
| [`fixstar_ut`](#fixstar_ut) | Position of a star at a UT Julian day. Name prefixes allowed. |
| [`fixstar`](#fixstar) | Same, at a TT Julian day |
| [`fixstar2_ut`](#fixstar2_ut) | Position at a UT Julian day. Exact names only. |
| [`fixstar2`](#fixstar2) | Same, at a TT Julian day |
| [`fixstar_mag`](#fixstar_mag) | Visual magnitude. Name prefixes allowed. |
| [`fixstar2_mag`](#fixstar2_mag) | Visual magnitude. Exact names only. |

The two families differ only in **how they look up the name**. Positions are identical.

## Naming a star

You can name a star in three ways:

| You pass | Example | Meaning |
|---|---|---|
| A traditional name | `'Spica'` | Case and spaces are ignored |
| A comma, then the **Bayer designation** | `',alVir'` | Greek letter (shortened) plus constellation (shortened). `alVir` = α Virginis. |
| A number | `'1'` | The star's position in the catalogue's list |

`'Spica,alVir'` also works. This is the form the functions give back in `name`.

How the two families read the name:

| Rule | `fixstar`, `fixstar_ut`, `fixstar_mag` | `fixstar2`, `fixstar2_ut`, `fixstar2_mag` |
|---|---|---|
| Traditional name | **Prefix** is enough: `'Aldeb'` finds Aldebaran. An exact match wins over a prefix match. | **Exact** name only |
| `'Name,desig'` | Uses the name part | Uses the designation part |
| `',desig'` | Exact designation first, then prefix | Exact designation only |
| Two stars with the same name | The first in the list | The one with the lower designation (Revati → `zePsc`) |
| Number `n` | The `n`th star in catalogue order | The `n`th star, sorted by designation |

The built-in catalogue numbers star components, for example `al-1Cen`. It also accepts the plain form `alCen`.

## Using your own sefstars.txt

Do you have your own `sefstars.txt` file, perhaps with stars you added? Point the library at its folder:

```js
eph.set_ephe_path('/path/to/folder'); // the folder that holds sefstars.txt
```

From then on, every star function reads **your file** instead of the built-in list. With your own file, the name rules match sweph exactly. (The built-in list also prefers exact matches before prefixes.)

- You can give several folders, separated by `:` (or `;` on Windows). The first one with a `sefstars.txt` wins.
- The file is read again when it changes on disk.
- This works in **Node** only. Browsers and Workers have no file system, so they always use the built-in list.

See [`set_ephe_path`](/api/settings#set_ephe_path).

**open-ephemeris difference:** with your own `sefstars.txt`, positions match sweph to 0.003″. With the built-in catalogue they match to 0.07″. See [Accuracy](/guide/accuracy).

## The position result

`fixstar`, `fixstar_ut`, `fixstar2` and `fixstar2_ut` all return:

```ts
{ flag: number; error: string; name: string; data: [number, number, number, number, number, number] }
```

| Field | Meaning |
|---|---|
| `flag` | The flags used, or **-1** on error |
| `error` | Error message, or `''` |
| `name` | The full name found, as `'Name,desig'`. On error, your input. |
| `data` | Position, like [`calc_ut`](/api/calc#calc_ut) |

| Slot | Meaning (default flags) |
|---|---|
| `data[0]` | Ecliptic longitude, degrees |
| `data[1]` | Ecliptic latitude, degrees |
| `data[2]` | Distance in AU. Stars with no known parallax get a very large number. |
| `data[3]` | Longitude speed, degrees per day. Needs `SEFLG_SPEED`, else 0. |
| `data[4]` | Latitude speed, degrees per day |
| `data[5]` | Distance speed, AU per day |

Flags work as for planets: `SEFLG_SIDEREAL`, `SEFLG_EQUATORIAL`, `SEFLG_J2000`, `SEFLG_XYZ`, `SEFLG_RADIANS` and so on. See [Calculation flags](/guide/flags). `SEFLG_TOPOCTR` needs [`set_topo`](/api/settings#set_topo) first, or you get `flag: -1`.

A star's tropical longitude grows by about 50″ per year, or 1.4° per century. Most of that is **precession**: the slow turning of the Earth's axis, which moves the zodiac's starting point. A small part is the star's own motion across the sky (**proper motion**).

The speed in `data[3]` is the speed at that moment. It also contains a yearly wobble from **aberration** (the tilt of starlight caused by the Earth's orbital motion). So one day's speed times 365 does not give the yearly drift. Compare two dates instead, as the example does.

## fixstar_ut

```ts
fixstar_ut(star: string, tjd_ut: number, iflag: number): {
  flag: number; error: string; name: string; data: [number, number, number, number, number, number];
}
```

Position of a star at a moment given in **UT**. Name prefixes are allowed.

| Argument | Meaning |
|---|---|
| `star` | Star name. See [Naming a star](#naming-a-star). |
| `tjd_ut` | Julian day in UT. See [Time](/guide/time). |
| `iflag` | Calculation flags |

Returns [the position result](#the-position-result).

<<< @/examples/api/fixstar.mjs

Output:

<<< @/examples/output/api/fixstar.txt{text}

## fixstar

```ts
fixstar(star: string, tjd_et: number, iflag: number): {
  flag: number; error: string; name: string; data: [number, number, number, number, number, number];
}
```

Like [`fixstar_ut`](#fixstar_ut), but the time is in **TT** (Terrestrial Time). To get TT from UT, add [`deltat`](/api/time#deltat). The example above shows both.

## fixstar2_ut

```ts
fixstar2_ut(star: string, tjd_ut: number, iflag: number): {
  flag: number; error: string; name: string; data: [number, number, number, number, number, number];
}
```

Like [`fixstar_ut`](#fixstar_ut), with the stricter **exact-name** rules. A misspelled or shortened name fails instead of matching some other star. Prefer this family when names come from users.

The arguments and result are the same as `fixstar_ut`.

<<< @/examples/api/fixstar2.mjs

Output:

<<< @/examples/output/api/fixstar2.txt{text}

## fixstar2

```ts
fixstar2(star: string, tjd_et: number, iflag: number): {
  flag: number; error: string; name: string; data: [number, number, number, number, number, number];
}
```

Like [`fixstar2_ut`](#fixstar2_ut), with the time in **TT**.

## fixstar_mag

```ts
fixstar_mag(star: string): { flag: number; error: string; name: string; data: number }
```

The star's **visual magnitude**: how bright it looks. Smaller numbers are brighter. Sirius is -1.46. The faintest stars you can see with the naked eye are about 6.

Name prefixes are allowed.

| Argument | Meaning |
|---|---|
| `star` | Star name |

| Field | Meaning |
|---|---|
| `data` | Visual magnitude |
| `name` | Full name found |
| `flag` | 0, or -1 if not found |
| `error` | Error message, or `''` |

## fixstar2_mag

```ts
fixstar2_mag(star: string): { flag: number; error: string; name: string; data: number }
```

Like [`fixstar_mag`](#fixstar_mag), with exact-name rules.

<<< @/examples/api/fixstar_mag.mjs

Output:

<<< @/examples/output/api/fixstar_mag.txt{text}
