# open-ephemeris for Python

Planet positions, houses, ayanamsas, eclipses and rise times. MIT licensed.

It is the same Rust core as the `open-ephemeris` npm package. The function
names and arguments follow the Swiss Ephemeris API.

```python
import open_ephemeris as eph

jd = eph.julday(2000, 1, 1, 12, eph.SE_GREG_CAL)
sun = eph.calc_ut(jd, eph.SE_SUN, eph.SEFLG_SPEED)
print(sun["data"][0])  # ecliptic longitude in degrees
```

Results are dicts with the same keys as the JavaScript API: `flag`, `error`, `data`.

Settings such as `set_sid_mode` and `set_topo` are kept per thread.
