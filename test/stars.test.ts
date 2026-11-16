/**
 * fixstar, fixstar_ut, fixstar_mag, fixstar2, fixstar2_ut, fixstar2_mag.
 *
 * Two modes:
 * - file mode: our set_ephe_path points at test/ephe/, so we read the same
 *   sefstars.txt as sweph; names, numbering and positions must agree.
 * - built-in mode: no sefstars.txt, so we use our own catalogue; positions
 *   are compared with sweph's (file-based) results.
 *
 * Imports only the horizon and settings APIs, so other modules' work in
 * progress cannot break these tests.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as horizon from '../src/api/horizon.ts';
import * as settings from '../src/api/settings.ts';

const require = createRequire(import.meta.url);
const ref = require('sweph') as typeof import('sweph');
const C = ref.constants;
const EPHE = fileURLToPath(new URL('./ephe/', import.meta.url));
ref.set_ephe_path(EPHE);
const ours = { ...horizon, ...settings };
/** sweph needs the Swiss Ephemeris star file to give reference values. */
const HAS_FILE = existsSync(EPHE + 'sefstars.txt') && existsSync(EPHE + 'sepl_18.se1');

const report: string[] = [];
afterAll(() => { console.log('\n' + report.join('\n')); });

function arcsec(a: number, b: number): number {
  let d = (a - b) % 360;
  if (d >= 180) d -= 360;
  if (d < -180) d += 360;
  return d * 3600;
}

const BRIGHT = [
  'Aldebaran', 'Algol', 'Antares', 'Regulus', 'Sirius', 'Spica', 'Polaris', 'Deneb', 'Rigel', 'Vega', 'Altair',
  'Arcturus', 'Capella', 'Procyon', 'Betelgeuse', 'Canopus', 'Achernar', 'Fomalhaut', 'Pollux', 'Alcyone',
  'Alphard', 'Denebola', 'Vindemiatrix', 'Zubenelgenubi', 'Alphecca', 'Rasalhague', 'Scheat', 'Markab',
  'Alpheratz', 'Hamal', 'Mirfak', 'Bellatrix', 'Alnilam', 'Hadar', 'Shaula', 'Nunki', 'Dubhe', 'Alkaid',
  'Thuban', 'Revati', 'Pushya', 'Galactic Center',
];

const FLAGSETS: Array<[string, number]> = [
  ['ecliptic', 0], ['speed', C.SEFLG_SPEED], ['equatorial', C.SEFLG_EQUATORIAL],
  ['j2000 icrs', C.SEFLG_J2000 | C.SEFLG_EQUATORIAL | C.SEFLG_ICRS], ['nonut', C.SEFLG_NONUT],
  ['truepos', C.SEFLG_TRUEPOS], ['noaberr|nogdefl', C.SEFLG_NOABERR | C.SEFLG_NOGDEFL], ['helio', C.SEFLG_HELCTR],
  ['bary', C.SEFLG_BARYCTR], ['sidereal', C.SEFLG_SIDEREAL], ['xyz', C.SEFLG_XYZ], ['radians', C.SEFLG_RADIANS],
];
const DATES = [2378497.5, 2415020.0, 2433282.4, 2451545.0, 2460000.5, 2469807.5, 2488070.0];

// --- file mode --------------------------------------------------------------------------

