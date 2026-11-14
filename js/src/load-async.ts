/**
 * Loads the core with a top-level await. Used by the ESM build (Node, Deno,
 * Bun, browsers, bundlers).
 *
 * Browsers do not allow a large module to be compiled synchronously on the
 * main thread, so this build compiles it asynchronously. The module finishes
 * loading before any importer runs, so the API stays synchronous.
 */
import { attach, imports } from './runtime.ts';
import { wasmBytes } from './wasm-bytes.ts';

const { instance } = await WebAssembly.instantiate(wasmBytes() as BufferSource, imports());
attach(instance);
