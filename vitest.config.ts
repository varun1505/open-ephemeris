import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The tests import ../src/. By default that is redirected to js/src, the
// WebAssembly wrapper that is published. OE_IMPL=ts runs them against the
// TypeScript reference in src instead.
const wasm = process.env.OE_IMPL !== 'ts';
const jsSrc = fileURLToPath(new URL('./js/src/', import.meta.url));

export default defineConfig({
  resolve: wasm ? { alias: [{ find: /^\.\.\/src\//, replacement: jsSrc }] } : {},
  test: { include: ['test/**/*.test.ts'], testTimeout: 60000 },
});
