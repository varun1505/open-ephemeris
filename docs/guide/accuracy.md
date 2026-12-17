# Accuracy and differences

**Short version:** planets agree with sweph to about **20 arcseconds**, the Sun and Moon to a few. For astrology that is far below anything a chart shows. Asteroids are not supported.

An **arcsecond** (″) is 1/3600 of a degree. 20″ of zodiac longitude is a few seconds of time at the ascendant.

## How it was measured

Every function is tested against the real `sweph`, running with its full `.se1` data files. The numbers below are the **worst case** found, for 1900–2100 unless stated.

## Positions

| What | Worst difference from sweph |
|---|---|
| Sun | under 3″ |
| Moon | under 5″ |
| Mercury to Pluto | 10–22″ |
| Mean node, mean apogee | under 1″ |
| True node | under 25″ |
| Osculating apogee | under 800″ (it is very sensitive to the Moon model) |
| Interpolated apogee / perigee, 1800–2150 | 80″ / 400″ |
| Uranian planets (40–47), 1800–2200 | 10–60″ |
| Other hypothetical bodies (48–54), 1800–2200 | from exact (Harrington) to 30′ (Lowell). See [Bodies](/guide/bodies) |
| All 47 ayanamsas | under 0.01″ (precession-based); under 0.1″ (star-based, AD 1000–3000) |
| Fixed stars | 0.003″ with your own `sefstars.txt`; 0.07″ with the built-in catalogue |

## With a JPL file

With a NASA JPL file loaded ([Use a JPL file](/guide/engine#use-a-jpl-file)), positions match sweph much more closely. Measured with DE440s:

| What | Worst difference from sweph, 1900–2100 |
|---|---|
| Geometric positions, Sun to Pluto | under 0.01″ (sweph's files come from DE431) |
| Apparent positions, from a TT date | under 0.05″. Up to 0.7″ for a planet right behind the Sun, where light bending is computed differently |
| Apparent positions, from a UT date | add the Delta T difference: up to 0.9″ for the Moon |

## Time

| What | Worst difference |
|---|---|
| Delta T | 0.1 s, 5000 BC to AD 2024 |
| Sidereal time | 0.01 s, 1850–2049 |
| Calendar, dates, UTC, leap seconds | exact |

## Other modules

| Module | Worst difference |
|---|---|
| Houses from ARMC | 1e-10° (closed-form systems), 1e-7° (Placidus, Gauquelin) |
| Houses from a date | 0.006″ (1900–2030) |
| `rise_trans` | Sun, Moon, stars under 1 s; planets 5 s |
| `azalt`, refraction | under 0.02″ |
| Solar and lunar eclipses | contact times within 10 s, magnitudes within 0.002 |
| Occultations | within 20 s (grazing events up to 77 s) |
| `pheno` | magnitude within 0.002, phase angle within 0.015° |
| `solcross` / `mooncross` | 43 s / 6 s |
| Heliacal events | 23 of 30 tested events within 1 day, all within 7 days |
| `vis_limit_mag` | median 0.27 magnitudes (it uses Schaefer's published model, not sweph's variant) |

## Date range

The default engine covers **1001 BC to AD 5000**. That is the range `getEngine().range` reports, as TT Julian days.

## Known differences

These are the places where open-ephemeris does not behave like sweph.

**Not supported**

- **Asteroids**: Chiron, Pholus, Ceres, Pallas, Juno, Vesta (15–20), and numbered asteroids (10000+). They return `flag: -1` with an error, as sweph does when its asteroid file is missing.
- **Planetary moons** (9000+). They return `flag: -1`.
- **House system `'J'`** (Savard-A). It returns `flag: -1` and Porphyry cusps.
- **`SE_SIDBIT_SSY_PLANE`** in `set_sid_mode`.

**Different, but close**

- **Interpolated apogee and perigee (21, 22)** use fitted series. They get worse outside 1800–2400.
- **Sidereal time outside 1850–2050.** sweph switches to its own long-term model. open-ephemeris uses the IAU 2006 model at all dates. They differ by 0.13 s in 2050–2100, and by more in antiquity. That moves house cusps for ancient charts.
- **`SE_SIDBIT_ECL_DATE` and `SE_SIDBIT_NO_PREC_OFFSET`** are treated like the default. They change results by under 0.2″.
- **`nod_aps` with `SEFLG_J2000`**: latitudes differ by up to about 100″.
- **Osculating elements and `helio_cross`** inherit the engine's velocity error. For example, `helio_cross` for Neptune can be off by up to 17 hours.
- **`heliacal_pheno_ut`** does not fill the Yallop crescent slots or `minTAV`. `SE_HELFLAG_AV` falls back to the default method.

**Settings that are accepted but change nothing**

- `set_ephe_path` matters only for your own `sefstars.txt`. There are no `.se1` files to find.
- `set_jpl_file` and `set_interpolate_nut` are stored but have no effect on results. See [Settings](/api/settings).
- `SEFLG_JPLEPH`, `SEFLG_SWIEPH` and `SEFLG_MOSEPH` are accepted. There is one engine, so the result is the same.

**Version string**

- `version()` returns `"2.10.03-open-ephemeris.<version>"`.

## Need more precision?

Plug in a more precise engine, for example one built on a JPL ephemeris. The engine only supplies geometric positions. Everything else stays the same. See [Swapping the engine](/guide/engine).

It is not meant for work that needs sub-arcsecond positions, such as spacecraft navigation or research-grade occultation timing. Use a JPL ephemeris directly for that.
