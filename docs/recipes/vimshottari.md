# Vimshottari dasha

The **Vimshottari dasha** is a 120-year cycle of planetary periods. The starting period depends on the Moon's **nakshatra** at birth. How far the Moon has moved through that nakshatra sets how much of the first period is left.

## The script

<<< @/examples/recipes/vimshottari.mjs

Output:

<<< @/examples/output/recipes/vimshottari.txt{text}

## How it works

**1. The Moon's sidereal longitude.** Lahiri ayanamsa, `SEFLG_SIDEREAL`.

**2. The nakshatra and its lord.** There are 27 nakshatras and 9 lords, so the lords repeat three times. Ashwini (0) belongs to Ketu, Bharani (1) to Venus, and so on. The lord index is `nakshatra % 9`.

| Lord | Years |
|---|---|
| Ketu | 7 |
| Venus | 20 |
| Sun | 6 |
| Moon | 10 |
| Mars | 7 |
| Rahu | 18 |
| Jupiter | 16 |
| Saturn | 19 |
| Mercury | 17 |

**3. The balance at birth.** If the Moon has crossed 65% of its nakshatra, 65% of the first period has already passed. The rest is the **balance**.

**4. The first period's start.** It began before birth: `birth − passed × years`. Each next period starts when the previous one ends.

## Conventions differ

Dasha software does not agree on every detail. Check these against the software your users know:

| Choice | This script | Other options |
|---|---|---|
| Ayanamsa | Lahiri | KP, Raman… |
| Year length | 365.25 days | 365.2422 (tropical year), 360 (savana) |
| Moon position | True geocentric | Topocentric is rare |

## Next level: antardashas

Each mahadasha splits into 9 **antardashas** (sub-periods), in the same order, starting with the mahadasha's own lord. Each sub-period lasts `mahadashaYears × lordYears / 120` years.

```js
function antardashas(mahaIndex, mahaStart) {
  const [, mahaYears] = LORDS[mahaIndex];
  let t = mahaStart;
  return Array.from({ length: 9 }, (_, i) => {
    const [lord, years] = LORDS[(mahaIndex + i) % 9];
    const start = t;
    t += (mahaYears * years / 120) * YEAR;
    return { lord, start, end: t };
  });
}
```