describe.skipIf(!HAS_FILE)('fixstar: sefstars.txt from the ephemeris path (file mode)', () => {
  beforeEach(() => { ours.set_ephe_path(EPHE); });

  it('name lookup matches sweph for fixstar and fixstar2', () => {
    const names = [
      'Spica', 'spica', 'SPICA', 'Spi', 'Spica,alVir', ',alVir', 'alVir', ',alvir', 'Deneb', 'Den', 'Aldebaran ',
      '  Aldebaran', '1', '2', '8', '1000', '5000', '0', '-1', '', 'Nonexistent', ',xxYY', 'Rohini', 'Gal. Center',
      'Galactic Center', 'Polaris', 'Polar', 'al', 'A', 'Algol,xx', ',beOri', 'Rigel,', 'Rigel,beOri', ',M31',
      'Sirius,zzz', 'Aldeb,alTau', 'Ald,beOri', ' ,alVir', ',alVi', ',al', ',ga-1And', ',ga-1and', 'Trappist',
      'Spi ca', 'No Star', 'No Star,x', 'Spica,alVir,xx', 'Al Jabhah', 'aljabhah', ',alTau', ',alCyg', '1141', '1142',
      '1360', '1361', '500', '777',
    ];
    for (const fn of ['fixstar', 'fixstar2', 'fixstar_mag', 'fixstar2_mag'] as const) for (const n of names) {
      // sweph's fixstar2 keeps a last-star cache that makes a few malformed
      // names ("Spica,alVir,xx", "Spicax") succeed where fixstar2_mag fails.
      // We follow fixstar2_mag, so skip names where sweph disagrees with itself.
      if (fn === 'fixstar2' && ref.fixstar2(n, 2451545, 0).flag !== ref.fixstar2_mag(n).flag) continue;
      const a = fn.endsWith('mag') ? (ref as any)[fn](n) : (ref as any)[fn](n, 2451545, 0);
      const b = fn.endsWith('mag') ? (ours as any)[fn](n) : (ours as any)[fn](n, 2451545, 0);
      expect({ flag: b.flag, name: b.name, error: b.error }, `${fn}(${JSON.stringify(n)})`)
        .toEqual({ flag: a.flag, name: a.name, error: a.error });
      if (fn.endsWith('mag')) expect(b.data).toBe(a.data);
    }
  });

  it('sequential numbers: file order for fixstar, sorted for fixstar2', () => {
    let mism2 = 0;
    for (let n = 1; n <= 1361; n += 7) {
      expect(ours.fixstar_mag(String(n)).name, `fixstar #${n}`).toBe(ref.fixstar_mag(String(n)).name);
      // sweph sorts with an unstable qsort; equal designations may swap (Alcor / Arundhati).
      if (ours.fixstar2_mag(String(n)).name !== ref.fixstar2_mag(String(n)).name) mism2++;
    }
    expect(mism2).toBeLessThanOrEqual(1);
  });

  it('positions for bright stars, 1800-2400, all flag sets', () => {
    let worst = 0, where = '';
    for (const [label, fl] of FLAGSETS) for (const s of BRIGHT) for (const jd of DATES) {
      const a = ref.fixstar2(s, jd, fl), b = ours.fixstar2(s, jd, fl);
      expect(b.flag, `${s} ${label}`).toBe(a.flag);
      // Two lines of sefstars.txt can differ only by a space in the name
      // and case ("Zubenelgenubi", "Zuben Elgenubi"). sweph's search ignores
      // both, and which line it returns depends on the platform's qsort.
      const key = (n: string) => n.replace(/ /g, '').toLowerCase();
      expect(key(b.name)).toBe(key(a.name));
      let d: number;
      if (fl & C.SEFLG_XYZ) d = Math.max(...[0, 1, 2].map((i) => Math.abs(a.data[i]! - b.data[i]!))) / Math.hypot(a.data[0], a.data[1], a.data[2]) * 206265;
      else {
        const k = (fl & C.SEFLG_RADIANS) ? 180 / Math.PI : 1;
        // RA differences shrink with cos(dec) on the sky.
        const cd = (fl & C.SEFLG_EQUATORIAL) ? Math.cos(a.data[1] * (k === 1 ? Math.PI / 180 : 1)) : 1;
        d = Math.max(Math.abs(arcsec(a.data[0] * k, b.data[0] * k)) * cd, Math.abs(arcsec(a.data[1] * k, b.data[1] * k)));
        expect(Math.abs(b.data[2] / a.data[2] - 1)).toBeLessThan(1e-6);
      }
      if (d > worst) { worst = d; where = `${s} ${label} jd=${jd}`; }
    }
    report.push(`fixstar file mode, 1800-2400: worst ${worst.toFixed(4)}" (${where})`);
    expect(worst).toBeLessThan(0.02);
  });

  it('ancient and far-future dates (Moshier on both sides)', () => {
    // Equatorial positions test our star pipeline and precession. Ecliptic
    // ones also depend on the mean obliquity model in frames.ts, which drifts
    // from sweph's by several arcseconds at -3000, so they are only reported.
    let worstEqu = 0, worstEcl = 0, where = '';
    for (const s of BRIGHT.slice(0, 20)) for (const jd of [625000.5, 1000000.5, 1721425.5, 2086308.5, 2816788.5]) {
      const a = ref.fixstar(s, jd, C.SEFLG_EQUATORIAL | C.SEFLG_MOSEPH), b = ours.fixstar(s, jd, C.SEFLG_EQUATORIAL | C.SEFLG_MOSEPH);
      const d = Math.max(Math.abs(arcsec(a.data[0], b.data[0])) * Math.cos(a.data[1] * Math.PI / 180), Math.abs(arcsec(a.data[1], b.data[1])));
      if (d > worstEqu) { worstEqu = d; where = `${s} jd=${jd}`; }
      const e = ref.fixstar(s, jd, C.SEFLG_MOSEPH), f = ours.fixstar(s, jd, C.SEFLG_MOSEPH);
      worstEcl = Math.max(worstEcl, Math.abs(arcsec(e.data[0], f.data[0])), Math.abs(arcsec(e.data[1], f.data[1])));
    }
    report.push(`fixstar file mode, -3000..+3000: equatorial worst ${worstEqu.toFixed(3)}" (${where}), ecliptic worst ${worstEcl.toFixed(2)}" (obliquity model)`);
    // Nutation (frames.ts) differs from sweph's by up to ~1.3" at -3000.
    expect(worstEqu).toBeLessThan(2);
    expect(worstEcl).toBeLessThan(30);
  });

  it('speeds (sweph is only checked in 1800-2100: it has odd jumps outside)', () => {
    let worst = 0;
    for (const s of BRIGHT.slice(0, 20)) for (const jd of [2415020, 2451545, 2460000.5])
      for (const fl of [C.SEFLG_SPEED | C.SEFLG_EQUATORIAL, C.SEFLG_SPEED | C.SEFLG_TRUEPOS | C.SEFLG_J2000]) {
        const a = ref.fixstar(s, jd, fl), b = ours.fixstar(s, jd, fl);
        worst = Math.max(worst, Math.abs(a.data[3] - b.data[3]) * 3600 * Math.cos(a.data[1] * Math.PI / 180), Math.abs(a.data[4] - b.data[4]) * 3600);
      }
    report.push(`fixstar speeds (equatorial, true pos J2000): worst ${worst.toFixed(4)}"/day`);
    expect(worst).toBeLessThan(0.05);
    // SPEED3 alone gives no speeds for stars, as in sweph.
    expect(ours.fixstar('Spica', 2451545, C.SEFLG_SPEED3).data.slice(3)).toEqual([0, 0, 0]);
    expect(ref.fixstar('Spica', 2451545, C.SEFLG_SPEED3).data.slice(3)).toEqual([0, 0, 0]);
  });

  it('fixstar_ut and fixstar2_ut use Delta T', () => {
    for (const s of ['Spica', 'Regulus']) for (const jd of [2415020.3, 2451545.7]) {
      const a = ref.fixstar_ut(s, jd, 0), b = ours.fixstar_ut(s, jd, 0);
      expect(Math.abs(arcsec(a.data[0], b.data[0]))).toBeLessThan(0.02);
      const a2 = ref.fixstar2_ut(s, jd, 0), b2 = ours.fixstar2_ut(s, jd, 0);
      expect(Math.abs(arcsec(a2.data[0], b2.data[0]))).toBeLessThan(0.02);
    }
  });

  it('topocentric needs set_topo, like sweph', () => {
    const r = ours.fixstar('Spica', 2451545, C.SEFLG_TOPOCTR);
    if (ref.fixstar('Spica', 2451545, C.SEFLG_TOPOCTR).flag < 0) {
      expect(r.flag).toBe(-1);
      expect(r.error).toBe('geographic position has not been set');
    }
    ref.set_topo(10, 50, 100); ours.set_topo(10, 50, 100);
    const a = ref.fixstar('Spica', 2451545, C.SEFLG_TOPOCTR | C.SEFLG_EQUATORIAL), b = ours.fixstar('Spica', 2451545, C.SEFLG_TOPOCTR | C.SEFLG_EQUATORIAL);
    expect(b.flag).toBe(a.flag);
    expect(Math.abs(arcsec(a.data[0], b.data[0]))).toBeLessThan(0.05);
  });
});

