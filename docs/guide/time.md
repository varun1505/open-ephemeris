# Time: Julian days, UT and TT

**Short version:** convert local time to UTC, call `utc_to_jd`, and pass `data[1]` to every function whose name ends in `_ut`.

The rest of this page explains why.

## Julian days

A **Julian day** (JD) counts days from noon on 1 January 4713 BC. The fraction is the time of day.

| Moment (UT) | Julian day |
|---|---|
| 1 Jan 2000, 12:00 | 2451545.0 |
| 2 Jan 2000, 00:00 | 2451545.5 |
| 2 Jan 2000, 06:00 | 2451545.75 |

- A Julian day **starts at noon**, not midnight. So midnight is always `.5`.
- One day is `1.0`. One hour is `1 / 24`. One minute is `1 / 1440`.
- To move forward 10 days, add 10. No calendar maths needed.

## Two clocks: UT and TT

Astronomy uses two time scales.

| Name | What it follows | Used for |
|---|---|---|
| **UT** (Universal Time) | The Earth's rotation. Civil time (UTC) stays within 0.9 s of it | Houses, rising and setting, anything tied to a place on Earth |
| **TT** (Terrestrial Time) | Atomic clocks. It ticks evenly | Planet motion |

The Earth's rotation is slightly irregular and slowly getting slower. So the two clocks drift apart.

**Delta T** is the gap: `ΔT = TT − UT`. It was about 64 seconds in 2000 and is about 69 seconds now. Long ago it was hours.

open-ephemeris knows Delta T for any date. **You do not need to apply it yourself.** Just pick the right function:

| Function name | Wants |
|---|---|
| Ends in `_ut` (`calc_ut`, `pheno_ut`, `fixstar2_ut`…) | UT. Use this one |
| No `_ut` (`calc`, `pheno`, `fixstar2`…) | TT. For people who already work in TT |
| `houses`, `rise_trans`, eclipse functions | UT, even without `_ut` in the name |

## Getting a Julian day

There are two functions. Use **`utc_to_jd`** for real dates.

| Function | Input | Output | Checks the date? |
|---|---|---|---|
| `utc_to_jd(y, m, d, h, min, s, cal)` | UTC date and time | `data[0]` TT, `data[1]` UT | Yes. Handles leap seconds |
| `julday(y, m, d, hour, cal)` | Date and decimal hour | One JD | No. 30 February rolls into March |

`cal` is `C.SE_GREG_CAL` for the Gregorian calendar (all modern dates). Use `C.SE_JUL_CAL` for Julian-calendar dates before 1582.

<<< @/examples/guide/time.mjs

Output:

<<< @/examples/output/guide/time.txt{text}

Notes on the output:

- `julday` gives exactly 2451545. `utc_to_jd` gives UT 0.36 s later. That gap is **UT1 − UTC**, the tiny difference between atomic civil time and the Earth's rotation. It is real, and it is always under 0.9 s.
- `jdut1_to_utc` shows `second: 0.015…` for the same reason. Round seconds for display.
- `julday` happily accepts 29 February 2023. `utc_to_jd` returns `flag: -1`.

## Time zones

**Every function takes UTC.** Convert local time first.

`utc_time_zone(y, m, d, h, min, s, offset)` does it. `offset` is the zone in hours **east** of Greenwich:

| Place | Offset to pass |
|---|---|
| India (IST) | `5.5` |
| Nepal | `5.75` |
| London in summer (BST) | `1` |
| New York in winter (EST) | `-5` |

```js
const u = eph.utc_time_zone(1990, 8, 15, 10, 0, 0, 5.5); // 10:00 IST
// { year: 1990, month: 8, day: 15, hour: 4, minute: 30, second: 0 }
```

To go from UTC back to local time, pass the offset with its **sign flipped** (`-5.5` for India).

open-ephemeris does not know about daylight saving rules or historical time zones. Use a time zone library (such as `Intl`, Luxon or date-fns-tz) to find the offset for a place and date. Then pass the number here.

See [Local time to UTC](/recipes/local-time) for a full example.

## Back to a date

| Function | Input | Gives |
|---|---|---|
| `revjul(jd, cal)` | Any JD | `{ year, month, day, hour }` with a decimal hour |
| `jdut1_to_utc(jd_ut, cal)` | UT JD | `{ year, month, day, hour, minute, second }` in UTC |
| `jdet_to_utc(jd_tt, cal)` | TT JD | Same, from TT |

## Sidereal time

**Sidereal time** is the Earth's rotation measured against the stars, not the Sun. It tells you which part of the zodiac is overhead. `sidtime(jd_ut)` gives it for Greenwich, in hours. Add your longitude ÷ 15 for local sidereal time.

House functions use it for you. You rarely need it directly. See [Houses](/guide/houses) and [`sidtime`](/api/time#sidtime).

## Full reference

All time functions are on the [Dates and time](/api/time) page.
