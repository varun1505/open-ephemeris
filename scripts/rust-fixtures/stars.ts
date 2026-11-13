/** Fixtures for crates/open-ephemeris/tests/stars.rs. Run: npx vite-node scripts/rust-fixtures/stars.ts */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { save } from './lib.ts';
import { F } from '../../src/core/calc.ts';
import {
  StarCatalogue, activeCatalogue, parseStarFile, setBuiltinStars, starCalcTT, starMotion, type StarRecord,
} from '../../src/core/stars.ts';
import { loadBuiltinStars } from '../../src/data/stars.ts';
import { state, resetState } from '../../src/state.ts';
import { FILE_TEXT } from './star_file.ts';

setBuiltinStars(loadBuiltinStars);
resetState();
state.ephePath = '';
state.topo = { lon: 73.86, lat: 18.52, alt: 560 };
state.sid = { mode: 1, bits: 0, t0: 0, ayanT0: 0 };

const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: (e as Error).message }; } };
const fields = (r: StarRecord) => [r.ra, r.dec, r.pmra, r.pmdec, r.rv, r.plx, r.mag];
const rec = (r: StarRecord) => ({ name: r.name, nom: r.nom, frame: r.frame, num: fields(r), incomplete: !!r.incomplete });
const motion = (r: StarRecord) => { const m = starMotion(r); return [...m.r0, ...m.v]; };

const fileRecords = parseStarFile(FILE_TEXT);
const fileCat = new StarCatalogue(fileRecords, true);
// The same records with the built-in rules, to test those rules on small data.
const fileAsBuiltin = new StarCatalogue(parseStarFile(FILE_TEXT), false);
const builtinRecords = loadBuiltinStars();
const builtin = new StarCatalogue(builtinRecords, false);

// --- parsing ----------------------------------------------------------------------------
const parseTexts = [
  FILE_TEXT, '', '\n', '\r\n', 'a,b\r', 'a,b\r\n\r\n#x\nc', '   ', 'x'.repeat(3) + ',y,2000,1,2,3,-4,5,6,7,8,9,10,11',
  'A,a,1950,1,2,3,-0,5,6,7,8,9,10,11\nB,b,ICRS,-1,2,3,+0,5,6,7,8,9,10,11,12,13,14,15',
  ' Nb ,﻿nb\u0085,icrs,1 2,2e,e5,-,+,.,-.5e1,1e400,-Infinity,Infinityx,+Infinity',
];
const parse = parseTexts.map((text) => ({ text, out: parseStarFile(text).map(rec) }));

// --- built-in catalogue -----------------------------------------------------------------
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const builtinInfo = {
  count: builtinRecords.length,
  sorted: builtin.sorted.length,
  // Sums over all records, per field: they catch any wrongly read number.
  sums: [0, 1, 2, 3, 4, 5, 6].map((i) => sum(builtinRecords.map((r) => fields(r)[i]!))),
  names: builtinRecords.map((r) => r.name).join('|').length,
  noms: builtinRecords.map((r) => r.nom).join('|').length,
  sample: builtinRecords.flatMap((r, i) => (i % 97 === 0 || i >= builtinRecords.length - 3 ? [{ i, rec: rec(r), motion: motion(r) }] : [])),
  sortedSample: builtin.sorted.flatMap((r, i) => (i % 53 === 0 ? [[i, r.name, r.nom]] : [])),
};

