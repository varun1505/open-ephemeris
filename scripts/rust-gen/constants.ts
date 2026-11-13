import { writeFileSync } from 'node:fs';
import { constants } from '../../src/constants.ts';
import { f, s, HEADER } from './lit.ts';

/** Real-valued by nature, even when the value happens to be a whole number (SE_TIDAL_26, SE_TIDAL_AUTOMATIC). */
const REAL = /^SE_(TIDAL|DELTAT|AUNIT)_/;

type Kind = 'Int' | 'Float' | 'Str';
function kind(name: string, v: number | string): Kind {
  if (typeof v === 'string') return 'Str';
  if (REAL.test(name)) return 'Float';
  // An integer too large for i32 becomes a float.
  return Number.isInteger(v) && v >= -2147483648 && v <= 2147483647 ? 'Int' : 'Float';
}

const entries = Object.entries(constants) as [string, number | string][];
const decl = entries.map(([name, v]) => {
  const k = kind(name, v);
  if (k === 'Str') return `pub const ${name}: &str = ${s(v as string)};`;
  if (k === 'Int') return `pub const ${name}: i32 = ${v};`;
  return `pub const ${name}: f64 = ${f(v as number)};`;
});
const table = entries.map(([name, v]) => `    (${s(name)}, ConstValue::${kind(name, v)}(${name})),`);

const out = `${HEADER('constants.ts')}
//! Numeric constants of the Swiss Ephemeris public API (names and values only).
//!
//! One \`pub const\` per name, plus the table \`ALL\` with every name and value
//! in the same order, for bindings to other languages.

/// The value of one constant.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum ConstValue {
    Int(i32),
    Float(f64),
    Str(&'static str),
}

${decl.join('\n')}

/// Every constant, in the order of the TypeScript \`constants\` object.
pub static ALL: &[(&str, ConstValue)] = &[
${table.join('\n')}
];
`;
writeFileSync(new URL('../../crates/open-ephemeris/src/constants.rs', import.meta.url), out);
console.log(`constants.rs: ${entries.length} entries`);
