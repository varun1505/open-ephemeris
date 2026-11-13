/** Fixtures for crates/open-ephemeris/tests/eclipse_global.rs. Run: npx vite-node scripts/rust-fixtures/eclipse_global.ts */
import { save } from './lib.ts';
import * as GL from '../../src/core/eclipse-global.ts';
import { nextConjunction } from '../../src/core/eclipse-search.ts';
import { julday, utToTt } from '../../src/core/time.ts';
import type { Target } from '../../src/core/eclipse-geom.ts';
import { ECLIPSES, TARGETS, spec } from './eclipse_targets.ts';

const SUN = TARGETS[0]!;
const res = (g: GL.GlobalEclipse | null) => (g ? { type: g.type, ttMax: g.ttMax, times: g.times } : null);

// The gap functions: [tt, target, penumbraGap, umbraGap, centerGap, coreSign].
const gaps: number[][] = [];
ECLIPSES.forEach(([, ut], i) => {
  for (const off of [0, -0.04, 0.09, 0.3, -2.2]) for (const ti of [0, 1 + ((i * 3 + Math.round(off * 100)) % (TARGETS.length - 1) + TARGETS.length - 1) % (TARGETS.length - 1)]) {
    const tt = utToTt(ut) + off, tgt = TARGETS[ti]!;
    gaps.push([tt, ti, GL.penumbraGap(tt, tgt), GL.umbraGap(tt, tgt), GL.centerGap(tt, tgt), GL.coreSign(tt, tgt)]);
  }
});

// The named eclipses: conjunction, greatest eclipse with two spans, full and short result.
const named = ECLIPSES.map(([name, ut]) => {
  const tc = nextConjunction(utToTt(ut) - 3, SUN, 1);
  return {
    name, tc, greatest: [GL.greatestEclipse(tc, SUN), GL.greatestEclipse(tc, SUN, 0.1), GL.greatestEclipse(tc + 0.05, SUN, 0.5)],
    full: res(GL.globalEclipse(tc, SUN)), short: res(GL.globalEclipse(tc, SUN, false)),
  };
});

/** Consecutive conjunctions of the Moon with a target, each with its global result (null: no eclipse). */
function chain(ti: number, start: number, dir: number, n: number, full = true) {
  const tgt: Target = TARGETS[ti]!;
  const out: { tc: number; g: ReturnType<typeof res> }[] = [];
  let tt = start;
  for (let i = 0; i < n; i++) {
    const tc = nextConjunction(tt, tgt, dir);
    tt = tc + dir * 0.5;
    out.push({ tc, g: res(GL.globalEclipse(tc, tgt, full)) });
  }
  return { ti, full, events: out.filter((e) => e.g).length, out };
}

const jd = (y: number, m: number, d: number) => julday(y, m, d, 0, 1);
const chains = [
  chain(0, jd(1999, 1, 1), 1, 75),       // solar eclipses 1999-2004
  chain(0, jd(2030, 1, 1), -1, 75),      // and backward from 2030
  chain(0, jd(2011, 1, 1), 1, 30, false),
  chain(0, jd(-500, 3, 1), 1, 20),
  chain(0, jd(2900, 3, 1), -1, 20),
  chain(14, jd(2005, 1, 1), 1, 14),      // the Sun with an empty star name
  chain(1, jd(2020, 1, 1), 1, 30),       // Mercury
  chain(2, jd(2020, 1, 1), 1, 30),       // Venus
  chain(3, jd(2020, 1, 1), -1, 30),      // Mars
  chain(4, jd(2019, 1, 1), 1, 30),       // Jupiter
  chain(5, jd(2019, 1, 1), 1, 30),       // Saturn
  chain(6, jd(2022, 1, 1), 1, 20),       // Uranus
  chain(7, jd(2023, 6, 1), 1, 20),       // Neptune
  chain(8, jd(1935, 1, 1), 1, 20),       // Pluto
  chain(9, jd(2020, 1, 1), 1, 14),       // mean node: a point, radius 0
  chain(12, jd(2016, 10, 1), 1, 30),     // made-up star near Regulus
  chain(13, jd(2016, 10, 1), -1, 20),
  chain(12, jd(2017, 1, 1), 1, 12, false),
];
console.log(chains.map((c) => `${c.ti}:${c.events}/${c.out.length}`).join(' '));
const types: Record<number, number> = {};
for (const c of chains) for (const e of c.out) if (e.g) types[e.g.type] = (types[e.g.type] ?? 0) + 1;
console.log('types', JSON.stringify(types));

const tryCall = (f: () => unknown) => { try { f(); return null; } catch (e) { return (e as Error).message; } };
const bad = { ipl: 15, star: null, radius: 0 };
const errors = {
  penumbraGap: tryCall(() => GL.penumbraGap(2451545, bad)),
  greatestEclipse: tryCall(() => GL.greatestEclipse(2451545, bad)),
  globalEclipse: tryCall(() => GL.globalEclipse(2451545, bad)),
};

save('eclipse_global', { ECL: GL.ECL, targets: TARGETS.map(spec), gaps, named, chains, errors });
