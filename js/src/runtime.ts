/**
 * The bridge to the WebAssembly core.
 *
 * Every API function is one call into the core: a function name and a list
 * of arguments go in, one value comes out. Values cross the boundary in a
 * small binary format (see crates/open-ephemeris/src/value.rs).
 */

/** A custom engine's callbacks, as the core calls them. */
export interface HostEngine {
  /** what: 0 heliocentric, 1 Sun barycentric, 2 geocentric Moon. Returns [x, y, z, vx, vy, vz]. */
  state(what: number, body: number, tt: number): ArrayLike<number>;
}

interface Exports {
  memory: WebAssembly.Memory;
  oe_alloc(len: number): number;
  oe_free(ptr: number, len: number): void;
  oe_init(): void;
  oe_call(name: number, nameLen: number, args: number, argsLen: number): bigint;
  oe_jpl_load(ptr: number, len: number): bigint;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

let wasm: Exports | null = null;
let hostEngine: HostEngine | null = null;

interface NodeFs {
  statSync(p: string, o?: { throwIfNoEntry?: boolean }): { mtimeMs: number; isFile(): boolean } | undefined;
  readFileSync(p: string, enc: string): string;
}

/** Node's fs module when running under Node, else null (browsers, workers). */
function nodeFs(): NodeFs | null {
  const proc = (globalThis as { process?: { getBuiltinModule?: (m: string) => unknown } }).process;
  try {
    return (proc?.getBuiltinModule?.('node:fs') as NodeFs | undefined) ?? null;
  } catch {
    return null;
  }
}

function pathAt(ptr: number, len: number): string {
  return dec.decode(new Uint8Array(wasm!.memory.buffer, ptr, len));
}

/** The imports the core needs. */
export function imports(): WebAssembly.Imports {
  return {
    env: {
      // The user's star file (sefstars.txt in the ephemeris path), where there is a file system.
      oe_host_file_mtime(ptr: number, len: number): number {
        const fs = nodeFs();
        if (!fs) return NaN;
        try {
          const st = fs.statSync(pathAt(ptr, len), { throwIfNoEntry: false });
          return st && st.isFile() ? st.mtimeMs : NaN;
        } catch {
          return NaN;
        }
      },
      oe_host_file_read(ptr: number, len: number): bigint {
        const fs = nodeFs();
        if (!fs) return 0n;
        let bytes: Uint8Array;
        try {
          bytes = enc.encode(fs.readFileSync(pathAt(ptr, len), 'latin1'));
        } catch {
          return 0n;
        }
        const out = wasm!.oe_alloc(bytes.length);
        new Uint8Array(wasm!.memory.buffer, out, bytes.length).set(bytes);
        return (BigInt(out) << 32n) | BigInt(bytes.length);
      },
      oe_host_engine(what: number, body: number, tt: number, out: number): void {
        const s = hostEngine ? hostEngine.state(what, body, tt) : [NaN, NaN, NaN, NaN, NaN, NaN];
        const view = new DataView(wasm!.memory.buffer);
        for (let i = 0; i < 6; i++) view.setFloat64(out + i * 8, +s[i]!, true);
      },
    },
  };
}

/** Use an instantiated core. Called once, by the entry module. */
export function attach(instance: WebAssembly.Instance): void {
  wasm = instance.exports as unknown as Exports;
  wasm.oe_init();
}

export function setHostEngine(e: HostEngine | null): void {
  hostEngine = e;
}

// --- writing arguments -------------------------------------------------------

let buf = new Uint8Array(256);
let view = new DataView(buf.buffer);
let pos = 0;

function need(n: number): void {
  if (pos + n <= buf.length) return;
  const next = new Uint8Array(Math.max(buf.length * 2, pos + n));
  next.set(buf);
  buf = next;
  view = new DataView(buf.buffer);
}

function writeString(s: string): void {
  const bytes = enc.encode(s);
  need(4 + bytes.length);
  view.setUint32(pos, bytes.length, true);
  buf.set(bytes, pos + 4);
  pos += 4 + bytes.length;
}

function write(v: unknown): void {
  need(9);
  if (v === null || v === undefined) buf[pos++] = 0;
  else if (v === false) buf[pos++] = 1;
  else if (v === true) buf[pos++] = 2;
  else if (typeof v === 'number') {
    buf[pos++] = 3;
    view.setFloat64(pos, v, true);
    pos += 8;
  } else if (typeof v === 'string') {
    buf[pos++] = 4;
    writeString(v);
  } else if (Array.isArray(v) || ArrayBuffer.isView(v)) {
    const a = v as ArrayLike<unknown>;
    buf[pos++] = 5;
    view.setUint32(pos, a.length, true);
    pos += 4;
    for (let i = 0; i < a.length; i++) write(a[i]);
  } else if (typeof v === 'object') {
    const keys = Object.keys(v);
    buf[pos++] = 6;
    view.setUint32(pos, keys.length, true);
    pos += 4;
    for (const k of keys) {
      writeString(k);
      write((v as Record<string, unknown>)[k]);
    }
  } else {
    // Functions, symbols, bigints: not data the core understands.
    buf[pos++] = 0;
  }
}

// --- reading results -------------------------------------------------------------

let rview: DataView;
let rbytes: Uint8Array;
let rpos = 0;

function readString(): string {
  const n = rview.getUint32(rpos, true);
  rpos += 4;
  const s = dec.decode(rbytes.subarray(rpos, rpos + n));
  rpos += n;
  return s;
}

function read(): unknown {
  const tag = rbytes[rpos++];
  switch (tag) {
    case 0: return null;
    case 1: return false;
    case 2: return true;
    case 3: { const x = rview.getFloat64(rpos, true); rpos += 8; return x; }
    case 4: return readString();
    case 5: {
      const n = rview.getUint32(rpos, true);
      rpos += 4;
      const out = new Array<unknown>(n);
      for (let i = 0; i < n; i++) out[i] = read();
      return out;
    }
    case 6: {
      const n = rview.getUint32(rpos, true);
      rpos += 4;
      const out: Record<string, unknown> = {};
      for (let i = 0; i < n; i++) { const k = readString(); out[k] = read(); }
      return out;
    }
    case 7: {
      const n = rview.getUint32(rpos, true);
      rpos += 4;
      const out = new Array<number>(n);
      for (let i = 0; i < n; i++) { out[i] = rview.getFloat64(rpos, true); rpos += 8; }
      return out;
    }
    default: throw new Error('open-ephemeris: malformed result');
  }
}

const names = new Map<string, Uint8Array>();

/**
 * Call a function of the core. Throws what the core reports as an error
 * (TypeError for invalid arguments, Error otherwise).
 */
export function call(name: string, args: readonly unknown[]): any {
  const w = wasm;
  if (!w) throw new Error('open-ephemeris: the WebAssembly core is not loaded');
  let nameBytes = names.get(name);
  if (!nameBytes) names.set(name, nameBytes = enc.encode(name));
  pos = 0;
  write(args);
  const total = nameBytes.length + pos;
  const ptr = w.oe_alloc(total);
  // A custom engine can call back into JavaScript, but never re-enters call(),
  // so the shared write buffer is safe to reuse.
  new Uint8Array(w.memory.buffer, ptr, total).set(nameBytes);
  new Uint8Array(w.memory.buffer, ptr + nameBytes.length, pos).set(buf.subarray(0, pos));
  let packed: bigint;
  try {
    packed = w.oe_call(ptr, nameBytes.length, ptr + nameBytes.length, pos);
  } finally {
    w.oe_free(ptr, total);
  }
  return unpack(w, packed);
}

/**
 * Load a JPL SPK file into the core. Returns its id. Throws if the file
 * cannot be read.
 */
export function loadJpl(bytes: Uint8Array): number {
  const w = wasm;
  if (!w) throw new Error('open-ephemeris: the WebAssembly core is not loaded');
  const ptr = w.oe_alloc(bytes.length);
  new Uint8Array(w.memory.buffer, ptr, bytes.length).set(bytes);
  // The core takes the buffer over: do not free it here.
  return unpack(w, w.oe_jpl_load(ptr, bytes.length));
}

/** Read and free a result buffer from the core. Throws a reported error. */
function unpack(w: Exports, packed: bigint): any {
  const rptr = Number(packed >> 32n), rlen = Number(packed & 0xffffffffn);
  // The memory may have grown during the call: take the buffer again.
  rbytes = new Uint8Array(w.memory.buffer, rptr, rlen);
  rview = new DataView(w.memory.buffer, rptr, rlen);
  rpos = 1;
  // Read the status byte before the buffer is freed: freeing may overwrite it.
  const failed = rbytes[0] !== 0;
  let value: unknown;
  try {
    value = read();
  } finally {
    w.oe_free(rptr, rlen);
  }
  if (!failed) return value;
  const e = value as { kind: string; message: string };
  throw e.kind === 'type' ? new TypeError(e.message) : new Error(e.message);
}
