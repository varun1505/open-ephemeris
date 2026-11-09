# Sidereal and ayanamsas

**Short version:** call `set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0)` once. Then add `C.SEFLG_SIDEREAL` to your flags. You now get sidereal (Vedic) positions.

```js
eph.set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0);
const moon = eph.calc_ut(jd, C.SE_MOON, C.SEFLG_SIDEREAL | C.SEFLG_SPEED).data[0];
```

## Two zodiacs

| | Tropical | Sidereal |
|---|---|---|
| 0° Aries is… | The Sun's position at the March equinox | A point fixed against the stars |
| Used by | Western astrology | Vedic (Jyotish) and Western sidereal astrology |
| Moves against the stars? | Yes, slowly | No |

The Earth's axis slowly turns, like a spinning top. One turn takes about 26,000 years. This is **precession**. It makes the equinox point slide backwards through the stars by about 50″ a year.

So the two zodiacs drift apart. The gap between them is the **ayanamsa**. It is about 24° today.

**sidereal longitude = tropical longitude − ayanamsa**

## Choosing an ayanamsa

Astrologers disagree on exactly where the sidereal zodiac starts. Each choice is a **mode**. There are **47 built-in modes**.

The common ones:

| Constant | Number | Used by |
|---|---|---|
| `SE_SIDM_LAHIRI` | 1 | The Indian government standard (Chitrapaksha). Most Vedic software |
| `SE_SIDM_KRISHNAMURTI` | 5 | KP (Krishnamurti Paddhati) astrology |
| `SE_SIDM_RAMAN` | 3 | B. V. Raman's books |
| `SE_SIDM_TRUE_CITRA` | 27 | Keeps the star Spica (Citra) at exactly 180° |
| `SE_SIDM_YUKTESHWAR` | 7 | Sri Yukteshwar |
| `SE_SIDM_FAGAN_BRADLEY` | 0 | Western sidereal astrology. **The default if you never call `set_sid_mode`** |

The full list of all 47, with their values, is in [Constants → Sidereal modes](/api/constants#sidereal-modes).

<<< @/examples/guide/sidereal.mjs

Output:

<<< @/examples/output/guide/sidereal.txt{text}

## `set_sid_mode` and its three arguments

```ts
set_sid_mode(sid_mode: number, t0: number, ayan_t0: number): void
```

| Argument | For a built-in mode | For your own mode (`SE_SIDM_USER`) |
|---|---|---|
| `sid_mode` | The mode, such as `C.SE_SIDM_LAHIRI` | `C.SE_SIDM_USER` (255) |
| `t0` | Pass `0` | A reference date, as a Julian day in **TT** |
| `ayan_t0` | Pass `0` | The ayanamsa on that date, in degrees |

With your own mode, the library takes your value on the reference date and moves it with precession for every other date. The example above sets 23.5° on 1 January 2000. By 2025 it has grown to about 23.85°.

If your reference date is in UT instead of TT, add the bit `C.SE_SIDBIT_USER_UT`:

```js
eph.set_sid_mode(C.SE_SIDM_USER | C.SE_SIDBIT_USER_UT, jdUt, 23.5);
```

::: tip The setting is global
`set_sid_mode` changes a setting for the whole library. Every later call with `SEFLG_SIDEREAL` uses it. If two parts of your app want different ayanamsas, call `set_sid_mode` right before each calculation.
:::

An unknown mode number does not throw. It quietly falls back to Fagan/Bradley, as sweph does.

## Where sidereal applies

| What | How to make it sidereal |
|---|---|
| Planet positions | `SEFLG_SIDEREAL` in `calc_ut` flags |
| Houses and ascendant | `houses_ex` or `houses_ex2` with `SEFLG_SIDEREAL`. Plain `houses` is always tropical |
| Sun and Moon crossings | `SEFLG_SIDEREAL` in `solcross_ut` / `mooncross_ut` flags. Use this for sankrantis |
| Fixed stars | `SEFLG_SIDEREAL` in `fixstar2_ut` flags |
| The ayanamsa value | `get_ayanamsa_ex_ut(jd, 0).data` |

## Mean or true ayanamsa?

| Function | Includes nutation? | Matches `SEFLG_SIDEREAL`? |
|---|---|---|
| `get_ayanamsa_ex_ut(jd, flags)` | Yes (unless you pass `SEFLG_NONUT`) | **Yes** |
| `get_ayanamsa_ut(jd)` | No | No. Differs by up to about 17″ |

**Nutation** is a small nod of the Earth's axis. Use `get_ayanamsa_ex_ut` when you show the ayanamsa next to sidereal positions.

## Nakshatras

A **nakshatra** is one of 27 equal parts of the sidereal zodiac. Each is 13°20′. Each has four **padas** (quarters) of 3°20′.

```js
const nak = Math.floor(moon / (360 / 27));              // 0 = Ashwini … 26 = Revati
const pada = Math.floor((moon % (360 / 27)) / (360 / 108)) + 1; // 1 to 4
```

`split_deg(lon, C.SE_SPLIT_DEG_NAKSHATRA)` also splits a longitude into nakshatra and degrees within it. See [Utilities](/api/utilities#split_deg).

## Accuracy

All 47 modes agree with sweph to **under 0.01″** for precession-based modes. Star-based modes (such as True Citra) agree to under 0.1″ for AD 1000–3000.

## Next

- [Vedic chart recipe](/recipes/vedic-chart)
- [Ayanamsa API reference](/api/ayanamsa)
