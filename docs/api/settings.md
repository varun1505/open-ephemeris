# Settings

These functions change **global settings** or report information about the library. Settings apply to every later call, in the whole process, until you change them.

| Function | What it does |
|---|---|
| [`set_sid_mode`](/api/ayanamsa#set_sid_mode) | Choose the ayanamsa (documented on the Ayanamsa page) |
| [`set_topo`](#set_topo) | Set the observer's place for `SEFLG_TOPOCTR` |
| [`set_ephe_path`](#set_ephe_path) | Folder of your own `sefstars.txt` |
| [`set_delta_t_userdef`](#set_delta_t_userdef) | Use a fixed Delta T |
| [`set_tid_acc`](#set_tid_acc) | Set the Moon's tidal acceleration |
| [`get_tid_acc`](#get_tid_acc) | Read the Moon's tidal acceleration |
| [`set_lapse_rate`](#set_lapse_rate) | Temperature lapse rate for refraction |
| [`set_interpolate_nut`](#set_interpolate_nut) | Accepted for compatibility, no effect |
| [`set_jpl_file`](#set_jpl_file) | Accepted for compatibility, no effect |
| [`close`](#close) | Clear the ephemeris path |
| [`version`](#version) | Version string |
| [`get_library_path`](#get_library_path) | Library name |
| [`get_current_file_data`](#get_current_file_data) | Name and date range of the engine |

Because settings are global, two parts of one program can affect each other. For example, if one request sets Lahiri and another sets Raman, set the mode right before each calculation.

## set_topo

```ts
set_topo(geolon: number, geolat: number, elevation: number): void
```

Sets the observer's place on Earth. It is used when you pass `SEFLG_TOPOCTR` to `calc_ut` and similar functions.

- **Geocentric** positions are seen from the centre of the Earth. This is the default.
- **Topocentric** positions are seen from a place on the surface. The difference matters mostly for the Moon, up to about 1°.

| Argument | Meaning |
|---|---|
| `geolon` | Longitude in degrees. East positive, west negative. |
| `geolat` | Latitude in degrees. North positive, south negative. |
| `elevation` | Height above sea level, in metres. |

Note the order: **longitude first**, then latitude.

**Example**

<<< @/examples/api/set_topo.mjs

Output:

<<< @/examples/output/api/set_topo.txt{text}

## set_ephe_path

```ts
set_ephe_path(path: string): void
```

Sets a folder to read data files from. open-ephemeris needs **no data files**, so most apps never call this.

It has one use: if you have your own `sefstars.txt` fixed star file, put it in a folder and pass that folder. The star functions then read it instead of the built-in catalogue. See [Fixed stars](/api/stars).

| Argument | Meaning |
|---|---|
| `path` | Folder path. |

**open-ephemeris difference:** `.se1` ephemeris files are not read. You can delete them. See [Coming from sweph](/migrating).

## set_delta_t_userdef

```ts
set_delta_t_userdef(t_acc: number): void
```

Makes every calculation use a **fixed Delta T** instead of the built-in model. Delta T is TT − UT (see [Time](/guide/time)). Use this only to match another program's output.

| Argument | Meaning |
|---|---|
| `t_acc` | Delta T **in days**. 69 seconds is `69 / 86400`. Pass `C.SE_DELTAT_AUTOMATIC` to go back to the built-in model. |

**Example**

<<< @/examples/api/set_delta_t_userdef.mjs

Output:

<<< @/examples/output/api/set_delta_t_userdef.txt{text}

## set_tid_acc

```ts
set_tid_acc(t_acc: number): void
```

Sets the **tidal acceleration** of the Moon, in arcseconds per century squared. Tides slowly push the Moon away from the Earth. Some Delta T models depend on this value. The default is `-25.8` (`C.SE_TIDAL_DEFAULT`).

| Argument | Meaning |
|---|---|
| `t_acc` | Tidal acceleration, such as `C.SE_TIDAL_DE431`. |

It changes Delta T for dates before 1955, as in sweph. `constants.SE_TIDAL_AUTOMATIC` restores the default.

## get_tid_acc

```ts
get_tid_acc(): number
```

Returns the value set by `set_tid_acc`, or `-25.936` by default (the value sweph reports with its data files).

## set_lapse_rate

```ts
set_lapse_rate(lapse_rate: number): void
```

Sets how fast air temperature falls with height, in kelvin per metre. The default is `0.0065`. It affects **refraction** (the bending of light by the air near the horizon) in [`azalt`](/api/horizon#azalt) and [`rise_trans`](/api/horizon#rise_trans) when the observer is above sea level.

| Argument | Meaning |
|---|---|
| `lapse_rate` | Kelvin per metre. |

## set_interpolate_nut

```ts
set_interpolate_nut(do_interpolate: boolean): void
```

In sweph, this speeds up nutation by interpolating it. open-ephemeris accepts the call so code keeps working.

**open-ephemeris difference:** it has no effect. Nutation is always computed in full.

## set_jpl_file

```ts
set_jpl_file(file: string): void
```

In sweph, this chooses a JPL ephemeris file. open-ephemeris accepts the call so code keeps working.

**open-ephemeris difference:** it has no effect. To use a more precise ephemeris, plug in your own engine. See [Swapping the engine](/guide/engine).

## close

```ts
close(): void
```

Resets the library, as sweph does. It clears the path set by `set_ephe_path`, the sidereal mode (back to Fagan/Bradley), the place set by `set_topo` and the tidal acceleration. A Delta T set with `set_delta_t_userdef` stays.

## version

```ts
version(): string
```

Returns the version string. It has the form `"2.10.03-open-ephemeris.<version>"`. The first part is the sweph API level this library matches.

## get_library_path

```ts
get_library_path(): string
```

In sweph, this returns the path of the native library. Here it always returns `"open-ephemeris"`.

## get_current_file_data

```ts
get_current_file_data(ifno: number): { path: string; start: number; end: number; denum: number }
```

In sweph, this describes the ephemeris file in use. open-ephemeris has no files, so it describes the **engine** instead.

| Argument | Meaning |
|---|---|
| `ifno` | File number in sweph. Ignored here. |

| Field | Meaning |
|---|---|
| `path` | The engine's name, such as `"astronomy-engine"`. |
| `start` | First valid date, TT Julian day. |
| `end` | Last valid date, TT Julian day. |
| `denum` | Always `0`. |

**Example** (shows `version`, `get_library_path`, `get_current_file_data` and `get_tid_acc`)

<<< @/examples/api/settings.mjs

Output:

<<< @/examples/output/api/settings.txt{text}

The default engine covers JD 1355795 to 3547295, that is about 1000 BC to AD 5000.
