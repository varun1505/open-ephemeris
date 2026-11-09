# Recipes

Each recipe is a **complete script you can run**. Copy it, change the date and place, and run it with Node.

| Recipe | What you get | Main functions |
|---|---|---|
| [Local time to UTC](/recipes/local-time) | Turn a local birth time into a Julian day | `utc_time_zone`, `utc_to_jd` |
| [Western natal chart](/recipes/western-chart) | Planets in signs and houses, ascendant, MC, retrogrades | `calc_ut`, `houses_ex2`, `house_pos` |
| [Vedic chart](/recipes/vedic-chart) | Lahiri positions, whole-sign houses, nakshatra and pada, Rahu and Ketu | `set_sid_mode`, `calc_ut`, `houses_ex2` |
| [Vimshottari dasha](/recipes/vimshottari) | Mahadasha periods from the Moon's nakshatra | `calc_ut` |
| [Panchang basics](/recipes/panchang) | Tithi, nakshatra, yoga, karana and vara at sunrise | `rise_trans`, `calc_ut` |
| [Sunrise, sunset, moonrise](/recipes/rise-set) | Rise, set, noon and twilight times for a place | `rise_trans` |
| [Next eclipse from a place](/recipes/eclipses) | Next solar and lunar eclipse you can see, with local times | `sol_eclipse_when_loc`, `lun_eclipse_when_loc` |
| [Transits and ingresses](/recipes/transits) | When the Sun, Moon or a planet enters a sign | `solcross_ut`, `mooncross_ut`, `helio_cross_ut` |
| [Retrograde stations](/recipes/retrograde) | When a planet turns retrograde or direct | `calc_ut` with `SEFLG_SPEED` |

## Running them

The scripts live in [`docs/examples/recipes/`](https://github.com/varun1505/open-ephemeris/tree/main/docs/examples/recipes) in the repository. In your own project:

```bash
npm install open-ephemeris
node western-chart.mjs
```

The output shown on each page is the real output of the script. It is regenerated every time the docs examples run.

Most recipes use the same sample birth: **15 August 1990, 10:00 IST, Bangalore** (12.97° N, 77.59° E).
