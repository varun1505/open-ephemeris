# Bodies

Every body has a **number**. Pass it as `ipl` to `calc_ut` and friends. Use the named constants instead of raw numbers.

```js
eph.calc_ut(jd, C.SE_MARS, 0); // same as eph.calc_ut(jd, 4, 0)
```

## The main list

| Constant | Number | Body | Notes |
|---|---|---|---|
| `SE_SUN` | 0 | Sun | |
| `SE_MOON` | 1 | Moon | |
| `SE_MERCURY` | 2 | Mercury | |
| `SE_VENUS` | 3 | Venus | |
| `SE_MARS` | 4 | Mars | |
| `SE_JUPITER` | 5 | Jupiter | |
| `SE_SATURN` | 6 | Saturn | |
| `SE_URANUS` | 7 | Uranus | |
| `SE_NEPTUNE` | 8 | Neptune | |
| `SE_PLUTO` | 9 | Pluto | |
| `SE_MEAN_NODE` | 10 | Mean lunar node | Rahu in many Vedic programs |
| `SE_TRUE_NODE` | 11 | True lunar node | Rahu in others. Wobbles around the mean node |
| `SE_MEAN_APOG` | 12 | Mean lunar apogee | **Black Moon Lilith** |
| `SE_OSCU_APOG` | 13 | Osculating lunar apogee | "True" Lilith |
| `SE_EARTH` | 14 | Earth | Only useful with `SEFLG_HELCTR` |
| `SE_INTP_APOG` | 21 | Interpolated apogee | Smoothed Lilith |
| `SE_INTP_PERG` | 22 | Interpolated perigee | Priapus |

Terms used above:

- The **lunar nodes** are the two points where the Moon's path crosses the Sun's path (the ecliptic). The north node is Rahu. The south node (Ketu) is always exactly opposite: add 180°.
- The **apogee** is the point of the Moon's orbit farthest from the Earth.
- **Mean** means a smooth average motion. **True** or **osculating** means the actual wobbly position at that moment.

There is no constant for Ketu or the south node. Compute it:

```js
const rahu = eph.calc_ut(jd, C.SE_TRUE_NODE, 0).data[0];
const ketu = (rahu + 180) % 360;
```

## Uranian and fictitious bodies

Numbers 40 to 54 are hypothetical planets. The Hamburg School (Uranian astrology) uses the first eight.

| Constant | Number | Body |
|---|---|---|
| `SE_CUPIDO` | 40 | Cupido |
| `SE_HADES` | 41 | Hades |
| `SE_ZEUS` | 42 | Zeus |
| `SE_KRONOS` | 43 | Kronos |
| `SE_APOLLON` | 44 | Apollon |
| `SE_ADMETOS` | 45 | Admetos |
| `SE_VULKANUS` | 46 | Vulkanus |
| `SE_POSEIDON` | 47 | Poseidon |
| `SE_ISIS` | 48 | Isis-Transpluto |
| `SE_NIBIRU` … `SE_PLUTO_PICKERING` | 49 – 54 | Other hypothetical bodies |

Their orbits come from the original publications, so they differ from sweph by different amounts for 1800–2200: the Uranian planets 40–47 by 10–60″, Harrington not at all, Adams by 2′, Le Verrier by 6′ and Lowell by 30′. Isis-Transpluto, Nibiru and Pickering have no usable published orbit and stay within 20″.

## What is not supported

| Bodies | Numbers | What happens |
|---|---|---|
| Chiron, Pholus, Ceres, Pallas, Juno, Vesta | 15 – 20 | `flag: -1` with an error |
| Numbered asteroids | `SE_AST_OFFSET + n` (10000 + n) | `flag: -1` with an error |
| Planetary moons | 9000+ | `flag: -1` with an error |

The default engine has no asteroid data. sweph behaves the same way when its asteroid file is missing. A custom [engine](/guide/engine) cannot add them either: the engine interface covers only the Sun, Moon, Earth and the planets.

## Seeing it run

<<< @/examples/guide/bodies.mjs

Output:

<<< @/examples/output/guide/bodies.txt{text}

`get_planet_name(n)` returns the name for a number. See [Calc and bodies](/api/calc).

## Fixed stars

Stars are not numbered. Look them up by name with `fixstar2_ut('Spica', jd, flags)`. A catalogue of 1,677 stars is built in. See [Fixed stars](/api/stars).
