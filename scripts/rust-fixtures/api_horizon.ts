/** Fixtures for crates/open-ephemeris/tests/api_horizon.rs. Run: npx vite-node scripts/rust-fixtures/api_horizon.ts */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { save } from './lib.ts';
import * as H from '../../src/api/horizon.ts';
import { state, resetState } from '../../src/state.ts';
import { FILE_TEXT } from './star_file.ts';

resetState();
state.ephePath = '';

type Geo = [number, number, number];
const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: e instanceof Error ? e.message : String(e) }; } };
const pune: Geo = [73.86, 18.52, 560];
const places: Geo[] = [pune, [0, 0, 0], [-122.4, 37.8, 16], [25, 78.2, 0], [-70, -89.9, 2800]];
const uts = [2451545, 2451716.75, 2433282.4235, 2469807.623, 2378496.5];

// --- azalt, azalt_rev, refrac, refrac_extended ---------------------------------------------
const azalt: unknown[] = [];
const azalt_rev: unknown[] = [];
let k = 0;
for (const flag of [0, 1, 5]) for (const geo of places) for (const [press, temp] of [[0, 0], [1013.25, 15]] as const) {
  const ut = uts[k % uts.length]!;
  const xin: [number, number, number] = [(k * 47.3) % 360, ((k * 31.7) % 170) - 85, 1 + k];
  k++;
  azalt.push({ in: [ut, flag, ...geo, press, temp, ...xin], out: H.azalt(ut, flag, geo, press, temp, xin) });
  const hin: [number, number] = [xin[0], ((k * 13.1) % 100) - 10];
  azalt_rev.push({ in: [ut, flag, ...geo, ...hin], out: H.azalt_rev(ut, flag, geo, hin) });
}
const refrac: number[][] = [];
const refrac_extended: number[][] = [];
for (const h of [-2, -0.5, 0, 0.5, 5, 30, 89.95, 120]) for (const [p, t] of [[1013.25, 15], [0, 0], [600, -20]] as const) for (const flag of [0, 1]) {
  refrac.push([h, p, t, flag, H.refrac(h, p, t, flag)]);
  for (const [g, l] of [[0, 0.0065], [2500, 0.0034]] as const) {
    const r = H.refrac_extended(h, g, p, t, l, flag);
    refrac_extended.push([h, g, p, t, l, flag, r.data, ...r.extended]);
  }
}

// --- rise_trans and rise_trans_true_hor ----------------------------------------------------
const RISE = 1, SET = 2, MTRANSIT = 4, ITRANSIT = 8, CENTER = 256, NO_REFR = 512, CIVIL = 1024, BOTTOM = 8192;
const rise: unknown[] = [];
function addRise(ut: number, ipl: number, star: string | null, eph: number, rsmi: number, geo: Geo, press: number, temp: number, hor: number | null): void {
  state.topo = null;
  const out = tryCall(() => (hor === null
    ? H.rise_trans(ut, ipl, star, eph, rsmi, geo, press, temp)
    : H.rise_trans_true_hor(ut, ipl, star, eph, rsmi, geo, press, temp, hor)));
  rise.push({ in: [ut, ipl, star, eph, rsmi, ...geo, press, temp, hor], out, topo: state.topo });
}
for (const hor of [null, 0, 1.5, -2]) {
  for (const [ipl, star] of [[0, null], [1, null], [4, null], [5, ''], [0, 'Sirius'], [99, ',alLyr']] as const)
    for (const rsmi of [RISE, SET, MTRANSIT, ITRANSIT, RISE | CENTER | NO_REFR, SET | BOTTOM, RISE | CIVIL])
      addRise(uts[k++ % 2]!, ipl, star, [2, 0, 4][k % 3]!, rsmi, places[k % 4]!, k % 2 ? 0 : 1013.25, 10, hor);
  addRise(2451545, 0, 'Nosuchstar', 2, RISE, pune, 0, 0, hor);
  addRise(2451545, 17, null, 2, RISE, pune, 0, 0, hor);
  addRise(2451545, 0, null, 2, SET, [15, 89, 0], 0, 0, hor);
}