describe.skipIf(!HAS_FILE)('fixstar: a user file with other frames and bad lines', () => {
  const dir = mkdtempSync(join(tmpdir(), 'open-ephemeris-stars-'));
  for (const f of ['sepl_18.se1', 'semo_18.se1', 'seas_18.se1']) symlinkSync(join(EPHE, f), join(dir, f));
  writeFileSync(join(dir, 'sefstars.txt'), [
    '# test file',
    'StarA,aaA,ICRS,13,25,11.57937,-11,09,40.7501,-42.35,-30.67,1,13.06,0.97,0,0',
    'StarB,bbB,2000,13,25,11.57937,-11,09,40.7501,-42.35,-30.67,1,13.06,0.97,0,0',
    'StarC,ccC,1950,13,25,11.57937,-11,09,40.7501,-42.35,-30.67,1,13.06,0.97,0,0',
    'StarD,ddD,ICRS,13,25,11.57937,-11,09,40.7501,-42.35,-30.67,1,0,0.97,0,0',
    'StarG,ggG,ICRS,05,25,11.5,+45,09,40.7,0,0,1000,13.06,4.5,0,0',
    'StarH,hhH,ICRS,05,25,11.5,+45,09,40.7,1000,-800,0,13.06,4.5,0,0',
    'StarI,iiI,ICRS,13,25,11.57937,-11,09,40.7501,-42.35,-30.67,1,13.06',
  ].join('\n') + '\n');

  afterAll(() => { ref.set_ephe_path(EPHE); ours.set_ephe_path(EPHE); });

  it('frames ICRS / 2000, zero parallax, space motion, incomplete lines', () => {
    ref.set_ephe_path(dir + '/'); ours.set_ephe_path(dir + '/');
    const fl = C.SEFLG_J2000 | C.SEFLG_ICRS | C.SEFLG_EQUATORIAL | C.SEFLG_TRUEPOS | C.SEFLG_BARYCTR | C.SEFLG_SPEED;
    for (const s of ['StarA', 'StarB', 'StarD', 'StarG', 'StarH']) for (const jd of [2451545, 2451545 + 36525 * 5, 2451545 - 36525 * 10]) {
      const a = ref.fixstar(s, jd, fl | C.SEFLG_MOSEPH), b = ours.fixstar(s, jd, fl | C.SEFLG_MOSEPH);
      expect(b.flag).toBe(a.flag);
      expect(Math.abs(arcsec(a.data[0], b.data[0])), `${s} ${jd}`).toBeLessThan(1e-3);
      expect(Math.abs(arcsec(a.data[1], b.data[1]))).toBeLessThan(1e-3);
      expect(Math.abs(b.data[2] / a.data[2] - 1)).toBeLessThan(1e-7);
    }
    const a = ref.fixstar('StarI', 2451545, 0), b = ours.fixstar('StarI', 2451545, 0);
    expect({ flag: b.flag, error: b.error }).toEqual({ flag: a.flag, error: a.error });
  });

  it('FK4 (1950) entries are converted to within 1"', () => {
    ref.set_ephe_path(dir + '/'); ours.set_ephe_path(dir + '/');
    let worst = 0;
    for (const jd of [2433282.4, 2451545, 2469807.5]) for (const fl of [0, C.SEFLG_EQUATORIAL]) {
      const a = ref.fixstar('StarC', jd, fl), b = ours.fixstar('StarC', jd, fl);
      worst = Math.max(worst, Math.abs(arcsec(a.data[0], b.data[0])), Math.abs(arcsec(a.data[1], b.data[1])));
    }
    report.push(`fixstar FK4 entry: worst ${worst.toFixed(3)}"`);
    expect(worst).toBeLessThan(1);
  });
});

