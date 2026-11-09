# Western natal chart

Tropical positions of the planets, the nodes and Lilith, with their signs, Placidus houses and retrograde markers.

## The script

<<< @/examples/recipes/western-chart.mjs

Output:

<<< @/examples/output/recipes/western-chart.txt{text}

## How it works

**1. Time.** The local birth time goes to UTC with `utc_time_zone`, then to a Julian day with `utc_to_jd`. See [Local time to UTC](/recipes/local-time).

**2. Houses.** `houses_ex2(jd, 0, lat, lon, 'P')` returns 12 cusps and the angles. `points[0]` is the ascendant and `points[1]` is the MC. `points[2]` is the ARMC, needed in step 4. Change `'P'` to another letter for another system. See [Houses](/guide/houses).

**3. Planets.** `calc_ut(jd, body, C.SEFLG_SPEED)` gives the longitude in `data[0]` and the daily speed in `data[3]`. A negative speed means **retrograde**.

**4. House of each planet.** `house_pos(armc, lat, eps, 'P', [lon, lat])` returns a number from 1.0 to 12.999. The whole part is the house. It accounts for the planet's latitude. `eps` is the obliquity of the ecliptic, from `calc_ut(jd, C.SE_ECL_NUT, 0).data[0]`.

**5. Formatting.** `split_deg` with `SE_SPLIT_DEG_ZODIACAL` splits a longitude into sign, degree, minute and second. `SE_SPLIT_DEG_ROUND_SEC` rounds to the nearest second. See [`split_deg`](/api/utilities#split_deg).

## Changes you may want

| Want | Change |
|---|---|
| Mean node instead of true node | `C.SE_MEAN_NODE` |
| "True" Lilith | `C.SE_OSCU_APOG` |
| South node | `(northNode + 180) % 360` |
| Whole-sign or equal houses | `'W'` or `'E'` |
| Chiron | Not available with the default engine. See [Bodies](/guide/bodies#what-is-not-supported) |
| Aspects | Compare longitudes with `eph.difdeg2n(a, b)`, which gives the signed shortest distance (−180 to 180) |
