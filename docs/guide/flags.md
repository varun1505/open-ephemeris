# Calculation flags

The third argument of `calc_ut` is a set of **flags**. Each flag is one bit. Combine them with `|`:

```js
const flags = C.SEFLG_SPEED | C.SEFLG_SIDEREAL;
eph.calc_ut(jd, C.SE_MOON, flags);
```

Pass `0` for the default: a **tropical, geocentric, apparent** position on the **ecliptic of date**, in degrees, without speeds.

## The flags you will use

| Flag | Value | What it changes |
|---|---|---|
| `SEFLG_SPEED` | 256 | Fills slots 3–5 with daily speeds. **Use it almost always.** It costs little |
| `SEFLG_SIDEREAL` | 65536 | Sidereal longitude instead of tropical. Call `set_sid_mode` first. See [Sidereal](/guide/sidereal) |
| `SEFLG_EQUATORIAL` | 2048 | Right ascension and declination instead of longitude and latitude. See [Coordinates](/guide/coordinates) |
| `SEFLG_TOPOCTR` | 32768 | Seen from a place on the Earth's surface, not its centre. Call `set_topo` first |
| `SEFLG_HELCTR` | 8 | Seen from the Sun's centre (heliocentric) |
| `SEFLG_J2000` | 32 | Coordinates fixed to the year 2000 equinox, not the equinox of the date |
| `SEFLG_NONUT` | 64 | Leaves out nutation: a mean position instead of a true one |
| `SEFLG_TRUEPOS` | 16 | Geometric position: where the body really is now, not where it appears |
| `SEFLG_XYZ` | 4096 | x, y, z in AU instead of angles |
| `SEFLG_RADIANS` | 8192 | Angles in radians instead of degrees |

## What each one does, in plain words

**`SEFLG_SPEED`.** Without it, slots 3, 4 and 5 are zero. With it, they hold the change per day. `data[3] < 0` means the body is **retrograde** (it appears to move backwards).

**`SEFLG_SIDEREAL`.** The tropical zodiac starts at the March equinox. The sidereal zodiac is tied to the stars. The gap between them is the **ayanamsa** (about 24° today). This flag subtracts it. It also turns on `SEFLG_NONUT`, as sweph does.

**`SEFLG_EQUATORIAL`.** Positions measured along the Earth's equator instead of the Sun's path. `data[0]` becomes **right ascension** (in degrees; divide by 15 for hours) and `data[1]` becomes **declination**.

**`SEFLG_TOPOCTR`.** Normal positions are seen from the Earth's centre. This flag moves the observer to the place you gave to `set_topo(lon, lat, altitude)`. Without `set_topo`, the call fails with "geographic position has not been set". It matters for the **Moon**: up to 1° of difference. For planets it is tiny.

**`SEFLG_HELCTR`.** Positions as seen from the Sun. Used for heliocentric astrology and for orbital work. Use `SE_EARTH` to get the Earth's position this way.

**`SEFLG_J2000`.** The equinox drifts about 50″ a year (this is **precession**). By default positions use the equinox of the date. With this flag they use the equinox of 1 January 2000. Star atlases often use J2000.

**`SEFLG_NONUT`.** **Nutation** is a small nod of the Earth's axis, under 20″. The default "true" position includes it. This flag leaves it out.

**`SEFLG_TRUEPOS`.** Light takes time to reach us: about 8 minutes from the Sun, hours from Neptune. By default you get the **apparent** position: where the body was when the light left it, shifted by the Earth's motion (**aberration**) and bent by the Sun's gravity (**deflection**). This flag gives the **geometric** position instead.

**`SEFLG_XYZ`.** Cartesian coordinates in AU. Slots 3–5 become x, y, z speeds.

**`SEFLG_RADIANS`.** Angles in radians. Distances stay in AU.

## Side by side

The same moment, with different flags:

<<< @/examples/guide/flags.mjs

Output:

<<< @/examples/output/guide/flags.txt{text}

What to notice:

- **`SPEED`** fills the last three columns. Mars is retrograde (-0.33°/day).
- **`EQUATORIAL`** changes every angle. The distance stays the same.
- **`J2000`** moves the longitude by about 0.35°: 25 years of precession.
- **`NONUT`** moves it by a few arcseconds only.
- **`HELCTR`** gives a completely different view: Mars is 1.6 AU from the Sun and moving forward.
- **`SIDEREAL`** subtracts the Lahiri ayanamsa (about 24.2°).
- **`TOPOCTR`** moves the Moon by about 0.8°. That is the Moon's **parallax**: its shift when seen from a different place.

## Less common flags

| Flag | Value | What it does |
|---|---|---|
| `SEFLG_NOABERR` | 1024 | Leave out aberration only |
| `SEFLG_NOGDEFL` | 512 | Leave out light deflection only |
| `SEFLG_ASTROMETRIC` | 1536 | Both of the above |
| `SEFLG_BARYCTR` | 16384 | Seen from the centre of mass of the solar system |
| `SEFLG_ICRS` | 131072 | The ICRS frame (the modern star-based reference frame) |
| `SEFLG_SPEED3` | 128 | Treated as `SEFLG_SPEED` |

## Ephemeris flags

`SEFLG_SWIEPH` (2), `SEFLG_JPLEPH` (1) and `SEFLG_MOSEPH` (4) pick a data source in sweph. open-ephemeris has **one engine** and accepts all three. It does not change the result. The returned `flag` includes `SEFLG_SWIEPH` when you pass none of them, as sweph does. That is why `calc_ut(jd, C.SE_MARS, C.SEFLG_SPEED).flag` is 258, not 256.

Some functions (eclipses, `rise_trans`, ayanamsa) take only an ephemeris flag. Pass `C.SEFLG_SWIEPH` there.

## Flags the library adds for you

The returned `flag` can contain more bits than you passed. These follow sweph:

| You pass | Also set in the result |
|---|---|
| `SEFLG_SIDEREAL` or `SEFLG_J2000` | `SEFLG_NONUT` |
| `SEFLG_HELCTR`, `SEFLG_BARYCTR` or `SEFLG_TRUEPOS` | `SEFLG_NOABERR` and `SEFLG_NOGDEFL` |
| `SEFLG_SPEED3` | Replaced by `SEFLG_SPEED` |

See also the full [constants list](/api/constants).