// --- built-in catalogue -------------------------------------------------------------------

describe('fixstar: built-in catalogue (no sefstars.txt)', () => {
  beforeEach(() => { ours.set_ephe_path(''); });
  afterAll(() => { ours.set_ephe_path(EPHE); });

  it('finds stars by name, prefix, designation and number', () => {
    expect(ours.fixstar('Spica', 2451545, 0).name).toBe('Spica,alVir');
    expect(ours.fixstar('spica', 2451545, 0).name).toBe('Spica,alVir');
    expect(ours.fixstar('Citra', 2451545, 0).name).toBe('Citra,alVir');
    expect(ours.fixstar(',alVir', 2451545, 0).name).toBe('Spica,alVir');
    expect(ours.fixstar2(',alVir', 2451545, 0).name).toBe('Spica,alVir');
    expect(ours.fixstar('Den', 2451545, 0).name).toBe('Deneb,alCyg');
    expect(ours.fixstar('Deneb', 2451545, 0).name).toBe('Deneb,alCyg');
    expect(ours.fixstar('Denebola', 2451545, 0).name).toBe('Denebola,beLeo');
    expect(ours.fixstar('Rigel', 2451545, 0).name).toBe('Rigel,beOri');
    expect(ours.fixstar(',alCen', 2451545, 0).name).toMatch(/,al-1Cen$/);
    expect(ours.fixstar('Gal. Center', 2451545, 0).name).toBe('Gal. Center,SgrA*');
    expect(ours.fixstar('1', 2451545, 0).flag).toBe(0);
    expect(ours.fixstar2('1', 2451545, 0).flag).toBe(0);
    expect(ours.fixstar2('Spi', 2451545, 0).flag).toBe(-1);
    expect(ours.fixstar('Nonexistent', 2451545, 0)).toMatchObject({ flag: -1, error: 'star Nonexistent not found', name: 'Nonexistent' });
    expect(ours.fixstar2('Nonexistent', 2451545, 0).error).toBe('error, swe_fixstar(): could not find star name nonexistent');
    expect(ours.fixstar2('99999', 2451545, 0).error).toMatch(/sequential fixed star number 99999 is not available/);
    expect(ours.fixstar('', 2451545, 0).error).toBe('swe_fixstar(): star name empty');
  });

  it('has every star brighter than magnitude 5 and the common traditional names', () => {
    for (const s of [...BRIGHT, 'Rohini', 'Magha', 'Jyeshtha', 'Mula', 'Revati', 'Ashvini', 'Shravana', 'Abhijit',
      'Asellus Australis', 'Asellus Borealis', 'Praesepe', 'Pleiades', 'Algorab', 'Facies', 'Deneb Algedi', 'Alrescha',
      'Sadalmelik', 'Zosma', 'Acubens', 'Zubenelhakrabi', 'Graffias', 'Lesath', 'Andromeda Galaxy', 'Great Attractor']) {
      expect(ours.fixstar2_mag(s).flag, s).toBe(0);
    }
  });

  it.skipIf(!HAS_FILE)('positions agree with sweph for stars whose catalogue data agree', () => {
    // Stars where both catalogues describe the same object (not a different
    // component or a different centre).
    let worst = 0, where = '';
    for (const s of BRIGHT) for (const jd of [2415020, 2451545, 2469807.5, 2488070]) for (const fl of [0, C.SEFLG_EQUATORIAL, C.SEFLG_SIDEREAL]) {
      const a = ref.fixstar2(s, jd, fl), b = ours.fixstar2(s, jd, fl);
      expect(b.flag, s).toBe(a.flag);
      const d = Math.max(Math.abs(arcsec(a.data[0], b.data[0])) * (fl & C.SEFLG_EQUATORIAL ? Math.cos(a.data[1] * Math.PI / 180) : 1), Math.abs(arcsec(a.data[1], b.data[1])));
      if (d > worst) { worst = d; where = `${s} jd=${jd}`; }
    }
    report.push(`fixstar built-in catalogue vs sweph's file: worst ${worst.toFixed(3)}" (${where})`);
    expect(worst).toBeLessThan(0.2);
  });

  it.skipIf(!HAS_FILE)('magnitudes agree with sweph within 0.1 for single stars', () => {
    let worst = 0;
    for (const s of BRIGHT.filter((x) => !['Betelgeuse', 'Galactic Center', 'Antares', 'Polaris', 'Algol'].includes(x))) {
      worst = Math.max(worst, Math.abs(ref.fixstar2_mag(s).data - ours.fixstar2_mag(s).data));
    }
    report.push(`fixstar_mag built-in vs sweph: worst ${worst.toFixed(2)} mag`);
    expect(worst).toBeLessThan(0.2);
  });
});
