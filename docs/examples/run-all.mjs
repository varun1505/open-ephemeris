// Runs every example under this folder and saves what it prints to
// output/<folder>/<name>.txt. The docs pages include those output files, so
// the output shown in the docs is always real.
//
//   node docs/examples/run-all.mjs          run all examples
//   node docs/examples/run-all.mjs natal    run only examples whose path contains "natal"
//
// The examples import 'open-ephemeris'. Inside docs/ that name points at the
// repository itself (see docs/package.json), so build the library first:
//   npm run build            (in the repository root)
//   cd docs && npm install

import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outRoot = join(here, 'output');
const filter = process.argv[2] ?? '';

/** All example files, in sorted order, skipping this script and the output folder. */
function collect(dir) {
  const found = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (full !== outRoot && name !== 'node_modules') found.push(...collect(full));
    } else if (name.endsWith('.mjs') && full !== fileURLToPath(import.meta.url)) {
      found.push(full);
    }
  }
  return found;
}

const files = collect(here).filter((f) => relative(here, f).includes(filter));

let failed = 0;
for (const file of files) {
  const rel = relative(here, file);
  try {
    const out = execFileSync(process.execPath, [file], {
      encoding: 'utf8', cwd: dirname(file), stdio: ['ignore', 'pipe', 'pipe'],
    });
    const target = join(outRoot, rel.replace(/\.mjs$/, '.txt'));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, out);
    console.log(`ok    ${rel}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${rel}\n${e.stderr || e.message}`);
  }
}

console.log(`\n${files.length - failed} of ${files.length} examples ran without error.`);
process.exit(failed ? 1 : 0);
