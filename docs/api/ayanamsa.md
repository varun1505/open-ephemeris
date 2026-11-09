# Ayanamsa and sidereal

These functions choose a **sidereal zodiac** and tell you its **ayanamsa**.

- The **tropical zodiac** starts at the spring equinox point. Western astrology uses it.
- The **sidereal zodiac** is fixed to the stars. Vedic astrology uses it.
- The **ayanamsa** is the angle between the two. It grows by about 50 arcseconds a year, because the Earth's axis slowly turns (this is called **precession**). In 2024 the Lahiri ayanamsa is about 24.2°.

Sidereal longitude = tropical longitude − ayanamsa. See [Sidereal and ayanamsas](/guide/sidereal) for the concepts.

| Function | What it does |
|---|---|
| [`set_sid_mode`](#set_sid_mode) | Choose the ayanamsa used by `SEFLG_SIDEREAL` |
| [`get_ayanamsa_ex_ut`](#get_ayanamsa_ex_ut) | True ayanamsa (with nutation) at a UT Julian day |
| [`get_ayanamsa_ex`](#get_ayanamsa_ex) | Same, at a TT Julian day |
| [`get_ayanamsa_ut`](#get_ayanamsa_ut) | Mean ayanamsa (no nutation) at a UT Julian day |
| [`get_ayanamsa`](#get_ayanamsa) | Same, at a TT Julian day |
| [`get_ayanamsa_name`](#get_ayanamsa_name) | Name of an ayanamsa mode |

**Which one should I use?** Call `set_sid_mode` once. Then pass `SEFLG_SIDEREAL` to `calc_ut` and `houses_ex2`. If you need the ayanamsa itself, use `get_ayanamsa_ex_ut`. It matches what `SEFLG_SIDEREAL` subtracts.

## set_sid_mode

```ts
set_sid_mode(sid_mode: number, t0: number, ayan_t0: number): void
```

Chooses the ayanamsa. The choice is **global**: it applies to every later call that uses `SEFLG_SIDEREAL`, until you change it. The default is Fagan/Bradley (mode 0).

| Argument | Meaning |
|---|---|
| `sid_mode` | A mode constant such as `C.SE_SIDM_LAHIRI`. You may add option bits with `\|` (see below). |
| `t0` | Only for `C.SE_SIDM_USER`: the reference date, as a Julian day in TT. Otherwise pass `0`. |
| `ayan_t0` | Only for `C.SE_SIDM_USER`: the ayanamsa on the reference date, in degrees. Otherwise pass `0`. |

Returns nothing.

**The 47 built-in modes** are listed with their numbers in [Constants](/api/constants#sidereal-modes). Common ones:

| Constant | Used by |
|---|---|
| `SE_SIDM_LAHIRI` (1) | The Indian government standard. Most Vedic software. |
| `SE_SIDM_KRISHNAMURTI` (5) | KP astrology |
| `SE_SIDM_RAMAN` (3) | B. V. Raman's system |
| `SE_SIDM_TRUE_CITRA` (27) | Spica (Citra) fixed at exactly 180° |
| `SE_SIDM_FAGAN_BRADLEY` (0) | Western sidereal astrology |

**Your own ayanamsa.** Pass `C.SE_SIDM_USER` (255), a reference date `t0` and the ayanamsa `ayan_t0` on that date. The library then moves it with precession for other dates. If your `t0` is in UT rather than TT, add `C.SE_SIDBIT_USER_UT`.

**Option bits** you can add to `sid_mode`:

| Bit | Effect |
|---|---|
| `SE_SIDBIT_USER_UT` (1024) | With `SE_SIDM_USER`: `t0` is UT, not TT. |
| `SE_SIDBIT_ECL_T0` (256) | Measure positions on the ecliptic of the reference date, not the ecliptic of date. Rarely needed. The J2000, J1900 and B1950 modes always do this. |
| `SE_SIDBIT_SSY_PLANE` (512) | Not supported yet. |
| `SE_SIDBIT_ECL_DATE` (2048), `SE_SIDBIT_NO_PREC_OFFSET` (4096) | Accepted. Treated like the default. They change results by under 0.2″. |

An unknown mode number does not throw. It silently falls back to Fagan/Bradley, as sweph does.

**Example**

<<< @/examples/api/set_sid_mode.mjs

Output:

<<< @/examples/output/api/set_sid_mode.txt{text}

**open-ephemeris difference:** `SE_SIDBIT_SSY_PLANE` is not supported. `SE_SIDBIT_ECL_DATE` and `SE_SIDBIT_NO_PREC_OFFSET` are treated like the default.

## get_ayanamsa_ex_ut

```ts
get_ayanamsa_ex_ut(tjd_ut: number, ephe_flag: number): { flag: number; error: string; data: number }
```

Returns the **true ayanamsa** for the mode set by `set_sid_mode`, at a UT moment. "True" means it includes **nutation**, a small wobble of the Earth's axis (under 0.005°). This is the value that `SEFLG_SIDEREAL` subtracts from tropical longitudes.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT. |
| `ephe_flag` | Usually `C.SEFLG_SWIEPH` or `0`. Add `C.SEFLG_NONUT` to get the mean value (no nutation). Other bits are ignored. |

| Field | Meaning |
|---|---|
| `flag` | The flags used. Below 0 on error. |
| `error` | Empty on success. |
| `data` | Ayanamsa in degrees. |

**Example** (shows all four `get_ayanamsa` functions)

<<< @/examples/api/get_ayanamsa.mjs

Output:

<<< @/examples/output/api/get_ayanamsa.txt{text}

## get_ayanamsa_ex

```ts
get_ayanamsa_ex(tjd_et: number, ephe_flag: number): { flag: number; error: string; data: number }
```

Same as `get_ayanamsa_ex_ut`, but the time is a **TT** Julian day. See the example above.

| Argument | Meaning |
|---|---|
| `tjd_et` | Julian day in TT. |
| `ephe_flag` | As for `get_ayanamsa_ex_ut`. |

## get_ayanamsa_ut

```ts
get_ayanamsa_ut(tjd_ut: number): number
```

Returns the **mean ayanamsa** in degrees, at a UT moment. Mean means without nutation. It differs from the true value by up to about 17 arcseconds.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT. |

Returns a number, not a result object.

Most apps want the true value from `get_ayanamsa_ex_ut`, because that is what `SEFLG_SIDEREAL` uses. Use the mean value only if your tradition asks for it.

## get_ayanamsa

```ts
get_ayanamsa(tjd_et: number): number
```

Same as `get_ayanamsa_ut`, but the time is a **TT** Julian day.

| Argument | Meaning |
|---|---|
| `tjd_et` | Julian day in TT. |

## get_ayanamsa_name

```ts
get_ayanamsa_name(aya: number): string
```

Returns the name of an ayanamsa mode, such as `"Lahiri"`.

| Argument | Meaning |
|---|---|
| `aya` | A mode number, 0 to 46. Option bits above 255 are ignored. |

Returns a string. It **throws** a `TypeError` (`Invalid ayanamsa`) for a number that is not a built-in mode, including `SE_SIDM_USER` (255).

**Example**

<<< @/examples/api/get_ayanamsa_name.mjs

Output:

<<< @/examples/output/api/get_ayanamsa_name.txt{text}
