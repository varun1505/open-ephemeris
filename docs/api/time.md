# Dates and time

These functions turn calendar dates into **Julian days** and back, convert between time scales, and give sidereal time and the equation of time.

A **Julian day** (JD) is a count of days since noon on 1 January 4713 BC. Every date becomes one number, which makes date arithmetic easy. A whole number is noon. A number ending in `.5` is midnight. See [Time](/guide/time) for the background.

| Function | What it does |
|---|---|
| [`julday`](#julday) | Calendar date to Julian day |
| [`revjul`](#revjul) | Julian day to calendar date |
| [`date_conversion`](#date_conversion) | Calendar date to Julian day, with a validity check |
| [`day_of_week`](#day_of_week) | Day of the week of a Julian day |
| [`utc_to_jd`](#utc_to_jd) | UTC date and time to Julian days in TT and UT |
| [`jdut1_to_utc`](#jdut1_to_utc) | UT Julian day to UTC date and time |
| [`jdet_to_utc`](#jdet_to_utc) | TT Julian day to UTC date and time |
| [`utc_time_zone`](#utc_time_zone) | Shift a date and time by a time zone offset |
| [`deltat`](#deltat) | Delta T (TT − UT) for a date |
| [`deltat_ex`](#deltat_ex) | Same, in a result object |
| [`sidtime`](#sidtime) | Greenwich sidereal time |
| [`sidtime0`](#sidtime0) | Greenwich sidereal time with your own obliquity and nutation |
| [`time_equ`](#time_equ) | Equation of time |
| [`lmt_to_lat`](#lmt_to_lat) | Local mean time to local apparent time |
| [`lat_to_lmt`](#lat_to_lmt) | Local apparent time to local mean time |

**Which one should I use?** For a birth time or event time, use [`utc_to_jd`](#utc_to_jd). It checks the date and handles leap seconds. Use `julday` for quick date arithmetic.

## julday

```ts
julday(year: number, month: number, day: number, hour: number, gregflag: number): number
```

Converts a calendar date to a Julian day. It does no checking: an invalid date such as 30 February rolls over into March.

| Argument | Meaning |
|---|---|
| `year` | Year. Astronomical numbering: 1 BC is `0`, 2 BC is `-1`. |
| `month` | Month, 1 to 12. |
| `day` | Day of the month. |
| `hour` | Hour as a decimal. 13:45 is `13.75`. |
| `gregflag` | `C.SE_GREG_CAL` (Gregorian calendar) or `C.SE_JUL_CAL` (Julian calendar). |

Returns the Julian day as a number. The time scale is whatever you passed in. If `hour` is UT, the result is a UT Julian day.

**Example**

<<< @/examples/api/julday.mjs

Output:

<<< @/examples/output/api/julday.txt{text}

## revjul

```ts
revjul(tjd: number, gregflag: number): { year: number; month: number; day: number; hour: number }
```

Converts a Julian day back to a calendar date. It is the reverse of `julday`.

| Argument | Meaning |
|---|---|
| `tjd` | Julian day. |
| `gregflag` | `C.SE_GREG_CAL` or `C.SE_JUL_CAL`. |

Returns an object. `hour` is a decimal hour, not split into minutes and seconds. Use [`jdut1_to_utc`](#jdut1_to_utc) if you want minutes and seconds.

**Example**

<<< @/examples/api/revjul.mjs

Output:

<<< @/examples/output/api/revjul.txt{text}

## date_conversion

```ts
date_conversion(year: number, month: number, day: number, hour: number, calendar: string): { flag: number; data: number }
```

Like `julday`, but also tells you if the date exists.

| Argument | Meaning |
|---|---|
| `year`, `month`, `day` | The date. |
| `hour` | Decimal hour. |
| `calendar` | `'g'` for Gregorian, `'j'` for Julian. A **string**, not a number. |

| Field | Meaning |
|---|---|
| `flag` | `0` if the date is valid. `-1` if not. |
| `data` | The Julian day. It is filled in even when the date is invalid. |

**Example**

<<< @/examples/api/date_conversion.mjs

Output:

<<< @/examples/output/api/date_conversion.txt{text}

## day_of_week

```ts
day_of_week(jd: number): number
```

Returns the day of the week for a Julian day. **Monday is 0** and Sunday is 6. This is not the same as JavaScript's `Date.getDay()`, where Sunday is 0.

| Argument | Meaning |
|---|---|
| `jd` | Julian day. |

**Example**

<<< @/examples/api/day_of_week.mjs

Output:

<<< @/examples/output/api/day_of_week.txt{text}

## utc_to_jd

```ts
utc_to_jd(
  iyear: number, imonth: number, iday: number,
  ihour: number, imin: number, dsec: number, gregflag: number,
): { flag: number; error: string; data: [tt: number, ut: number] }
```

Converts a UTC date and time into two Julian days: one in **TT** and one in **UT**. It checks the date and time, and it knows the leap seconds.

| Argument | Meaning |
|---|---|
| `iyear`, `imonth`, `iday` | The date. |
| `ihour`, `imin` | Hour (0–23) and minute (0–59). Whole numbers. |
| `dsec` | Seconds, may have a fraction. `60` is allowed only during a real leap second. |
| `gregflag` | `C.SE_GREG_CAL` or `C.SE_JUL_CAL`. |

| Field | Meaning |
|---|---|
| `flag` | `0` on success, `-1` for an invalid date or time. |
| `error` | Why it failed. |
| `data[0]` | Julian day in **TT**. Pass this to functions without `_ut`, such as `calc`. |
| `data[1]` | Julian day in **UT**. Pass this to functions ending in `_ut`, such as `calc_ut` and `houses`. |

**Give it UTC, not local time.** Convert local time first with [`utc_time_zone`](#utc_time_zone).

**Example**

<<< @/examples/api/utc_to_jd.mjs

Output:

<<< @/examples/output/api/utc_to_jd.txt{text}

## jdut1_to_utc

```ts
jdut1_to_utc(tjd_ut: number, gregflag: number): { year; month; day; hour; minute; second }
```

Converts a **UT** Julian day to a UTC date and time. Use it to show the result of a search, such as a sunrise time from [`rise_trans`](/api/horizon#rise_trans).

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT. |
| `gregflag` | `C.SE_GREG_CAL` or `C.SE_JUL_CAL`. |

Returns an object with `year`, `month`, `day`, `hour`, `minute` (whole numbers) and `second` (with a fraction). The seconds often carry floating-point noise, such as `59.99998`. Round them before you display them.

**Example** (also shows `jdet_to_utc`)

<<< @/examples/api/jdut1_to_utc.mjs

Output:

<<< @/examples/output/api/jdut1_to_utc.txt{text}

## jdet_to_utc

```ts
jdet_to_utc(tjd_et: number, gregflag: number): { year; month; day; hour; minute; second }
```

Same as `jdut1_to_utc`, but takes a **TT** Julian day. Use it for results of functions that work in TT, such as [`solcross`](/api/phenomena#solcross_ut). See the example above.

| Argument | Meaning |
|---|---|
| `tjd_et` | Julian day in TT. |
| `gregflag` | `C.SE_GREG_CAL` or `C.SE_JUL_CAL`. |

## utc_time_zone

```ts
utc_time_zone(
  iyear: number, imonth: number, iday: number,
  ihour: number, imin: number, dsec: number, d_timezone: number,
): { year; month; day; hour; minute; second }
```

Shifts a date and time by a time zone offset. It **subtracts** the offset. So:

- **Local to UTC:** pass the zone's offset as is. India is `5.5`. New York in winter is `-5`.
- **UTC to local:** pass the offset with the sign flipped.

| Argument | Meaning |
|---|---|
| `iyear` … `dsec` | The date and time to shift. |
| `d_timezone` | Offset in hours. East of Greenwich is positive. |

Returns the shifted date and time. Day, month and year roll over when needed.

It does not know about daylight saving time. You must pass the offset that was in force on that date.

**Example**

<<< @/examples/api/utc_time_zone.mjs

Output:

<<< @/examples/output/api/utc_time_zone.txt{text}

## deltat

```ts
deltat(tjd: number): number
```

Returns **Delta T** for a date, **in days**. Delta T is the difference TT − UT. It exists because the Earth's rotation is slightly irregular. It was about 64 seconds in 2000 and about 69 seconds in 2025. For ancient dates it is hours.

| Argument | Meaning |
|---|---|
| `tjd` | Julian day in UT. |

Multiply by 86400 to get seconds. If you set a fixed value with [`set_delta_t_userdef`](/api/settings#set_delta_t_userdef), that value is returned instead.

**Example** (also shows `deltat_ex`)

<<< @/examples/api/deltat.mjs

Output:

<<< @/examples/output/api/deltat.txt{text}

## deltat_ex

```ts
deltat_ex(tjd: number, ephe: number): { error: string; data: number }
```

Same as `deltat`, wrapped in a result object. `data` is Delta T in days.

| Argument | Meaning |
|---|---|
| `tjd` | Julian day in UT. |
| `ephe` | Ephemeris flag, such as `C.SEFLG_SWIEPH`. |

**open-ephemeris difference:** `ephe` is ignored. There is one Delta T model for all ephemeris flags, so `error` is always empty.

## sidtime

```ts
sidtime(tjd_ut: number): number
```

Returns **Greenwich apparent sidereal time**, in hours (0 to 24). Sidereal time measures the Earth's rotation against the stars rather than the Sun. It tells you which part of the sky is on the meridian (the north–south line overhead).

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT. |

For **local sidereal time**, add your east longitude divided by 15, then wrap to 0–24. ARMC, used in house calculations, is local sidereal time × 15, in degrees. See [Houses](/guide/houses).

**Example** (also shows `sidtime0`)

<<< @/examples/api/sidtime.mjs

Output:

<<< @/examples/output/api/sidtime.txt{text}

**open-ephemeris difference:** the IAU 2006 model is used at all dates. Outside 1850–2050 sweph switches to its own long-term model. They differ by 0.13 s in 2050–2100 and by more in antiquity.

## sidtime0

```ts
sidtime0(tjd_ut: number, eps: number, nut: number): number
```

Like `sidtime`, but you supply the obliquity and the nutation in longitude. Use it only when you already have those values and want to skip computing them.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT. |
| `eps` | True obliquity of the ecliptic, degrees. `calc_ut(jd, C.SE_ECL_NUT, 0).data[0]`. |
| `nut` | Nutation in longitude, degrees. `calc_ut(jd, C.SE_ECL_NUT, 0).data[2]`. |

Returns sidereal time in hours.

## time_equ

```ts
time_equ(tjd_ut: number): { flag: number; error: string; data: number }
```

Returns the **equation of time**, in days. It is the difference between sundial time and clock time: local apparent time minus local mean time. It swings between about −14 and +16 minutes over the year.

| Argument | Meaning |
|---|---|
| `tjd_ut` | Julian day in UT. |

| Field | Meaning |
|---|---|
| `flag` | `0`. |
| `data` | Equation of time in days. Multiply by 1440 for minutes. Positive means the sundial is ahead of the clock. |

**Example** (also shows `lmt_to_lat` and `lat_to_lmt`)

<<< @/examples/api/time_equ.mjs

Output:

<<< @/examples/output/api/time_equ.txt{text}

## lmt_to_lat

```ts
lmt_to_lat(tjd_lmt: number, geolon: number): { flag: number; error: string; data: number }
```

Converts **local mean time** to **local apparent time**.

- **Local mean time** (LMT) is clock time based on your longitude: UT + longitude / 15 hours.
- **Local apparent time** (LAT) is sundial time. The Sun crosses the meridian at exactly 12:00 LAT.

| Argument | Meaning |
|---|---|
| `tjd_lmt` | Local mean time, as a Julian day. |
| `geolon` | Longitude in degrees, east positive. |

`data` is the local apparent time, as a Julian day.

## lat_to_lmt

```ts
lat_to_lmt(tjd_lat: number, geolon: number): { flag: number; error: string; data: number }
```

The reverse of `lmt_to_lat`: local apparent time to local mean time.

| Argument | Meaning |
|---|---|
| `tjd_lat` | Local apparent time, as a Julian day. |
| `geolon` | Longitude in degrees, east positive. |

`data` is the local mean time, as a Julian day.
