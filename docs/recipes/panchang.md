# Panchang basics

The five limbs of the Hindu almanac (**panchang**) for one day and place: **tithi**, **nakshatra**, **yoga**, **karana** and **vara**. They are taken at **sunrise**, because the Hindu day starts at sunrise.

## The script

<<< @/examples/recipes/panchang.mjs

Output:

<<< @/examples/output/recipes/panchang.txt{text}

## The five limbs

| Limb | What it is | Formula |
|---|---|---|
| **Tithi** | Lunar day. Each 12° the Moon gains on the Sun | `floor((moon − sun) / 12)`, 0 to 29 |
| **Nakshatra** | The Moon's lunar mansion | `floor(moon / 13°20′)`, 0 to 26 |
| **Yoga** | The sum of the Sun and Moon, in 13°20′ steps | `floor((sun + moon) / 13°20′)`, 0 to 26 |
| **Karana** | Half a tithi (6°) | `floor((moon − sun) / 6)`, 0 to 59, mapped to 11 names |
| **Vara** | Weekday | The weekday of the local date at sunrise |

Tithis 1–15 are the waxing half (**Shukla paksha**). Tithis 16–30 are the waning half (**Krishna paksha**). Tithi 15 is Purnima (full moon). Tithi 30 is Amavasya (new moon).

Tithi and karana use the **difference** Moon − Sun. The ayanamsa cancels out, so tropical or sidereal gives the same answer. Nakshatra and yoga use **sidereal** longitudes.

## How it works

**1. Sunrise.** `rise_trans` from local midnight (in UT) finds the next sunrise. The script adds `SE_BIT_HINDU_RISING`. That uses the centre of the Sun's disc with no refraction, as many panchangs do. Without it you get the usual sunrise: the upper edge of the disc, with refraction. They differ by a few minutes. See [Sunrise, sunset, moonrise](/recipes/rise-set).

**2. Positions at sunrise.** `calc_ut` with `SEFLG_SIDEREAL | SEFLG_SPEED`. The speed (`data[3]`) is used in step 4.

**3. The limbs.** The formulas above.

**4. When the tithi ends.** The tithi ends when Moon − Sun reaches the next multiple of 12°. The script steps towards it using the two speeds. A few steps give the answer to under a second. The same idea finds when the nakshatra or yoga ends.

**5. Vara.** `day_of_week(jd)` returns **0 for Monday** through 6 for Sunday. The script passes the sunrise time shifted to local time, so the weekday is the local one.

## Things to watch

- **Ayanamsa.** Nakshatra and yoga depend on it. Lahiri is standard for panchangs in India.
- **Sunrise definition.** Upper limb with refraction, or disc centre without. Pick the one your users expect.
- **Polar places.** `rise_trans` returns `flag: -2` when the Sun does not rise. A panchang is not defined there.
- **Kshaya and adhika tithis.** A tithi can start and end between two sunrises (skipped), or span two sunrises (repeated). To find them, compute the tithi at two sunrises in a row.
