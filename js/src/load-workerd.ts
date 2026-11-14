/**
 * Loads the core on Cloudflare Workers.
 *
 * Workers cannot compile WebAssembly from bytes at run time. They import the
 * .wasm file as an already compiled module instead.
 */
import wasmModule from './open-ephemeris.wasm';
import { attach, imports } from './runtime.ts';

attach(new WebAssembly.Instance(wasmModule, imports()));
