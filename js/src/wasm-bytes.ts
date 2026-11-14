/** The WebAssembly core as bytes, decoded from the base64 text in the bundle. */
import { WASM_BASE64 } from './wasm-data.ts';

export function wasmBytes(): Uint8Array {
  const bin = atob(WASM_BASE64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
