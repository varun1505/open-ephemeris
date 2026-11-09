# Vedic chart

A sidereal chart with the **Lahiri** ayanamsa, **whole-sign** houses, the **nakshatra and pada** of each graha, and **Rahu and Ketu**.

## The script

<<< @/examples/recipes/vedic-chart.mjs

Output:

<<< @/examples/output/recipes/vedic-chart.txt{text}

## How it works

**1. Ayanamsa.** `set_sid_mode(C.SE_SIDM_LAHIRI, 0, 0)` chooses Lahiri. It is a global setting. Then `SEFLG_SIDEREAL` in the flags gives sidereal positions. See [Sidereal and ayanamsas](/guide/sidereal).

**2. Lagna.** `houses_ex2(jd, C.SEFLG_SIDEREAL, lat, lon, 'W')` gives the sidereal ascendant in `points[0]`.

**3. Whole-sign houses.** The lagna's sign is house 1. The next sign is house 2. So:

```js
const house = ((planetSign - lagnaSign + 12) % 12) + 1;
```

**4. Nakshatra and pada.** The zodiac has 27 nakshatras of 13°20′ each. Each has 4 padas of 3°20′.

```js
const nak = Math.floor(lon / (360 / 27));                // 0 = Ashwini
const pada = Math.floor((lon % (360 / 27)) / (360 / 108)) + 1;  // 1 to 4
```

**5. Rahu and Ketu.** Rahu is the Moon's north node. This script uses the **true node** (`SE_TRUE_NODE`). Many traditional programs use the **mean node** (`SE_MEAN_NODE`). Ketu is always exactly opposite Rahu: add 180°. The nodes move backwards on average, so the script does not mark them retrograde.

## Changes you may want

| Want | Change |
|---|---|
| KP (Krishnamurti) ayanamsa | `C.SE_SIDM_KRISHNAMURTI` |
| Raman ayanamsa | `C.SE_SIDM_RAMAN` |
| Mean node for Rahu | `C.SE_MEAN_NODE` |
| Sripati or Porphyry bhava cusps | `'S'` or `'O'` instead of `'W'` |
| Navamsa (D9) sign | `Math.floor(lon / (30 / 9)) % 12` gives the navamsa sign index (0 = Aries) |
| Vimshottari dasha | See [Vimshottari dasha](/recipes/vimshottari) |
