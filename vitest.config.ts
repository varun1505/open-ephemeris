import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// OE_IMPL=wasm runs the same tests against the WebAssembly wrapper in js/src.
// Without it they run against the TypeScript reference in src.
const wasm = process.env.OE_IMPL === 'wasm';
const jsSrc = fileURLToPath(new URL('./js/src/', import.meta.url));

export default defineConfig({
  resolve: wasm ? { alias: [{ find: /^\.\.\/src\//, replacement: jsSrc }] } : {},
  test: { include: ['test/**/*.test.ts'], testTimeout: 60000 },
});
