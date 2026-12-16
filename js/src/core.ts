/**
 * The WebAssembly core. Import `call` from here.
 *
 * Importing this file loads the core. How it is loaded depends on the build:
 * see `load-sync.ts`.
 */
import './load-sync.ts';

export { call, loadJpl, setHostEngine } from './runtime.ts';
