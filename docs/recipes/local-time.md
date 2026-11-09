# Local time to UTC

**Every function takes UTC.** Convert a local clock time to UTC first, then to a Julian day.

## The script

<<< @/examples/recipes/local-time.mjs

Output:

<<< @/examples/output/recipes/local-time.txt{text}

## How it works

1. **`utc_time_zone(y, m, d, h, min, s, offset)`** subtracts the offset. The offset is in **hours east of Greenwich**: `5.5` for India, `-5` for New York in winter. It handles day, month and year changes.
2. **`utc_to_jd(...)`** turns the UTC date into a Julian day. It checks the date and handles leap seconds. Use **`data[1]`** (UT) for every `_ut` function and for houses.
3. To show a result in local time, convert the Julian day back with `jdut1_to_utc`. Then call `utc_time_zone` with the offset's **sign flipped**.

## Finding the offset

open-ephemeris does not know time zone rules. It cannot tell you that London is UTC+1 in June but UTC+0 in January. Find the offset with a time zone library, then pass the number.

With the built-in `Intl` API in Node 18+:

```js
// Offset in hours for a time zone at a given UTC instant.
function offsetHours(timeZone, date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return (asUtc - date.getTime()) / 3_600_000;
}

offsetHours('Asia/Kolkata', new Date(Date.UTC(1990, 7, 15, 4, 30))); // 5.5
```

For historical births, use a library with the full time zone database (such as Luxon). Many places changed their offsets in the past. India, for example, moved its clocks forward during the Second World War.

## Common mistakes

| Mistake | Result |
|---|---|
| Passing local time straight to `utc_to_jd` | Everything is off by the zone offset. The ascendant moves about 1° every 4 minutes |
| Using `julday` with a local hour | Same problem |
| Using `data[0]` (TT) with `calc_ut` | TT is about 69 s ahead of UT. The Moon moves 0.55″ per second, so it is off by about 38″ |
| Sign of the offset backwards | Off by twice the offset |
