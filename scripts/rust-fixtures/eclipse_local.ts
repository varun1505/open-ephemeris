/** Fixtures for crates/open-ephemeris/tests/eclipse_local.rs. Run: npx vite-node scripts/rust-fixtures/eclipse_local.ts */
import { save } from './lib.ts';
import * as L from '../../src/core/eclipse-local.ts';
import { EARTH_A, axisHit, shadow, surfaceLonLat, SUN_TARGET, type Target } from '../../src/core/eclipse-geom.ts';
import { globalEclipse } from '../../src/core/eclipse-global.ts';
import { nextConjunction } from '../../src/core/eclipse-search.ts';
import { scale } from '../../src/core/math.ts';
import { julday, utToTt } from '../../src/core/time.ts';
import { state, resetState } from '../../src/state.ts';
import { ECLIPSES, TARGETS, planet, spec } from './eclipse_targets.ts';

resetState();
state.ephePath = '';

const jd = (y: number, m: number, d: number) => julday(y, m, d, 0, 1);
type Geo = number[];
const PLACES: Geo[] = [[73.86, 18.52, 560], [0, 0, 0], [-122.4, 37.8, 16], [25, 78.2, 0], [-70, -89.9, 2800], [139.7, 35.7, 40]];

/** Point under the shadow axis (or nearest to it) at tt. */
function centre(tt: number, tgt: Target): Geo {
  const sh = shadow(tt, tgt), hit = axisHit(sh);
  const [lon, lat] = surfaceLonLat(tt, hit ? hit.Q : scale(sh.P, EARTH_A / sh.rho));
  return [lon, lat, 0];
}
/** Next global event of a target after a UT date: TT of maximum. */
function nextEvent(tgt: Target, startUt: number): number {
  let tt = utToTt(startUt);
  for (;;) {
    const tc = nextConjunction(tt, tgt, 1);
    tt = tc + 0.5;
    const g = globalEclipse(tc, tgt, false);
    if (g) return g.ttMax;
  }
}

// Events: the named solar eclipses, and occultations of planets.
const events: { ti: number; ttMax: number }[] = ECLIPSES.map(([, ut]) => ({ ti: 0, ttMax: nextEvent(SUN_TARGET, ut - 3) }));
for (const [ti, start] of [[2, jd(2020, 1, 1)], [3, jd(2020, 1, 1)], [4, jd(2019, 1, 1)], [5, jd(2019, 1, 1)], [1, jd(2020, 1, 1)], [9, jd(2020, 1, 1)]] as const) {
  events.push({ ti, ttMax: nextEvent(TARGETS[ti]!, start) });
}

// For each event: places on the centre line, near it, far from it, and fixed places.
const placesFor = (ev: { ti: number; ttMax: number }, i: number): Geo[] => {
  const c = centre(ev.ttMax, TARGETS[ev.ti]!);
  const near = (dlon: number, dlat: number, h: number): Geo => [((c[0]! + dlon + 540) % 360) - 180, Math.max(-89, Math.min(89, c[1]! + dlat)), h];
  return [c, near(0.3, 0.1, 1500), near(8, -6, 0), near(35, 20, 300), near(-60, -15, 0), near(180, 0, 0), PLACES[i % PLACES.length]!, [c[0]!, c[1]!]];
};

const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: (e as Error).message }; } };

const local = events.flatMap((ev, i) => placesFor(ev, i).map((geo, j) => {
  const tgt = TARGETS[ev.ti]!;
  const le = L.localEclipse(ev.ttMax, geo, tgt);
  // Attributes at the global maximum, at the local maximum and well outside the event.
  const times = [ev.ttMax, le ? le.tMax : ev.ttMax + 0.02, ev.ttMax - 0.4, le && Number.isFinite(le.c2) ? le.c2 + 1e-5 : ev.ttMax + 0.031];
  const attrs = times.map((tt) => { const a = L.localAttributes(tt, geo, tgt); return { tt, type: a.type, visible: a.visible, attr: a.attr }; });
  const out: Record<string, unknown> = {
    ti: ev.ti, ttMax: ev.ttMax, geo,
    le: le ? [le.type, le.tMax, le.c1, le.c2, le.c3, le.c4] : null,
    attrs, sunUp: times.map((tt) => L.sunUp(tt, geo)),
  };
  // Rising and setting need a full [lon, lat, height]; one place in two keeps the file small.
  if (geo.length === 3 && j % 2 === 0) {
    const t0 = le && Number.isFinite(le.c1) ? le.c1 : ev.ttMax - 0.08, t1 = le && Number.isFinite(le.c4) ? le.c4 : ev.ttMax + 0.08;
    out.rs = {
      t0, t1,
      sun: [L.sunRiseSetBetween(t0, t1, geo, true), L.sunRiseSetBetween(t0, t1, geo, false), L.sunRiseSetBetween(t0 - 0.4, t1 + 0.4, geo, true), L.sunRiseSetBetween(t0 - 0.4, t1 + 0.4, geo, false)],
      tgt: [L.targetRiseSetBetween(t0, t1, geo, tgt, true), L.targetRiseSetBetween(t0, t1, geo, tgt, false), L.targetRiseSetBetween(t0 - 0.5, t1 + 0.5, geo, tgt, true), L.targetRiseSetBetween(t0 - 0.5, t1 + 0.5, geo, tgt, false)],
    };
  }
  return out;
}));

