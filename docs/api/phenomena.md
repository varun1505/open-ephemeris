# Phenomena, nodes, crossings, heliacal

This page covers what a planet looks like (phase, brightness), its orbit (nodes, apsides, orbital elements), when a body reaches a given longitude, and when a star or planet first becomes visible at dawn or dusk.

Functions without `_ut` take **TT** (Terrestrial Time). Functions with `_ut` take **UT**. See [Time](/guide/time).

| Function | What it does |
|---|---|
| [`pheno`, `pheno_ut`](#pheno_ut) | Phase, elongation, apparent size and magnitude |
| [`nod_aps`, `nod_aps_ut`](#nod_aps_ut) | Positions of a body's orbital nodes and apsides |
| [`get_orbital_elements`](#get_orbital_elements) | The 17 orbital elements of a body |
| [`orbit_max_min_true_distance`](#orbit_max_min_true_distance) | Largest, smallest and current distance |
| [`solcross`, `solcross_ut`](#solcross_ut) | When the Sun reaches a longitude |
| [`mooncross`, `mooncross_ut`](#mooncross_ut) | When the Moon reaches a longitude |
| [`mooncross_node`, `mooncross_node_ut`](#mooncross_node_ut) | When the Moon next crosses the ecliptic |
| [`helio_cross`, `helio_cross_ut`](#helio_cross_ut) | When a planet reaches a heliocentric longitude |
| [`heliacal_ut`](#heliacal_ut) | First or last visibility of a star or planet at dawn or dusk |
| [`heliacal_pheno_ut`](#heliacal_pheno_ut) | Details of a body's visibility at one moment |
| [`vis_limit_mag`](#vis_limit_mag) | The faintest magnitude the eye can see at a place and time |

## Words used on this page

| Word | Meaning |
|---|---|
| **Elongation** | The angle between a body and the Sun, as seen from the Earth. |
| **Phase angle** | The angle Sun–body–Earth, measured at the body. 0° means fully lit, 180° means dark. |
| **Magnitude** | Brightness on the astronomers' scale. Smaller is brighter. Venus is about −4, the faintest naked-eye stars about +6. |
| **Nodes** | The two points where an orbit crosses the ecliptic (the plane of the Earth's orbit). The **ascending** node is where the body moves north. |
| **Apsides** | The nearest and farthest points of an orbit. Around the Sun: **perihelion** and **aphelion**. Around the Earth: **perigee** and **apogee**. |
| **Osculating orbit** | The ellipse a body would follow if every other pull stopped at this moment. It changes slowly over time. |
| **Heliacal rising** | The first morning a star or planet can be seen again in the dawn sky, after being hidden by the Sun's glare. |

---

## pheno_ut

```ts
pheno(tjd_et: number, ipl: number, iflag: number): { flag: number; error: string; data: [number, number, number, number, number, number] }
pheno_ut(tjd_ut: number, ipl: number, iflag: number): { flag: number; error: string; data: [number, number, number, number, number, number] }
```

Tells you how a body looks from the Earth: how much of it is lit, how far it is from the Sun, its apparent size and its brightness.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_et` / `tjd_ut` | Julian day in TT (`pheno`) or UT (`pheno_ut`) |
| `ipl` | Body number, for example `C.SE_VENUS` |
| `iflag` | Calculation flags. `C.SEFLG_SWIEPH` is enough. Add `C.SEFLG_TOPOCTR` (after [`set_topo`](/api/settings#set_topo)) to see it from a place on Earth. See [Flags](/guide/flags) |

**Returns** `data`: 6 numbers.

| Slot | Meaning |
|---|---|
| 0 | Phase angle, degrees |
| 1 | Phase: the lit fraction of the disc, 0 to 1 |
| 2 | Elongation from the Sun, degrees |
| 3 | Apparent diameter of the disc, degrees |
| 4 | Apparent magnitude |
| 5 | Horizontal parallax, degrees. Only meaningful for the Moon |

For the Sun, only the diameter and magnitude are meaningful.

**Example**

<<< @/examples/api/pheno_ut.mjs

Output:

<<< @/examples/output/api/pheno_ut.txt{text}

Magnitudes are within 0.002 of sweph. Phase angles are within 0.015°.

## nod_aps_ut

```ts
nod_aps(tjd_et: number, ipl: number, iflag: number, method: number): NodAps
nod_aps_ut(tjd_ut: number, ipl: number, iflag: number, method: number): NodAps

interface NodAps {
  flag: number; error: string;
  data: { ascending: number[6]; descending: number[6]; perihelion: number[6]; aphelion: number[6] };
}
```

Gives the positions of a body's two nodes and two apsides. By default you get them as seen from the Earth, like any other body. Astrologers use these as "planetary nodes".

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_et` / `tjd_ut` | Julian day in TT (`nod_aps`) or UT (`nod_aps_ut`) |
| `ipl` | Body number: the Sun, the Moon, Mercury to Pluto, or the Earth |
| `iflag` | Calculation flags. Add `C.SEFLG_HELCTR` to see the points from the Sun, `C.SEFLG_SPEED` for speeds, `C.SEFLG_SIDEREAL` for sidereal longitudes |
| `method` | Which orbit to use. See below |

**Method bits**

| Constant | Value | Meaning |
|---|---|---|
| `SE_NODBIT_MEAN` | 1 | Mean orbit: smooth, averaged elements. Available for Mercury to Neptune, the Earth and the Moon. Pluto falls back to the osculating orbit |
| `SE_NODBIT_OSCU` | 2 | Osculating orbit of the moment, around the Sun |
| `SE_NODBIT_OSCU_BAR` | 4 | Osculating orbit around the solar system's centre of mass (the barycentre). Used for Jupiter to Pluto. Inner planets stay heliocentric |
| `SE_NODBIT_FOPOINT` | 256 | Add to the above: return the empty focus of the ellipse in place of the aphelion |

**Returns** `data` has four arrays of 6 numbers, one per point. Each is laid out like [`calc`](/api/calc#calc): longitude, latitude, distance, then their daily speeds (0 unless you pass `SEFLG_SPEED`).

| Key | Meaning |
|---|---|
| `ascending` | Ascending node |
| `descending` | Descending node |
| `perihelion` | Perihelion (perigee for the Moon) |
| `aphelion` | Aphelion (apogee for the Moon), or the empty focus with `SE_NODBIT_FOPOINT` |

The Earth's orbit (and the Sun's, seen from the Earth) has no nodes on the ecliptic. Those two arrays are zero.

**Example**

<<< @/examples/api/nod_aps_ut.mjs

Output:

<<< @/examples/output/api/nod_aps_ut.txt{text}

**open-ephemeris difference:** with `SEFLG_J2000`, latitudes can differ from sweph by up to about 100″. Asteroids and fictitious bodies return `flag: -1`.

## get_orbital_elements

```ts
get_orbital_elements(tjd_et: number, ipl: number, iflag: number): { flag: number; error: string; data: number[17] }
```

Gives the osculating orbital elements of a body at a moment. The elements are heliocentric (geocentric for the Moon), on the ecliptic and equinox of J2000.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_et` | Julian day in **TT** |
| `ipl` | Body number: Mercury to Pluto, the Earth, or the Moon |
| `iflag` | Calculation flags. open-ephemeris ignores them, as sweph does |

**Returns** `data`: 17 numbers. Angles in degrees.

| Slot | Meaning |
|---|---|
| 0 | Semi-major axis (half the long axis of the ellipse), AU |
| 1 | Eccentricity: 0 is a circle, near 1 a long thin ellipse |
| 2 | Inclination to the ecliptic |
| 3 | Longitude of the ascending node |
| 4 | Argument of perihelion: angle from the node to the perihelion |
| 5 | Longitude of perihelion (slot 3 + slot 4) |
| 6 | Mean anomaly: where the body would be on a circular orbit |
| 7 | True anomaly: angle from the perihelion to the body |
| 8 | Eccentric anomaly |
| 9 | Mean longitude |
| 10 | Sidereal orbital period, tropical years |
| 11 | Mean daily motion, degrees per day |
| 12 | Tropical period, years |
| 13 | Synodic period (time between two conjunctions with the Sun), days |
| 14 | Time of perihelion passage, Julian day (TT) |
| 15 | Perihelion distance, AU |
| 16 | Aphelion distance, AU |

**Example**

<<< @/examples/api/get_orbital_elements.mjs

Output:

<<< @/examples/output/api/get_orbital_elements.txt{text}

**open-ephemeris difference:** asteroids (15–20, 10000+) need asteroid data. With the default engine they return `flag: -1`. The elements inherit the engine's velocity error, so small differences from sweph are normal.

## orbit_max_min_true_distance

```ts
orbit_max_min_true_distance(tjd_et: number, ipl: number, iflag: number):
  { flag: number; error: string; data: { max: number; min: number; true: number } }
```

Gives the largest and smallest possible distance of a body, from its current orbit, and its distance now. All in AU.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_et` | Julian day in **TT** |
| `ipl` | Body number. The Sun is allowed: it uses the Earth's orbit |
| `iflag` | `C.SEFLG_SWIEPH` for distances from the Earth. Add `C.SEFLG_HELCTR` for distances from the Sun |

**Returns** `data`

| Key | Meaning |
|---|---|
| `max` | Largest distance, AU |
| `min` | Smallest distance, AU |
| `true` | Distance at `tjd_et`, AU |

**Example**

<<< @/examples/api/orbit_max_min_true_distance.mjs

Output:

<<< @/examples/output/api/orbit_max_min_true_distance.txt{text}

## Crossings

The crossing functions search forward from a start date. They return a plain object, not `{ flag, data }`.

- Success: `{ date, error: '' }`.
- Failure: `error` holds a message, and `date` is **one day before the start**. Check `error`, not `date`.

```js
const r = eph.solcross_ut(0, jd, C.SEFLG_SWIEPH);
if (r.error) throw new Error(r.error);
```

`helio_cross` is the exception. It adds a `flag` field, and on failure `date` is `0`.

Longitudes are ecliptic and tropical. Add `C.SEFLG_SIDEREAL` to the flags (after [`set_sid_mode`](/api/ayanamsa#set_sid_mode)) to search sidereal longitudes. See [Sidereal](/guide/sidereal).

## solcross_ut

```ts
solcross(x2cross: number, jd_et: number, flag: number): { date: number; error: string }
solcross_ut(x2cross: number, jd_ut: number, flag: number): { date: number; error: string }
```

Finds the next time the Sun reaches a given longitude. Use it for equinoxes, solstices and sign ingresses (sankrantis).

**Arguments**

| Name | Meaning |
|---|---|
| `x2cross` | Longitude to reach, degrees. 0 is the start of Aries |
| `jd_et` / `jd_ut` | Start of the search: TT (`solcross`) or UT (`solcross_ut`) |
| `flag` | Calculation flags, for example `C.SEFLG_SWIEPH` or `C.SEFLG_SWIEPH \| C.SEFLG_SIDEREAL` |

**Returns** `date`: the Julian day of the crossing, in the same time scale as the input.

**Example**

<<< @/examples/api/solcross_ut.mjs

Output:

<<< @/examples/output/api/solcross_ut.txt{text}

Results are within 43 seconds of sweph. More in [Transits and ingresses](/recipes/transits).

## mooncross_ut

```ts
mooncross(x2cross: number, jd_et: number, flag: number): { date: number; error: string }
mooncross_ut(x2cross: number, jd_ut: number, flag: number): { date: number; error: string }
```

Finds the next time the Moon reaches a given longitude. The Moon goes round in about 27.3 days, so the answer is always within a month.

**Arguments**

| Name | Meaning |
|---|---|
| `x2cross` | Longitude to reach, degrees |
| `jd_et` / `jd_ut` | Start of the search: TT (`mooncross`) or UT (`mooncross_ut`) |
| `flag` | Calculation flags |

**Returns** `date`: the Julian day of the crossing, in the same time scale as the input.

To find the crossing after that one, search again from a little after the result.

**Example**

<<< @/examples/api/mooncross_ut.mjs

Output:

<<< @/examples/output/api/mooncross_ut.txt{text}

Results are within 6 seconds of sweph.

## mooncross_node_ut

```ts
mooncross_node(jd_et: number, flag: number): { date: number; error: string; longitude: number; latitude: number }
mooncross_node_ut(jd_ut: number, flag: number): { date: number; error: string; longitude: number; latitude: number }
```

Finds the next time the Moon crosses the ecliptic, at either node. Eclipses can only happen near these moments.

**Arguments**

| Name | Meaning |
|---|---|
| `jd_et` / `jd_ut` | Start of the search: TT (`mooncross_node`) or UT (`mooncross_node_ut`) |
| `flag` | Calculation flags |

**Returns**

| Key | Meaning |
|---|---|
| `date` | Julian day of the crossing, in the same time scale as the input |
| `longitude` | The Moon's longitude at that moment, degrees |
| `latitude` | The Moon's latitude at that moment. Close to 0 |
| `error` | Empty on success |

The result does not say which node it is. Check the Moon's latitude just before, as the example does: negative means the ascending node.

**Example**

<<< @/examples/api/mooncross_node_ut.mjs

Output:

<<< @/examples/output/api/mooncross_node_ut.txt{text}

## helio_cross_ut

```ts
helio_cross(ipl: number, x2cross: number, jd_et: number, flag: number, dir: number): { date: number; flag: number; error: string }
helio_cross_ut(ipl: number, x2cross: number, jd_ut: number, flag: number, dir: number): { date: number; flag: number; error: string }
```

Finds when a planet reaches a given **heliocentric** longitude: its longitude as seen from the Sun. Heliocentric motion never goes backwards, so there is exactly one crossing per orbit.

**Arguments**

| Name | Meaning |
|---|---|
| `ipl` | Body number: Mercury to Pluto, or the Earth |
| `x2cross` | Heliocentric longitude to reach, degrees |
| `jd_et` / `jd_ut` | Start of the search: TT (`helio_cross`) or UT (`helio_cross_ut`) |
| `flag` | Calculation flags. Add `C.SEFLG_BARYCTR` to use barycentric longitude |
| `dir` | `0` or more to search forward, below `0` to search backward |

**Returns**

| Key | Meaning |
|---|---|
| `date` | Julian day of the crossing, in the same time scale as the input. `0` on failure |
| `flag` | `0` on success, `-1` on failure |
| `error` | Message on failure |

The Sun, Moon, lunar nodes and apogees have no heliocentric orbit. They return `flag: -1`.

**Example**

<<< @/examples/api/helio_cross_ut.mjs

Output:

<<< @/examples/output/api/helio_cross_ut.txt{text}

**open-ephemeris difference:** the result inherits the engine's velocity error. For slow planets that adds up: Neptune can be off by up to 17 hours.

## Heliacal functions

The heliacal functions model what a human eye can see in the twilight sky. They need three extra arrays that describe the place, the air and the observer.

**`dgeo`**: the place.

| Slot | Meaning |
|---|---|
| 0 | Longitude, degrees, east positive |
| 1 | Latitude, degrees, north positive |
| 2 | Altitude above sea level, metres |

**`datm`**: the atmosphere.

| Slot | Meaning | If 0 or below |
|---|---|---|
| 0 | Air pressure, hPa (mbar) | Worked out from the altitude |
| 1 | Temperature, °C | Used as given |
| 2 | Relative humidity, % | 40 % |
| 3 | Meteorological range (how far you can see), km. Used when it is 1 or more | Worked out from the other values (also for values between 0 and 1) |

**`dobs`**: the observer.

| Slot | Meaning | If 0 |
|---|---|---|
| 0 | Age, years | 36 |
| 1 | Snellen ratio (eyesight; 1 is normal, above 1 is better) | 1 |
| 2 | Optics only: `0` for one eye (monocular), `1` for both eyes | 1 |
| 3 | Optics only: telescope or binocular magnification | 1 (naked eye) |
| 4 | Optics only: aperture, mm | 0 |
| 5 | Optics only: optical transmission, 0 to 1 | 1 |

Slots 2 to 5 of `dobs` are used only when you add `C.SE_HELFLAG_OPTICAL_PARAMS` to the flags.

**Object names** are strings. Use a planet name such as `'venus'` or `'mars'` (any case), or a fixed star name such as `'Sirius'`.

**Heliacal flags** (`hel_flag`): start from `C.SEFLG_SWIEPH` and add any of these.

| Constant | Meaning |
|---|---|
| `SE_HELFLAG_OPTICAL_PARAMS` | Use slots 2 to 5 of `dobs` |
| `SE_HELFLAG_NO_DETAILS` | Return only the first visibility time |
| `SE_HELFLAG_VISLIM_DARK` | Pretend the Sun is far below the horizon |
| `SE_HELFLAG_VISLIM_NOMOON` | Ignore the Moon's light |
| `SE_HELFLAG_LONG_SEARCH`, `SE_HELFLAG_SEARCH_1_PERIOD`, `SE_HELFLAG_HIGH_PRECISION` | Accepted. They tune the search |

## heliacal_ut

```ts
heliacal_ut(tjd_ut: number, dgeo: number[3], datm: number[4], dobs: number[6], object_name: string, event_type: number, hel_flag: number):
  { flag: number; error: string; data: [number, number, number] }
```

Finds the next date a star or planet first (or last) becomes visible to the eye in the dawn or dusk sky.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_ut` | Julian day (UT) to search from |
| `dgeo`, `datm`, `dobs` | Place, air and observer. See [Heliacal functions](#heliacal-functions) |
| `object_name` | Planet or star name |
| `event_type` | Which event. See below |
| `hel_flag` | Flags. See above |

**Event types**

| Constant | Value | Meaning |
|---|---|---|
| `SE_HELIACAL_RISING`, `SE_MORNING_FIRST` | 1 | First seen in the morning, before sunrise |
| `SE_HELIACAL_SETTING`, `SE_EVENING_LAST` | 2 | Last seen in the evening, after sunset |
| `SE_EVENING_FIRST` | 3 | First seen in the evening (Mercury, Venus, Moon) |
| `SE_MORNING_LAST` | 4 | Last seen in the morning (Mercury, Venus, Moon) |
| `SE_ACRONYCHAL_RISING` | 5 | Rising at sunset. Not provided (see below) |
| `SE_ACRONYCHAL_SETTING` | 6 | Setting at sunrise. Not provided (see below) |

Types 1 and 2 do not exist for the Moon. Types 3 and 4 exist only for Mercury, Venus and the Moon. Asking for an event that cannot happen returns `flag: -1` with a message. The Sun has no heliacal events.

**Returns** `data`: 3 Julian days (UT) on the event day.

| Slot | Meaning |
|---|---|
| 0 | First moment the object can be seen |
| 1 | Best moment to see it |
| 2 | Last moment it can be seen that twilight |

With `SE_HELFLAG_NO_DETAILS`, slots 1 and 2 are `0`.

**Example**

<<< @/examples/api/heliacal_ut.mjs

Output:

<<< @/examples/output/api/heliacal_ut.txt{text}

**open-ephemeris difference:** the visibility model follows Schaefer's published work. In tests, 23 of 30 events fell within 1 day of sweph and all within 7 days. The arcus visionis method (`SE_HELFLAG_AV` and its kinds) is not implemented and falls back to the default method. Acronychal events (5 and 6) return an error, as sweph does for most objects.

## heliacal_pheno_ut

```ts
heliacal_pheno_ut(tjd_ut: number, dgeo: number[3], datm: number[4], dobs: number[6], object_name: string, event_type: number, hel_flag: number):
  { flag: number; error: string; data: HeliacalPhenoData }
```

Gives the details behind a heliacal event at one moment: where the object and Sun are, how bright the object is, and when it is visible that day. Pass the time you got from [`heliacal_ut`](#heliacal_ut).

**Arguments** are the same as for [`heliacal_ut`](#heliacal_ut), with `tjd_ut` as the moment to look at.

**Returns** `data`: 30 numbers. Angles in degrees, times as Julian days (UT).

**Arcus visionis** is the height difference between the object and the Sun. Heliacal tables are built on it.

| Slot | Meaning |
|---|---|
| 0 | Object altitude, topocentric, without refraction |
| 1 | Object apparent altitude, with refraction |
| 2 | Object altitude, geocentric |
| 3 | Object azimuth, from north |
| 4 | Sun altitude |
| 5 | Sun azimuth |
| 6 | Topocentric arcus visionis (object altitude minus Sun altitude) |
| 7 | Geocentric arcus visionis |
| 8 | Azimuth difference between object and Sun |
| 9 | Arcus lucis: angular distance between object and Sun |
| 10 | Extinction coefficient: how much the air dims light, magnitudes per airmass |
| 11 | Smallest arcus visionis for the event (not filled, see below) |
| 12 | First time visible |
| 13 | Best time to see it |
| 14 | Last time visible |
| 15 | Best time by Yallop's crescent method (not filled) |
| 16 | Width of the Moon's crescent (not filled) |
| 17 | Yallop's q value (not filled) |
| 18 | Yallop's visibility class (not filled) |
| 19 | Parallax of the object |
| 20 | Magnitude of the object |
| 21 | Rise (morning events) or set (evening events) of the object |
| 22 | Sunrise or sunset |
| 23 | Lag: slot 21 minus slot 22, days |
| 24 | How long the object stays visible, days |
| 25 | Length of the Moon's crescent (not filled) |
| 26 | Elongation of the object from the Sun, as used by the crescent methods |
| 27 | Illuminated fraction, % |
| 28 | Not used |
| 29 | Not used |

**Example**

<<< @/examples/api/heliacal_pheno_ut.mjs

Output:

<<< @/examples/output/api/heliacal_pheno_ut.txt{text}

**open-ephemeris difference:** the Yallop crescent slots (15–18, 25) and the smallest arcus visionis (slot 11) are left at `0`.

## vis_limit_mag

```ts
vis_limit_mag(tjd_ut: number, dgeo: number[3], datm: number[4], dobs: number[6], objectname: string, helflag: number):
  { flag: number; error: string; data: number[8] }
```

Gives the faintest magnitude a person can see near a given object, at a place and time. Compare it with the object's magnitude to know if the object is visible.

**Arguments**

| Name | Meaning |
|---|---|
| `tjd_ut` | Julian day (UT) |
| `dgeo`, `datm`, `dobs` | Place, air and observer. See [Heliacal functions](#heliacal-functions) |
| `objectname` | Planet or star name |
| `helflag` | Flags. See [Heliacal functions](#heliacal-functions) |

**Returns** `flag`

| Value | Meaning |
|---|---|
| 0 | Day vision (photopic) was used |
| 1 | Night vision (scotopic) was used |
| -1 | Error, for example an unknown star |
| -2 | The object is below the horizon. `data[0]` is -100 |

`data`: 8 numbers.

| Slot | Meaning |
|---|---|
| 0 | Faintest visible magnitude at the object's position |
| 1 | Object altitude |
| 2 | Object azimuth |
| 3 | Sun altitude (-90 with `SE_HELFLAG_VISLIM_DARK`) |
| 4 | Sun azimuth |
| 5 | Moon altitude (-90 with `SE_HELFLAG_VISLIM_NOMOON` or `SE_HELFLAG_VISLIM_DARK`) |
| 6 | Moon azimuth |
| 7 | Magnitude of the object |

The object is visible when slot 7 is smaller than slot 0.

**Example**

<<< @/examples/api/vis_limit_mag.mjs

Output:

<<< @/examples/output/api/vis_limit_mag.txt{text}

**open-ephemeris difference:** this uses Schaefer's published model, not sweph's own variant. The limiting magnitude differs from sweph by 0.27 magnitudes on median, and more in some skies.
