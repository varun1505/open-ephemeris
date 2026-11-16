#!/usr/bin/env node
// Checks the npm package the way a user gets it.
//
//   npm run test:bundles
//
// Packs the package (`npm pack`), installs the tarball into an empty project,
// then runs the same calculations in four places and compares the numbers:
//
//   1. Node, `require`                    dist/index.cjs
//   2. Node, `import`                     dist/index.js
//   3. A Cloudflare Worker (workerd)      dist/index.workerd.js + .wasm
//   4. Chrome, `<script type="module">`   dist/index.js
//
// The Worker runs locally with `wrangler dev`. Nothing is deployed and no
// Cloudflare account is needed. Chrome is the installed one, run headless.
// Run `npm run build` first: this script packs whatever is in dist/.

import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BIN = join(ROOT, 'node_modules', '.bin');

if (!existsSync(join(ROOT, 'dist', 'index.workerd.js'))) {
  console.error('dist/ is missing. Run `npm run build` first.');
  process.exit(1);
}

/**
 * The calculations every bundle runs. Plain JavaScript source, pasted into
 * each environment. `eph` is the package's default export.
 */
const PROBE = `
  const jd = eph.julday(2024, 4, 8, 18.3, 1);
  eph.set_sid_mode(1, 0, 0);
  const out = {
    version: eph.version(),
    // The raw function table. With require() the engine functions are on the top level too.
    functions: Object.keys(eph.sweph).filter((k) => typeof eph.sweph[k] === 'function').length,
    sun: eph.calc_ut(jd, 0, 258),
    moonSidereal: eph.calc_ut(jd, 1, 258 | 65536),
    pluto: eph.calc_ut(jd, 9, 258),
    ayanamsa: eph.get_ayanamsa_ut(jd),
    houses: eph.houses(jd, 18.52, 73.86, 'P'),
    spica: eph.fixstar2_ut('Spica', jd, 0),
    eclipse: eph.sol_eclipse_when_glob(jd - 30, 2, 0, false),
    sunrise: eph.rise_trans(jd, 0, null, 2, 1, [73.86, 18.52, 560], 1013.25, 15),
  };
  eph.set_sid_mode(0, 0, 0);
`;

const tmp = mkdtempSync(join(tmpdir(), 'open-ephemeris-bundles-'));
const children = [];
let server;
let browser;