// instantType: around each event and away from it.
const instant: number[][] = [];
for (const ev of events) for (const off of [0, 0.03, -0.06, 0.1, 0.5]) instant.push([ev.ttMax + off, ev.ti, L.instantType(ev.ttMax + off, TARGETS[ev.ti]!)]);

const apparent: number[][] = [];
for (const alt of [-90, -5, -1.2, -0.6, -0.3, 0, 0.2, 1, 10, 17.9, 18, 45, 89.9, 90, 95]) for (const h of [0, 560, 2800, 8848, -100]) apparent.push([alt, h, L.apparentAlt(alt, h)]);

// riseSetBetween on its own. `limb` picks the altitude function used when rise_trans gives nothing:
// 0: a sine that crosses zero upward at t0 + 0.123 and downward at t0 + 0.4; 1: always below; 2: fails.
const limbs = (t0: number) => [
  (t: number) => Math.sin((t - t0 - 0.123) * Math.PI / 0.277),
  () => -1,
  (): number => { throw new Error('limb failed'); },
];
const T0 = utToTt(jd(2024, 6, 21));
const riseSet: unknown[] = [];
const rsCase = (t0: number, t1: number, geo: Geo, ipl: number, star: string | null, rising: boolean, limb: number) => {
  riseSet.push({ in: [t0, t1, geo, ipl, star, rising, limb], out: tryCall(() => L.riseSetBetween(t0, t1, geo, ipl, star, rising, limbs(T0)[limb]!)) });
};
for (const rising of [true, false]) {
  rsCase(T0, T0 + 1, [73.86, 18.52, 560], 0, null, rising, 1);          // rise_trans finds it
  rsCase(T0, T0 + 0.05, [73.86, 18.52, 560], 0, null, rising, 0);       // found, but after t1
  rsCase(T0 + 1, T0, [73.86, 18.52, 560], 0, null, rising, 0);          // empty interval
  rsCase(T0, NaN, [73.86, 18.52, 560], 0, null, rising, 0);
  rsCase(T0, T0 + 1, [25, 78.2, 0], 0, null, rising, 0);                // midnight sun: our own solver
  rsCase(T0, T0 + 0.3, [25, 78.2, 0], 0, null, rising, 0);
  rsCase(T0, T0 + 0.125, [25, 78.2, 0], 0, null, rising, 0);            // t1 between two steps
  rsCase(T0, T0 + 1, [25, 78.2, 0], 0, null, rising, 1);                // no crossing
  rsCase(T0, T0 + 1, [25, 78.2, 0], 0, null, rising, 2);                // the altitude function fails
  rsCase(T0, T0 + 1, [73.86, 18.52, 560], 1, null, rising, 1);          // the Moon
  rsCase(T0, T0 + 1, [73.86, 18.52, 560], 4, null, rising, 1);
  rsCase(T0, T0 + 1, [73.86, 18.52, 560], 0, 'Regulus', rising, 1);     // a star by name
  rsCase(T0, T0 + 1, [73.86, 18.52, 560], 4, '', rising, 1);            // empty name: the body
  rsCase(T0, T0 + 1, [73.86, 18.52, 560], 0, 'NoSuchStar', rising, 0);  // rise_trans fails: our own solver
  rsCase(T0, T0 + 1, [73.86, 18.52, 560], 15, null, rising, 0);         // a body calc cannot do
}
// rise_trans leaves the observer place set.
const topoAfter = state.topo;

const bad = { ipl: 15, star: null, radius: 0 };
const errors = {
  instantType: tryCall(() => L.instantType(T0, bad)),
  localAttributes: tryCall(() => L.localAttributes(T0, [0, 0, 0], bad)),
  localEclipse: tryCall(() => L.localEclipse(T0, [0, 0, 0], bad)),
  targetRiseSetBetween: tryCall(() => L.targetRiseSetBetween(T0, T0 + 1, [25, 78.2, 0], { ...planet(0), ipl: 15 }, true)),
};
const sunUpOdd = [L.sunUp(NaN, [0, 0, 0]), L.sunUp(Infinity, [0, 0, 0])];

const count = (f: (c: (typeof local)[number]) => unknown) => local.filter(f).length;
console.log(`local ${local.length}: none ${count((c) => !c.le)}, total ${count((c) => (c.le as number[] | null)?.[0] === 4)}, annular ${count((c) => (c.le as number[] | null)?.[0] === 8)}, partial ${count((c) => (c.le as number[] | null)?.[0] === 16)}`);
console.log('riseSet', JSON.stringify(riseSet.map((r) => (r as { out: unknown }).out)));

save('eclipse_local', { T0, targets: TARGETS.map(spec), local, instant, apparent, riseSet, topoAfter, errors, sunUpOdd });
