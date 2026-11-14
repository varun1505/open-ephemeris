/** A .wasm file imported as a compiled module (Cloudflare Workers). */
declare module '*.wasm' {
  const module: WebAssembly.Module;
  export default module;
}