// --- lookups ----------------------------------------------------------------------------
const look = (cat: StarCatalogue, names: string[]) => names.map((name) => {
  const a = cat.lookupV1(name), b = cat.lookupV2(name);
  return {
    name,
    v1: { rec: a.rec ? [a.rec.name, a.rec.nom] : null, error: a.error },
    v2: { rec: b.rec ? [b.rec.name, b.rec.nom] : null, error: b.error },
  };
});
const builtinNames = [
  'Spica', ' spica ', 'SPICA', 'S p i c a', 'Spi', 'spic', 'Spica,', 'Spica,alVir', 'Spica,xx', 'spica , alvir', ',alVir', ', alVir',
  ',alvir', ',al', ',alCen', ',al-1Cen', ',al-2Cen', ',alCru', ',al-Cen', ',al1Cen', ',beCen', ',', ', ', '', ' ', '   ',
  'Rigil Kentaurus', 'rigilkentaurus', 'Rigel Kentaurus', 'Rigil', 'Toliman', 'Revati', 'Abhijit', 'Svati', 'Swati',
  'Great Attractor', 'greatattractor', 'Great', 'Messier 87', 'messier87', 'Messier', 'M87', ',M87', ',M', ',GA', 'Vertex',
  '1', '2', '0', '00', '007', '1677', '1678', '1700', '2000', '99999', '3abc', '12 Spica', '1,alVir', '5.9', '1e3', '-1', '+1',
  '123456789012345678901234567890', '999999999999999999999', '1000000000000000000000', '18446744073709551616', '4294967297',
  'Nosuchstar', 'nosuch,star', 'x', 'Zz', 'a', 'al', 'A', 'Sirius ', 'sirius\t', 'Sirius\n', ' ,alCMa', 'Sirius,,alCMa', ',,alCMa',
  'Algedi', 'Giedi', 'Secunda Giedi', 'Prima', 'South Scale', 'Cor Caroli', 'corcar', 'Ras Algethi', 'Acrux', 'Hadar', 'Agena',
  'Étoile', 'STRASSE', 'spica ', ',al-2Cru', ',al-2', ',al-', ',-', '-', '--', '-1Cen', 'Polaris', 'polaris,alUMi', ',alUMi',
];
const fileNames = [
  'Aldebaran', 'aldebaran', 'ALDE', 'Ald', 'Spica', 'Sirius', 'Old Star', 'oldstar', 'Old', 'Mimosa', ',be-1Cru', ',beCru', ',be',
  'Broken', ',brTst', 'broken,zz', 'Zero Dec', 'Revati', 'revati', ',zePsc', ',zePscA', ',zeP', 'Twin One', 'Twin Two', 'Twin', ',twTst',
  '3C 273', '3C273', ',3C273', '61 Cyg-A', '61', ',61-1Cyg', ',61Cyg', ',61-1', 'Café Star', 'caféstar', 'CAFÉ STAR', ',céTst',
  'Hidden', 'Spaced Name', ' spaced name ', ',spTst', 'OnlyName', 'onlyname', 'Only', ',noName', 'Last Star', ',laTst', 'la',
  '1', '2', '3', '5', '6', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '0', '21', '100', '1x', '7,foo',
  '', ' ', ',', ',zz', 'zz', 'Nosuchstar', 's', 'S', 't', 'o', ',al', ',alTau', ',altau', 'Aldebaran,alTau', 'Aldebaran,zz', 'zz,alTau',
  '99999999999999999999999', '4294967297',
];
const lookups = {
  builtin: look(builtin, builtinNames),
  file: look(fileCat, fileNames),
  fileAsBuiltin: look(fileAsBuiltin, fileNames),
};

// --- motion and positions ---------------------------------------------------------------
const fileMotion = fileRecords.map((r) => ({ nom: r.nom, motion: motion(r) }));
const custom: StarRecord[] = [
  { name: 'P', nom: 'p', frame: 'ICRS', ra: 0, dec: 90, pmra: 100, pmdec: -100, rv: 50, plx: 100, mag: 1 },
  { name: 'Q', nom: 'q', frame: '2000', ra: 359.999, dec: -89.5, pmra: -3000, pmdec: 8000, rv: -300, plx: 0, mag: 1 },
  { name: 'R', nom: 'r', frame: '1950', ra: 180, dec: 0, pmra: 0, pmdec: 0, rv: 0, plx: -5, mag: 1 },
  { name: 'S', nom: 's', frame: 'icrs', ra: 123.456, dec: 45.678, pmra: 1, pmdec: 2, rv: 3, plx: 0.001, mag: 1 },
  { name: 'T', nom: 't', frame: '', ra: 270, dec: -23.4, pmra: 10, pmdec: 10, rv: 1e4, plx: 768, mag: 1 },
];
const customMotion = custom.map((r) => ({ rec: rec(r), motion: motion(r) }));

