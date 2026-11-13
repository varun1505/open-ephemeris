/** Loads the WebAssembly core. Import this before calling `call`. */
import { WASM_BASE64 } from './wasm-data.ts';
import { attach, imports } from './runtime.ts';

function decode(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

attach(new WebAssembly.Instance(new WebAssembly.Module(decode(WASM_BASE64) as BufferSource), imports()));

export { call, setHostEngine } from './runtime.ts';
