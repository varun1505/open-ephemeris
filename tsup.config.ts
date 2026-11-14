import { fileURLToPath } from 'node:url';
import { defineConfig, type Options } from 'tsup';

// One source, three bundles. They differ only in how the WebAssembly core is
// loaded: js/src/core.ts imports load-sync.ts, and the plugin below swaps
// that file for another loader.
type Plugin = NonNullable<Options['esbuildPlugins']>[number];

const loader = (file: string): Plugin => ({
  name: 'open-ephemeris-loader',
  setup(build) {
    build.onResolve({ filter: /\/load-sync\.ts$/ }, () => ({
      path: fileURLToPath(new URL(`./js/src/${file}`, import.meta.url)),
    }));
  },
});

const common: Options = { target: 'es2022', sourcemap: false, splitting: false };

export default defineConfig([
  // Node `require`: synchronous load.
  { ...common, entry: { index: 'js/src/index.ts' }, format: 'cjs', dts: true },
  // ESM (Node, Deno, Bun, browsers, bundlers): top-level await.
  { ...common, entry: { index: 'js/src/index.ts' }, format: 'esm', dts: true, esbuildPlugins: [loader('load-async.ts')] },
  // Cloudflare Workers: imports dist/open-ephemeris.wasm as a compiled module.
  {
    ...common,
    entry: { 'index.workerd': 'js/src/index.ts' },
    format: 'esm',
    external: ['./open-ephemeris.wasm'],
    esbuildPlugins: [loader('load-workerd.ts')],
  },
]);
