/**
 * Writes crates/open-ephemeris/src/engine/astronomy/data.rs: the data tables
 * of Astronomy Engine that the Rust port needs. The package does not export
 * them, so they are cut out of node_modules/astronomy-engine/astronomy.js.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { f, HEADER } from './lit.ts';

const src = readFileSync(new URL('../../node_modules/astronomy-engine/astronomy.js', import.meta.url), 'utf8');
const version = JSON.parse(readFileSync(new URL('../../node_modules/astronomy-engine/package.json', import.meta.url), 'utf8')).version;

/** The literal that follows `const <name> = `, up to the closing bracket at the start of a line. */
function literal(name: string, close: string): unknown {
  const start = src.indexOf(`\nconst ${name} = `);
  if (start < 0) throw new Error(`${name} not found`);
  const from = start + `\nconst ${name} = `.length;
  const end = src.indexOf(`\n${close};\n`, from);
  if (end < 0) throw new Error(`end of ${name} not found`);
  return (0, eval)(`(${src.slice(from, end + 1 + close.length)})`);
}

type Term = [number, number, number];
const vsop = literal('vsop', '}') as Record<string, Term[][][]>;
const pluto = literal('PlutoStateTable', ']') as [number, Term, Term][];

const BODIES = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const COORDS = ['LON', 'LAT', 'RAD'];
if (Object.keys(vsop).join() !== BODIES.join()) throw new Error('unexpected vsop bodies: ' + Object.keys(vsop));
if (pluto.length !== 51) throw new Error('unexpected Pluto table length');

let nTerms = 0;
const vsopOut: string[] = [];
for (const body of BODIES) {
  const model = vsop[body];
  if (model.length !== 3) throw new Error(`${body}: expected 3 coordinates`);
  model.forEach((formula, c) => {
    const series = formula.map((terms) => {
      for (const t of terms) if (t.length !== 3 || !t.every(Number.isFinite)) throw new Error(`${body}: bad term`);
      nTerms += terms.length;
      return `    &[\n${terms.map((t) => `        [${t.map(f).join(', ')}],`).join('\n')}\n    ],`;
    });
    vsopOut.push(`pub static VSOP_${body.toUpperCase()}_${COORDS[c]}: &[&[[f64; 3]]] = &[\n${series.join('\n')}\n];`);
  });
}

// The Moon series is written as calls in CalcMoon, not as a table.
const num = (s: string): number => {
  const x = Number(s);
  if (!Number.isFinite(x)) throw new Error(`bad number ${s}`);
  return x;
};
const moonStart = src.indexOf('\nfunction CalcMoon(time) {');
const moonEnd = src.indexOf('\n}\n', moonStart);
const moonSrc = src.slice(moonStart, moonEnd);
const addSol = [...moonSrc.matchAll(/^ {4}AddSol\(([^)]*)\);$/gm)].map((m) => m[1].split(',').map(num));
const addN = [...moonSrc.matchAll(/^ {4}N \+= ADDN\(([^)]*)\);$/gm)].map((m) => m[1].split(',').map(num));
if (addSol.length !== (moonSrc.match(/AddSol\(/g)!.length - 1)) throw new Error('missed an AddSol call');
if (addN.length !== (moonSrc.match(/ADDN\(/g)!.length - 1)) throw new Error('missed an ADDN call');
if (addSol.some((r) => r.length !== 8) || addN.some((r) => r.length !== 5)) throw new Error('bad Moon term');
const ints = (xs: number[]) => {
  if (!xs.every(Number.isInteger)) throw new Error('multiplier is not an integer');
  return xs.map((x) => String(x)).join(', ');
};

const out = `${HEADER('astronomy-engine.ts')}
//! Data tables of Astronomy Engine ${version} (https://github.com/cosinekitty/astronomy),
//! MIT License, Copyright (c) 2019-2023 Don Cross <cosinekitty@gmail.com>.
//! Cut out of node_modules/astronomy-engine/astronomy.js. See ../astronomy.rs for the full notice.

// Truncated VSOP87 series: ${nTerms} terms. One table per planet and coordinate
// (ecliptic longitude, latitude, radius). Each table is a list of series, one
// per power of t; each term is [amplitude, phase, frequency].

${vsopOut.join('\n\n')}

/// Pluto states [tt, x, y, z, vx, vy, vz] every 29200 days:
/// heliocentric position (AU) and velocity (AU/day), J2000 mean equator.
pub static PLUTO_STATE_TABLE: [[f64; 7]; ${pluto.length}] = [
${pluto.map(([tt, r, v]) => `    [${[tt, ...r, ...v].map(f).join(', ')}],`).join('\n')}
];

/// Solar perturbation terms of the Moon, the \`AddSol\` calls of \`CalcMoon\`:
/// (coeffl, coeffs, coeffg, coeffp, [p, q, r, s]).
pub static MOON_ADDSOL: [(f64, f64, f64, f64, [i32; 4]); ${addSol.length}] = [
${addSol.map((r) => `    (${r.slice(0, 4).map(f).join(', ')}, [${ints(r.slice(4))}]),`).join('\n')}
];

/// Latitude terms of the Moon, the \`ADDN\` calls of \`CalcMoon\`: (coeffn, [p, q, r, s]).
pub static MOON_ADDN: [(f64, [i32; 4]); ${addN.length}] = [
${addN.map((r) => `    (${f(r[0])}, [${ints(r.slice(1))}]),`).join('\n')}
];
`;
writeFileSync(new URL('../../crates/open-ephemeris/src/engine/astronomy/data.rs', import.meta.url), out);
console.log(`vsop terms ${nTerms}, pluto ${pluto.length}, addSol ${addSol.length}, addN ${addN.length}`);
