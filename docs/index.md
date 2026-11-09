---
layout: home

hero:
  name: open-ephemeris
  text: Planet positions for JavaScript
  tagline: Planets, houses, ayanamsas, nakshatras, eclipses and rise times. Pure TypeScript. No data files. MIT licensed.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Recipes
      link: /recipes/
    - theme: alt
      text: Coming from sweph
      link: /migrating

features:
  - title: Runs anywhere
    details: Node, browsers, Deno, Bun and Cloudflare Workers. No native binary. No .se1 files to ship.
  - title: Western and Vedic
    details: Tropical and sidereal positions, 47 ayanamsas, over 20 house systems, nodes, Lilith, fixed stars.
  - title: Calendars and sky events
    details: Sunrise and moonrise, solar and lunar eclipses, occultations, ingresses, heliacal risings.
  - title: Same API as sweph
    details: All 102 functions of the sweph package, with the same names, arguments and results. MIT instead of AGPL.
---

## Install

```bash
npm install open-ephemeris
```

## A first chart

<<< @/examples/guide/quick-start.mjs

Output:

<<< @/examples/output/guide/quick-start.txt{text}

Positions are in **degrees**. Times are **Julian days**. Every function returns a plain object.

## Two ways to use it

| You are… | Do this |
|---|---|
| **Starting a new project** | Read [Getting started](/guide/getting-started), then pick a [recipe](/recipes/). |
| **Already using `sweph`** | Change one import. See [Coming from sweph](/migrating). |

```diff
- import sweph from 'sweph';
+ import sweph from 'open-ephemeris';
```

## Why it exists

The Swiss Ephemeris is licensed **AGPL-3.0** or under a paid license. If you run AGPL code behind a web service, you must offer your source code to its users.

open-ephemeris is an **independent reimplementation under MIT**. It contains no Swiss Ephemeris code. It is written from public astronomy sources: IAU and IERS standards, the Explanatory Supplement, Meeus, and published papers. The real `sweph` is used only in the test suite, to check that the results match.

It is accurate to a few arcseconds for the Sun and Moon, and to about 20 arcseconds for the planets. That is far finer than any chart shows. See [Accuracy](/guide/accuracy).