async function main() {
  // --- pack and install ------------------------------------------------------
  execFileSync('npm', ['pack', '--silent', '--pack-destination', tmp], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
  const tarball = readdirSync(tmp).find((f) => f.endsWith('.tgz'));
  const pkgDir = join(tmp, 'node_modules', 'open-ephemeris');
  mkdirSync(pkgDir, { recursive: true });
  execFileSync('tar', ['-xzf', join(tmp, tarball), '-C', pkgDir, '--strip-components=1']);
  writeFileSync(join(tmp, 'package.json'), JSON.stringify({ name: 'bundle-check', private: true, type: 'module' }));
  console.log(`packed ${tarball}: ${readdirSync(join(pkgDir, 'dist')).join(', ')}`);

  const results = {};

  // --- 1. Node require -------------------------------------------------------
  writeFileSync(join(tmp, 'node-cjs.cjs'),
    `const eph = require('open-ephemeris');\n${PROBE}\nprocess.stdout.write(JSON.stringify(out));\n`);
  results['node require'] = JSON.parse(execFileSync(process.execPath, ['node-cjs.cjs'], { cwd: tmp, encoding: 'utf8' }));

  // --- 2. Node import --------------------------------------------------------
  writeFileSync(join(tmp, 'node-esm.mjs'),
    `import eph, { calc_ut } from 'open-ephemeris';\nif (calc_ut !== eph.calc_ut) throw new Error('named export differs from the default export');\n${PROBE}\nprocess.stdout.write(JSON.stringify(out));\n`);
  results['node import'] = JSON.parse(execFileSync(process.execPath, ['node-esm.mjs'], { cwd: tmp, encoding: 'utf8' }));

  // --- 3. Cloudflare Worker --------------------------------------------------
  writeFileSync(join(tmp, 'worker.js'),
    `import eph from 'open-ephemeris';\nexport default {\n  fetch() {\n${PROBE}\n    return Response.json(out);\n  },\n};\n`);
  writeFileSync(join(tmp, 'wrangler.jsonc'),
    JSON.stringify({ name: 'bundle-check', main: 'worker.js', compatibility_date: '2026-01-01' }, null, 2));
  // The bundle wrangler would upload. It must hold the .wasm file as a module.
  execFileSync(join(BIN, 'wrangler'), ['deploy', '--dry-run', '--outdir', 'worker-out'], {
    cwd: tmp, env: wranglerEnv(), stdio: ['ignore', 'pipe', 'pipe'],
  });
  const uploaded = readdirSync(join(tmp, 'worker-out'));
  if (!uploaded.some((f) => f.endsWith('.wasm'))) throw new Error(`Worker bundle has no .wasm module: ${uploaded.join(', ')}`);
  if (readFileSync(join(tmp, 'worker-out', 'worker.js'), 'utf8').includes('WASM_BASE64')) {
    throw new Error('Worker bundle holds the base64 core: wrangler did not pick dist/index.workerd.js');
  }
  const workerPort = await freePort();
  const wrangler = spawn(join(BIN, 'wrangler'), ['dev', '--ip', '127.0.0.1', '--port', String(workerPort), '--inspector-port', '0'], {
    cwd: tmp, env: wranglerEnv(), stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(wrangler);
  let wranglerLog = '';
  wrangler.stdout.on('data', (d) => { wranglerLog += d; });
  wrangler.stderr.on('data', (d) => { wranglerLog += d; });
  results['cloudflare worker'] = await poll(async () => {
    if (wrangler.exitCode !== null) throw new Error(`wrangler dev stopped:\n${wranglerLog}`);
    const res = await fetch(`http://127.0.0.1:${workerPort}/`);
    if (!res.ok) throw new Error(`Worker answered ${res.status}:\n${await res.text()}\n${wranglerLog}`);
    return res.json();
  }, 60000, () => wranglerLog);
  wrangler.kill();

  // --- 4. Chrome -------------------------------------------------------------
  writeFileSync(join(tmp, 'index.html'), `<!doctype html><meta charset="utf-8"><title>bundle check</title>
<script type="module">
  try {
    const { default: eph } = await import('/node_modules/open-ephemeris/dist/index.js');
${PROBE}
    window.__result = out;
  } catch (e) {
    window.__error = String(e && e.stack || e);
  }
</script>`);
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' };
  server = createServer((req, res) => {
    const file = join(tmp, normalize(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(tmp) || !existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  const pagePort = await new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server.address().port)));
  const { chromium } = await import('playwright-core');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.goto(`http://127.0.0.1:${pagePort}/index.html`);
  await page.waitForFunction('window.__result || window.__error', null, { timeout: 30000 }).catch(() => {});
  const error = await page.evaluate('window.__error');
  if (error || pageErrors.length) throw new Error(`Chrome: ${error ?? pageErrors.join('\n')}`);
  results[`chrome ${browser.version()}`] = await page.evaluate('window.__result');
  if (!results[`chrome ${browser.version()}`]) throw new Error('Chrome: the page gave no result in 30 s');

  // --- compare ---------------------------------------------------------------
  const [first, ...rest] = Object.keys(results);
  const want = results[first];
  if (want.sun.flag < 0 || want.functions < 100 || want.eclipse.flag < 0 || want.spica.flag < 0) {
    throw new Error(`${first}: unexpected result ${JSON.stringify(want).slice(0, 400)}`);
  }
  let failed = false;
  console.log(`ok    ${first}: ${want.version}, ${want.functions} functions, Sun at ${want.sun.data[0].toFixed(6)} deg`);
  for (const name of rest) {
    const same = isDeepStrictEqual(results[name], want);
    failed ||= !same;
    console.log(`${same ? 'ok  ' : 'FAIL'}  ${name}${same ? ': same numbers' : ''}`);
    if (!same) for (const key of Object.keys(want)) {
      if (!isDeepStrictEqual(results[name][key], want[key])) {
        console.log(`        ${key}: ${JSON.stringify(results[name][key])}\n        want: ${JSON.stringify(want[key])}`);
      }
    }
  }
  if (failed) throw new Error('the bundles disagree');
}

function wranglerEnv() {
  return { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' };
}

function freePort() {
  return new Promise((ok) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
}

/** Calls `fn` until it stops failing with a connection error, or the time is up. */
async function poll(fn, ms, log) {
  const end = Date.now() + ms;
  for (;;) {
    try { return await fn(); } catch (e) {
      const refused = e?.cause?.code === 'ECONNREFUSED' || e?.cause?.code === 'ECONNRESET';
      if (!refused) throw e;
      if (Date.now() > end) throw new Error(`no answer in ${ms / 1000} s:\n${log()}`);
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

let code = 0;
try {
  await main();
} catch (e) {
  console.error(`\n${e.message}`);
  code = 1;
} finally {
  for (const c of children) c.kill();
  await browser?.close();
  server?.close();
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(code);
