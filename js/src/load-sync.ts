/**
 * Loads the core synchronously. Used by the CommonJS build (Node `require`)
 * and by the tests.
 *
 * The build swaps this file for `load-async.ts` (ESM) or `load-workerd.ts`
 * (Cloudflare Workers). See tsup.config.ts.
 */
import { attach, imports } from './runtime.ts';
import { wasmBytes } from './wasm-bytes.ts';

attach(new WebAssembly.Instance(new WebAssembly.Module(wasmBytes() as BufferSource), imports()));
