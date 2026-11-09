# Next eclipse from a place

Find the next solar and lunar eclipse that can be **seen from a given place**, with local contact times, magnitude and saros number.

## The script

<<< @/examples/recipes/eclipses.mjs

Output:

<<< @/examples/output/recipes/eclipses.txt{text}

## Local or global?

| Function | Finds |
|---|---|
| `sol_eclipse_when_loc` | The next solar eclipse **visible from your place** |
| `sol_eclipse_when_glob` | The next solar eclipse **anywhere on Earth** |
| `lun_eclipse_when_loc` | The next lunar eclipse **visible from your place** (the Moon is up for part of it) |
| `lun_eclipse_when` | The next lunar eclipse anywhere |

All of them take a UT start time and a `backwards` flag. Pass `true` to search into the past.

## Reading the result

**The flag is a set of bits.** Test each with `&`:

| Bit | Meaning |
|---|---|
| `SE_ECL_TOTAL` | Total |
| `SE_ECL_ANNULAR` | Annular: the Moon looks too small to cover the Sun, leaving a ring |
| `SE_ECL_ANNULAR_TOTAL` | Hybrid: total in some places, annular in others |
| `SE_ECL_PARTIAL` | Partial |
| `SE_ECL_PENUMBRAL` | Penumbral (lunar only): the Moon passes only through the Earth's faint outer shadow |
| `SE_ECL_VISIBLE` | Visible from the place |
| `SE_ECL_MAX_VISIBLE` | The maximum is visible |

For the local solar search, the **type is what you see from your place**. A total eclipse elsewhere may be partial for you, as in the output above.

**Solar times** (`sol.data`):

| Slot | Meaning |
|---|---|
| 0 | Maximum eclipse |
| 1 | First contact: the eclipse begins |
| 2 | Second contact: totality or annularity begins (0 if partial) |
| 3 | Third contact: totality or annularity ends (0 if partial) |
| 4 | Fourth contact: the eclipse ends |
| 5, 6 | Sunrise or sunset during the eclipse, if any |

**Lunar times** (`lun.data`):

| Slot | Meaning |
|---|---|
| 0 | Maximum |
| 2, 3 | Partial phase begins, ends |
| 4, 5 | Total phase begins, ends |
| 6, 7 | Penumbral phase begins, ends |
| 8, 9 | Moonrise, moonset during the eclipse, if any |

**A time of 0 means that phase does not happen.** The script prints `-` for those.

Useful attributes:

| Field | Solar | Lunar |
|---|---|---|
| `attributes[0]` | Fraction of the Sun's diameter covered | Umbral magnitude |
| `attributes[2]` | Fraction of the Sun's area covered (obscuration) | – |
| `attributes[8]` | Magnitude | Umbral magnitude |
| `attributes[9]`, `[10]` | Saros series and member number | Same |

A **saros** is a cycle of about 18 years. Eclipses one saros apart look alike. Each eclipse belongs to a numbered series.

Full slot tables are on [Eclipses and occultations](/api/eclipses).

## Accuracy

Contact times agree with sweph within **10 seconds**. Magnitudes within 0.002.