const S = F.SPEED;
const flagsets = [
  0, S, S | F.SIDEREAL, S | F.EQUATORIAL, S | F.J2000, S | F.NONUT, S | F.TRUEPOS, S | F.NOABERR, S | F.NOGDEFL,
  S | F.TOPOCTR, S | F.EQUATORIAL | F.SIDEREAL, S | F.J2000 | F.SIDEREAL, S | F.MOSEPH, S | F.ICRS | F.J2000,
  S | F.HELCTR, S | F.BARYCTR, S | F.XYZ, S | F.XYZ | F.EQUATORIAL, S | F.RADIANS, F.SPEED3, F.SPEED3 | S, F.SPEED3 | F.EQUATORIAL,
  S | F.JPLEPH | F.MOSEPH, S | F.HELCTR | F.J2000 | F.XYZ, S | F.TOPOCTR | F.EQUATORIAL | F.NONUT, S | F.SIDEREAL | F.XYZ,
  S | F.SIDEREAL | F.RADIANS | F.TOPOCTR, F.XYZ | F.RADIANS | S, S | F.BARYCTR | F.TRUEPOS | F.ICRS | F.J2000 | F.EQUATORIAL,
  F.EQUATORIAL, F.TOPOCTR, F.NOABERR | F.NOGDEFL, 1 << 20,
];
const dates = [2451545, 2433282.4235, 2469807.5 + 0.123, 2378496.5, 2305447.9, 2816787.5, 2451545 - 365250 * 2.5, 2451545 + 365250 * 2.5];
const posStars: Array<[string, StarRecord]> = [
  ...['Spica', 'Sirius', 'Polaris', 'Rigil Kentaurus', 'Great Attractor', 'Vertex', 'Aldebaran', 'Canopus', 'Regulus'].map(
    (n) => ['builtin:' + n, builtin.lookupV1(n).rec!] as [string, StarRecord]),
  ...['alTau', 'alCMa', 'olTst', 'zdTst', '3C273', '61-1Cyg', 'spTst', 'laTst', 'céTst'].map(
    (n) => ['file:' + n, fileRecords.find((r) => r.nom === n)!] as [string, StarRecord]),
];
let k = 0;
const positions = posStars.flatMap(([star, r]) => flagsets.map((fl) => {
  const tt = dates[k++ % dates.length]!;
  return { star, tt, fl, out: tryCall(() => { const x = starCalcTT(r, tt, fl); return { flag: x.flag, error: x.error, data: x.data }; }) };
}));
// A sidereal mode with no ayanamsa makes the shared pipeline throw.
state.sid = { mode: 99, bits: 0, t0: 0, ayanT0: 0 };
const badMode = [S | F.SIDEREAL, S].map((fl) => ({
  fl, out: tryCall(() => { const x = starCalcTT(posStars[0]![1], 2451545, fl); return { flag: x.flag, error: x.error, data: x.data }; }),
}));
state.sid = { mode: 1, bits: 0, t0: 0, ayanT0: 0 };

// --- the user's file through the ephemeris path --------------------------------------------
const dir = mkdtempSync(join(tmpdir(), 'open-ephemeris-rust-fixture-'));
writeFileSync(join(dir, 'sefstars.txt'), Buffer.from(FILE_TEXT, 'latin1'));
state.ephePath = dir + '/';
const viaPath = look(activeCatalogue(), ['Aldebaran', 'Café Star', ',céTst', 'Broken', '3', 'Vega', ',alLyr', 'Twin']);
const viaPathFromFile = activeCatalogue().fromFile;
state.ephePath = '';
rmSync(dir, { recursive: true });

save('stars', {
  fileText: FILE_TEXT, parse, builtin: builtinInfo, lookups, fileMotion, customMotion, positions, badMode, viaPath, viaPathFromFile,
});