// --- fixed stars -----------------------------------------------------------------------------
const S = 256, EQU = 2048, SID = 65536, TOPO = 32768, XYZ = 4096, J2000 = 32, NONUT = 64, SPEED3 = 128;
const flagsets = [0, S, S | EQU, S | SID, S | TOPO, S | XYZ, S | J2000 | NONUT, SPEED3, TOPO | EQU, S | SID | TOPO];
type Fn = 'fixstar' | 'fixstar_ut' | 'fixstar2' | 'fixstar2_ut';
function starCases(names: string[]): { pos: unknown[]; mag: unknown[] } {
  const pos: unknown[] = [];
  const mag: unknown[] = [];
  for (const name of names) {
    for (const fn of ['fixstar', 'fixstar_ut', 'fixstar2', 'fixstar2_ut'] as Fn[]) for (let j = 0; j < 3; j++) {
      const jd = uts[k % uts.length]!, fl = flagsets[k % flagsets.length]!;
      k++;
      pos.push({ fn, in: [name, jd, fl], out: tryCall(() => H[fn](name, jd, fl)) });
    }
    mag.push({ name, v1: H.fixstar_mag(name), v2: H.fixstar2_mag(name) });
  }
  return { pos, mag };
}
const builtinNames = [
  'Spica', ' spica ', 'SPICA,alVir', ',alVir', ',alCen', 'Rigil', 'Rigil Kentaurus', 'Revati', 'Great Attractor', '1', '12', '1677', '1700', '0',
  '', '  ', ',', ',zz', 'Nosuchstar', 'Spi', 'Sirius', 'Polaris', ',M87', 'Messier 87', '3abc',
];
const fileNames = [
  'Aldebaran', 'ald', ',alTau', 'Sirius', 'Old Star', ',olTst', 'Broken', ',brTst', 'Revati', ',zePsc', 'Twin', '3C 273', '3', '15', '61 Cyg-A',
  'Café Star', 'Spaced Name', 'OnlyName', ',noName', 'Last Star', '20', '21', 'Vega', '', 'Zero Dec',
];
state.topo = { lon: 73.86, lat: 18.52, alt: 560 };
state.sid = { mode: 1, bits: 0, t0: 0, ayanT0: 0 };
const builtin = starCases(builtinNames);

const dir = mkdtempSync(join(tmpdir(), 'open-ephemeris-rust-fixture-'));
writeFileSync(join(dir, 'sefstars.txt'), Buffer.from(FILE_TEXT, 'latin1'));
state.ephePath = dir + '/';
const file = starCases(fileNames);
const fileRise: unknown[] = [];
{
  const save0 = rise.length;
  for (const star of ['Aldebaran', 'Old Star', 'Broken', 'Vega', '3']) for (const rsmi of [RISE, SET, MTRANSIT]) addRise(2451545.2, 0, star, 2, rsmi, pune, 0, 0, null);
  fileRise.push(...rise.splice(save0));
}
state.ephePath = '';
rmSync(dir, { recursive: true });

// Without set_topo a topocentric request fails; an unknown star fails first.
state.topo = null;
const noTopo = ['Spica', 'Nosuchstar'].flatMap((name) => (['fixstar', 'fixstar_ut', 'fixstar2', 'fixstar2_ut'] as Fn[]).flatMap((fn) =>
  [S | TOPO, S].map((fl) => ({ fn, in: [name, 2451545, fl], out: tryCall(() => H[fn](name, 2451545, fl)) }))));
// A sidereal mode with no ayanamsa: the error is thrown, not returned.
state.sid = { mode: 99, bits: 0, t0: 0, ayanT0: 0 };
const badMode = (['fixstar', 'fixstar_ut', 'fixstar2', 'fixstar2_ut'] as Fn[]).flatMap((fn) =>
  [S | SID, S].map((fl) => ({ fn, in: ['Spica', 2451545, fl], out: tryCall(() => H[fn]('Spica', 2451545, fl)) })));
resetState();

save('api_horizon', { fileText: FILE_TEXT, azalt, azalt_rev, refrac, refrac_extended, rise, builtin, file, fileRise, noTopo, badMode });
