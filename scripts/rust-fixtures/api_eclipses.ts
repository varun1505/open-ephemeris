/** Fixtures for crates/open-ephemeris/tests/api_eclipses.rs. Run: npx vite-node scripts/rust-fixtures/api_eclipses.ts */
import { save } from './lib.ts';
import * as E from '../../src/api/eclipses.ts';
import { julday } from '../../src/core/time.ts';
import { state, resetState } from '../../src/state.ts';

resetState();
state.ephePath = '';

type Geo = [number, number, number];
const jd = (y: number, m: number, d: number, h = 0) => julday(y, m, d, h, 1);
const PLACES: Geo[] = [[73.86, 18.52, 560], [0, 0, 0], [-122.4, 37.8, 16], [25, 78.2, 0], [-70, -89.9, 2800], [139.7, 35.7, 40], [-96.8, 32.8, 130]];
const IFL = [2, 0, 4, 258, 1];
let n = 0;
const ifl = () => IFL[n++ % IFL.length]!;
const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: (e as Error).message }; } };
const t0 = Date.now();
const lap = (what: string) => console.log(`${what}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);

// --- sol_eclipse_when_glob -------------------------------------------------------------
const solGlob: unknown[] = [];
const sg = (start: number, type: number, back: boolean) => {
  const f = ifl(), out = tryCall(() => E.sol_eclipse_when_glob(start, f, type, back));
  solGlob.push({ in: [start, f, type, back], out });
  return out as E.EclipseWhenGlob;
};
// Every kind of filter: any, one type, type and centrality, impossible ones, extra bits.
for (const type of [0, 4, 8, 16, 32, 4 | 1, 4 | 2, 8 | 1, 8 | 2, 16 | 2, 16 | 1, 32 | 1, 32 | 2, 4 | 8, 4 | 8 | 1, 4 | 16 | 3, 3, 1, 2, 63, 64, 128, 64 | 4, 256 | 8 | 1, -1])
  for (const back of [false, true]) sg(jd(2015, 6, 1) + type * 3, type, back);
// Chains of consecutive eclipses.
for (const [start, back, count] of [[jd(1999, 1, 1), false, 22], [jd(2030, 1, 1), true, 22], [jd(-400, 1, 1), false, 5], [jd(2800, 1, 1), true, 5]] as const) {
  let t = start;
  for (let i = 0; i < count; i++) t = sg(t, 0, back).data[0];
}
// A start within 0.0001 day of a maximum skips that eclipse.
const max2017 = E.sol_eclipse_when_glob(jd(2017, 8, 1), 2, 0, false).data[0];
for (const off of [0, 5e-5, -5e-5, 1.5e-4, -1.5e-4]) for (const back of [false, true]) sg(max2017 + off, 0, back);
lap('solGlob');

// --- sol_eclipse_where and sol_eclipse_how ---------------------------------------------
const solWhere: unknown[] = [];
const solHow: unknown[] = [];
const starts = [jd(1999, 8, 1), jd(2017, 8, 1), jd(2024, 4, 1), jd(2023, 10, 1), jd(2013, 11, 1), jd(2018, 7, 1), jd(2022, 10, 20), jd(2014, 4, 20), jd(1967, 10, 25), jd(2011, 1, 1)];
starts.forEach((start, i) => {
  const g = E.sol_eclipse_when_glob(start, 2, 0, false);
  const d = g.data;
  // Maximum, inside each phase, just outside the eclipse, and far from it.
  const times = [d[0], d[2] + 1e-3, d[3] - 1e-3, d[2] - 1e-3, d[3] + 1e-3, (d[0] + d[2]) / 2, d[0] + 3, d[6] ? d[6] + 2e-4 : d[0] - 0.01, d[7] ? d[7] - 2e-4 : d[0] + 0.01];
  for (const t of times) { const f = ifl(); solWhere.push({ in: [t, f], out: tryCall(() => E.sol_eclipse_where(t, f)) }); }
  const c = E.sol_eclipse_where(d[0], 2).data;
  const near = (dlon: number, dlat: number, h: number): Geo => [((c[0] + dlon + 540) % 360) - 180, Math.max(-89, Math.min(89, c[1] + dlat)), h];
  const geos: Geo[] = [[c[0], c[1], 0], near(0.2, 0.1, 800), near(10, -7, 0), near(40, 25, 0), near(180, 0, 0), PLACES[i % PLACES.length]!];
  for (const geo of geos) for (const t of [d[0], d[0] - 0.03, d[0] + 0.05, d[0] + 2]) { const f = ifl(); solHow.push({ in: [t, f, geo], out: tryCall(() => E.sol_eclipse_how(t, f, geo)) }); }
});
lap('solWhere, solHow');

// --- sol_eclipse_when_loc -----------------------------------------------------------------
const solLoc: unknown[] = [];
for (const geo of PLACES) for (const [start, back] of [[jd(2017, 1, 1), false], [jd(2024, 6, 1), true], [jd(1999, 8, 11.4), false]] as const) {
  let t = start;
  for (let i = 0; i < 3; i++) {
    const f = ifl(), out = tryCall(() => E.sol_eclipse_when_loc(t, f, geo, back));
    solLoc.push({ in: [t, f, geo, back], out });
    t = (out as E.SolEclipseWhenLoc).data[0];
  }
}
// On the centre line of 2024-04-08 and 2023-10-14: total and annular from the ground.
for (const start of [jd(2024, 4, 1), jd(2023, 10, 1), jd(2013, 11, 1)]) {
  const g = E.sol_eclipse_when_glob(start, 2, 0, false), c = E.sol_eclipse_where(g.data[0], 2).data;
  const geo: Geo = [c[0], c[1], 0];
  for (const back of [false, true]) { const s = g.data[0] + (back ? 5 : -5); solLoc.push({ in: [s, 2, geo, back], out: tryCall(() => E.sol_eclipse_when_loc(s, 2, geo, back)) }); }
}
lap('solLoc');

// --- occultations ---------------------------------------------------------------------------
const occGlob: unknown[] = [];
const occLoc: unknown[] = [];
const occWhere: unknown[] = [];
const slow = (t1: number, what: string, args: unknown[]) => { if (process.env.SLOW && Date.now() - t1 > 300) console.log(`  ${Date.now() - t1} ms ${what} ${JSON.stringify(args)}`); };
const og = (start: number, ipl: number, star: string | null, type: number, back: boolean) => {
  const t1 = Date.now();
  const f = ifl(), out = tryCall(() => E.lun_occult_when_glob(start, ipl, star, f, type, back));
  slow(t1, 'glob', [start, ipl, star, type, back]);
  occGlob.push({ in: [start, ipl, star, f, type, back], out });
  return out as E.EclipseWhenGlob;
};
const ow = (t: number, ipl: number, star: string | null) => { const f = ifl(); occWhere.push({ in: [t, ipl, star, f], out: tryCall(() => E.lun_occult_where(t, ipl, star, f)) }); };
const ol = (start: number, ipl: number, star: string | null, geo: Geo, back: boolean) => {
  const t1 = Date.now();
  const f = ifl(), out = tryCall(() => E.lun_occult_when_loc(start, ipl, star, f, geo, back));
  slow(t1, 'loc', [start, ipl, star, geo, back]);
  occLoc.push({ in: [start, ipl, star, f, geo, back], out });
  return out as E.LunOccultWhenLoc;
};
const TARGETS: [number, string | null, number][] = [
  [2, null, jd(2020, 1, 1)], [3, null, jd(2020, 1, 1)], [4, null, jd(2020, 1, 1)], [5, null, jd(2019, 1, 1)], [6, null, jd(2019, 1, 1)],
  [7, null, jd(2022, 1, 1)], [8, null, jd(2023, 6, 1)], [9, null, jd(1935, 1, 1)], [10, null, jd(2020, 1, 1)], [11, null, jd(2020, 1, 1)], [12, null, jd(2020, 1, 1)],
  [0, null, jd(2017, 8, 1)], [0, '', jd(2017, 8, 1)], [3, '', jd(2021, 1, 1)],
  [0, 'Regulus', jd(2016, 10, 1)], [99, 'Aldebaran', jd(2015, 1, 1)], [1, 'Antares', jd(2023, 1, 1)], [0, 'Spica', jd(2012, 1, 1)], [0, ',alTau', jd(2016, 1, 1)],
];
TARGETS.forEach(([ipl, star, start], i) => {
  // Forward and backward, then where it is central and local searches near and far.
  let t = start;
  for (let k = 0; k < 3; k++) {
    const g = og(t, ipl, star, 0, false);
    t = g.data[0];
    if (k > 0) continue;
    const d = g.data;
    for (const tw of [d[0], d[2] + 1e-3, d[3] + 1e-3, d[0] + 4]) ow(tw, ipl, star);
    const c = E.lun_occult_where(d[0], ipl, star, 2).data;
    for (const back of [false, true]) {
      ol(d[0] + (back ? 3 : -3), ipl, star, [c[0], c[1], 0], back);
      // A fixed place too. Not a polar one for a star: a star that never rises there
      // makes the search run through all 7500 lunations (a minute).
      if (i % 2 === 0) ol(d[0] + (back ? 3 : -3), ipl, star, PLACES[star ? (i % 3 === 0 ? 0 : 5) : i % PLACES.length]!, back);
    }
  }
  og(start, ipl, star, 0, true);
});
// Filters for occultations (Venus and Regulus). A filter that matches no event
// runs through all 7500 lunations (10 s), so there is only one of those: Venus, annular.
for (const type of [4, 4 | 1, 4 | 2, 16 | 1, 32 | 2, 4 | 8, 3]) for (const back of [false, true]) {
  og(jd(2020, 1, 1), 3, null, type, back);
  if (type === 5 || type === 6) og(jd(2017, 1, 1), 0, 'Regulus', type, back);
}
og(jd(2020, 1, 1), 3, null, 16 | 2, false);
og(jd(2020, 1, 1), 3, null, 8, false);
// A local chain: Regulus from Pune, Venus from San Francisco.
for (const [ipl, star, geo, start, back] of [[0, 'Regulus', PLACES[0]!, jd(2016, 12, 1), false], [3, null, PLACES[2]!, jd(2020, 1, 1), false], [5, null, PLACES[4]!, jd(2020, 1, 1), true], [0, 'Antares', PLACES[5]!, jd(2024, 6, 1), true]] as const) {
  let t = start;
  for (let k = 0; k < 3; k++) t = ol(t, ipl, star, geo, back).data[0];
}
// Errors: the Moon, the Earth, fictitious bodies, a body calc cannot do, unknown stars.
for (const [ipl, star] of [[1, null], [14, null], [40, null], [45, null], [9999, null], [15, null], [-5, null], [10000, null], [23, null], [3, 'NoSuchStar'], [3, ',zz'], [1, '']] as [number, string | null][]) {
  og(jd(2020, 1, 1), ipl, star, 0, false);
  ow(jd(2020, 1, 1), ipl, star);
  ol(jd(2020, 1, 1), ipl, star, PLACES[0]!, false);
}
lap('occultations');
// A star too far from the ecliptic is never occulted: the local search gives up.
ol(jd(2020, 1, 1), 0, 'Sirius', PLACES[0]!, true);
lap('Sirius');

// --- lunar eclipses -------------------------------------------------------------------------
const lunWhen: unknown[] = [];
const lunHow: unknown[] = [];
const lunLoc: unknown[] = [];
for (const type of [0, 4, 16, 64, 4 | 16, 16 | 64, 8, 32, 1, 4 | 2, 128, -1]) for (const back of [false, true]) {
  const start = jd(2019, 3, 1) + type, f = ifl();
  lunWhen.push({ in: [start, f, type, back], out: tryCall(() => E.lun_eclipse_when(start, f, type, back)) });
}
{
  let t = jd(2018, 1, 1);
  for (let i = 0; i < 12; i++) {
    const f = ifl(), r = E.lun_eclipse_when(t, f, 0, false);
    lunWhen.push({ in: [t, f, 0, false], out: r });
    t = r.data[0];
    for (const tw of [r.data[0], r.data[6] + 1e-3, r.data[7] + 1e-3, r.data[0] + 5]) { const g = PLACES[(i + lunHow.length) % PLACES.length]!, f2 = ifl(); lunHow.push({ in: [tw, f2, g], out: tryCall(() => E.lun_eclipse_how(tw, f2, g)) }); }
  }
}
for (const geo of PLACES) for (const [start, back] of [[jd(2018, 1, 1), false], [jd(2023, 6, 1), true]] as const) {
  let t = start;
  for (let i = 0; i < 3; i++) {
    const f = ifl(), out = tryCall(() => E.lun_eclipse_when_loc(t, f, geo, back));
    lunLoc.push({ in: [t, f, geo, back], out });
    t = (out as E.LunEclipseWhenLoc).data[0];
  }
}
lap('lunar');

const summary = (name: string, list: unknown[]) => {
  const flags: Record<string, number> = {};
  for (const c of list) { const o = (c as { out: { flag?: number; throws?: string } }).out; const k = o.throws ? 'throws' : String(o.flag); flags[k] = (flags[k] ?? 0) + 1; }
  console.log(name, list.length, JSON.stringify(flags));
};
const all = { solGlob, solWhere, solHow, solLoc, occGlob, occWhere, occLoc, lunWhen, lunHow, lunLoc };
for (const [k, v] of Object.entries(all)) summary(k, v);
save('api_eclipses', { ...all, topoAfter: state.topo });
