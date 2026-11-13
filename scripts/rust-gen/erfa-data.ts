import { readFileSync, writeFileSync } from 'node:fs';
import { f, HEADER } from './lit.ts';

// The tables are private to erfa.ts, so read them out of the source text.
const src = readFileSync(new URL('../../src/core/erfa.ts', import.meta.url), 'utf8');
function table(name: string): number[][] {
  const m = new RegExp(`const ${name}[^=]*= (\\[[\\s\\S]*?\\n\\]);`).exec(src);
  if (!m) throw new Error(`table ${name} not found`);
  return new Function(`return ${m[1]}`)() as number[][];
}
const rows = (t: number[][]) => t.map((r) => `    [${r.map(f).join(', ')}],`).join('\n');
const decl = (name: string, doc: string) => {
  const t = table(name);
  return `/// ${doc}\npub static ${name}: [[f64; ${t[0]!.length}]; ${t.length}] = [\n${rows(t)}\n];\n`;
};

const out = `${HEADER('erfa-data.ts')}
//! Tables for the routines ported from ERFA. See erfa.rs.

${decl('NUT', "l, l', F, D, Om multipliers; dpsi sin, t*sin, cos; deps cos, t*cos, sin (0.1 microarcsec).")}
${decl('XYPOL', 'Polynomial part of the long-term equator pole.')}
${decl('XYPER', 'Periodic part of the long-term equator pole.')}
${decl('PQPOL', 'Polynomial part of the long-term ecliptic pole.')}
${decl('PQPER', 'Periodic part of the long-term ecliptic pole.')}`;
writeFileSync(new URL('../../crates/open-ephemeris/src/erfa_data.rs', import.meta.url), out);
