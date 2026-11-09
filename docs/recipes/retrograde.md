# Retrograde stations

A planet is **retrograde** when it seems to move backwards through the zodiac, as seen from the Earth. The moment it stops and turns is a **station**. This recipe finds every station in a year.

## The script

<<< @/examples/recipes/retrograde.mjs

Output:

<<< @/examples/output/recipes/retrograde.txt{text}

## How it works

**1. Speed.** `calc_ut(jd, body, C.SEFLG_SPEED)` puts the daily speed in longitude in `data[3]`. Below 0 means retrograde.

**2. Daily scan.** The script checks the speed once a day. When its sign changes, there was a station during that day.

**3. Refine.** Bisection narrows each station down to about one minute.

## Is a planet retrograde right now?

You only need one call:

```js
const retro = eph.calc_ut(jd, C.SE_MERCURY, C.SEFLG_SPEED).data[3] < 0;
```

Do not forget `SEFLG_SPEED`. Without it, `data[3]` is always 0.

## Notes

- **The Sun and Moon** are never retrograde.
- **The mean node** always moves backwards. **The true node** mostly moves backwards, with short forward spells.
- **Venus** stations about every 19 months. Some years, like 2027, have none.
- **A daily step is safe** for planets. Mercury's retrograde lasts about three weeks, so the scan cannot miss one.
- **Shadow periods.** The degree where a planet stations retrograde marks the end of its post-retrograde shadow. The degree where it stations direct marks the start of its pre-retrograde shadow. Find when the planet crosses those degrees with the search in [Transits and ingresses](/recipes/transits).
