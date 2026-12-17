/**
 * The engine API: choose where planet positions come from.
 *
 * The built-in engine runs inside the WebAssembly core. A custom engine is a
 * JavaScript object; the core calls back into it for every state it needs.
 */

import { call, loadJpl, setHostEngine } from './core.ts';
import type { Vec3 } from './math.ts';

/**
 * Bodies an engine can be asked for. Everything else (nodes, apogees, stars,
 * houses, ayanamsas) is computed from these by the core.
 */
export type EngineBody =
  | 'Sun' | 'Moon' | 'Mercury' | 'Venus' | 'Earth' | 'Mars'
  | 'Jupiter' | 'Saturn' | 'Uranus' | 'Neptune' | 'Pluto';

/**
 * Position and velocity of a body.
 */
export interface StateVector {
  /** Position in AU. */
  pos: Vec3;
  /** Velocity in AU per day. */
  vel: Vec3;
}

/**
 * The swappable part of open-ephemeris: a source of geometric positions.
 *
 * All vectors are in the ICRF (J2000 mean equator), geometric (no light time,
 * no aberration), at the given TT Julian day. The core applies every
 * correction on top of this.
 */
export interface EphemerisEngine {
  /** Short name of the engine. `get_current_file_data().path` reports it. */
  readonly name: string;
  /** Bodies this engine supports. */
  readonly bodies: ReadonlySet<EngineBody>;
  /** Valid TT Julian day range, inclusive. */
  readonly range: readonly [number, number];
  /** Heliocentric state. heliocentric('Sun') is zero. */
  heliocentric(body: EngineBody, tt: number): StateVector;
  /** The Sun relative to the solar system barycentre. Changes slowly; the core interpolates it. */
  sunBarycentric(tt: number): StateVector;
  /** Geocentric Moon. */
  geocentricMoon(tt: number): StateVector;
}

/**
 * What the core sees: an engine plus barycentric states built from it, with caching.
 */
export interface ResolvedEngine extends EphemerisEngine {
  /** State relative to the solar system barycentre, at a TT Julian day. */
  barycentric(body: EngineBody, tt: number): StateVector;
}

const J2000 = 2451545.0;

/** The order of the body numbers the core passes to a custom engine. */
const BODIES: readonly EngineBody[] = [
  'Sun', 'Moon', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto',
];

/** What kind of state to ask the core for. */
const HELIOCENTRIC = 0, SUN_BARYCENTRIC = 1, GEOCENTRIC_MOON = 2, BARYCENTRIC = 3;

/** Ask the core for a state and give it the engine's shape. */
function coreState(fn: string, what: number, body: EngineBody, tt: number): StateVector {
  const s: number[] | null = call(fn, [what, body, tt]);
  if (!s) throw new Error(`open-ephemeris: unknown body ${String(body)}`);
  return { pos: [s[0]!, s[1]!, s[2]!], vel: [s[3]!, s[4]!, s[5]!] };
}

/** Engines made by `createAstronomyEngine`. The core has its own copy of these. */
const builtIn = new WeakSet<object>();

/**
 * Create the default engine, backed by Astronomy Engine.
 *
 * It is already active. Call this only to switch back after `setEngine`.
 * Sun, Moon and Mercury to Pluto. No asteroids. Valid for about 3,000 years either side of AD 2000.
 * @example setEngine(createAstronomyEngine());
 */
export function createAstronomyEngine(): EphemerisEngine {
  const fn = '__default_engine_state';
  const engine: EphemerisEngine = {
    name: 'astronomy-engine',
    bodies: new Set(BODIES),
    range: [J2000 - 365250 * 3, J2000 + 365250 * 3],
    heliocentric: (body, tt) => coreState(fn, HELIOCENTRIC, body, tt),
    sunBarycentric: (tt) => coreState(fn, SUN_BARYCENTRIC, 'Sun', tt),
    geocentricMoon: (tt) => coreState(fn, GEOCENTRIC_MOON, 'Moon', tt),
  };
  builtIn.add(engine);
  return engine;
}

/** Engines made by `createJplEngine`, and the id of their file in the core. */
const jplIds = new WeakMap<object, number>();

/** Frees a JPL file in the core once its engine object is garbage. */
const jplFinalizer = typeof FinalizationRegistry === 'function'
  ? new FinalizationRegistry<number>((id) => {
    try { call('__jpl_free', [id]); } catch { /* the core is gone */ }
  })
  : null;

/**
 * Create an engine from a NASA JPL ephemeris file (DE440, DE440s, DE441 and
 * others, in SPK `.bsp` format).
 *
 * Not part of the sweph API. JPL files are public domain. Download one from
 * https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/
 * (`de440s.bsp`, 32 MB, covers 1849–2150; `de440.bsp`, 114 MB, covers 1550–2650).
 *
 * The file must hold the Sun, the Earth and the Moon. Mars to Pluto are the
 * barycentres of their systems, as in the Swiss Ephemeris. The core keeps a
 * copy of the file in memory.
 * @param file The file's bytes.
 * @example
 * import { readFileSync } from 'node:fs';
 * setEngine(createJplEngine(readFileSync('de440s.bsp')));
 * @example
 * // In a browser or a Worker:
 * const bytes = await (await fetch('/de440s.bsp')).arrayBuffer();
 * setEngine(createJplEngine(bytes));
 */
export function createJplEngine(file: Uint8Array | ArrayBuffer): EphemerisEngine {
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(file);
  const id: number = loadJpl(bytes);
  const info: { name: string; bodies: EngineBody[]; range: [number, number] } = call('__jpl_info', [id]);
  const state = (what: number, body: EngineBody, tt: number): StateVector => {
    const s: number[] | null = call('__jpl_state', [id, what, body, tt]);
    if (!s) throw new Error(`open-ephemeris: unknown body ${String(body)}`);
    return { pos: [s[0]!, s[1]!, s[2]!], vel: [s[3]!, s[4]!, s[5]!] };
  };
  const engine: EphemerisEngine = {
    name: info.name,
    bodies: new Set(info.bodies),
    range: [info.range[0], info.range[1]],
    heliocentric: (body, tt) => state(HELIOCENTRIC, body, tt),
    sunBarycentric: (tt) => state(SUN_BARYCENTRIC, 'Sun', tt),
    geocentricMoon: (tt) => state(GEOCENTRIC_MOON, 'Moon', tt),
  };
  jplIds.set(engine, id);
  jplFinalizer?.register(engine, id);
  return engine;
}

/**
 * The engine all calculations use, wrapped with caches and barycentric states.
 *
 * Not part of the sweph API.
 * @returns The active engine. Its `name` and `range` tell you the source and valid TT dates.
 */
export function getEngine(): ResolvedEngine {
  const info: { name: string; bodies: EngineBody[]; range: [number, number] } = call('__engine_info', []);
  const fn = '__engine_state';
  return {
    name: info.name,
    bodies: new Set(info.bodies),
    range: [info.range[0], info.range[1]],
    heliocentric: (body, tt) => coreState(fn, HELIOCENTRIC, body, tt),
    sunBarycentric: (tt) => coreState(fn, SUN_BARYCENTRIC, 'Sun', tt),
    geocentricMoon: (tt) => coreState(fn, GEOCENTRIC_MOON, 'Moon', tt),
    barycentric: (body, tt) => coreState(fn, BARYCENTRIC, body, tt),
  };
}

/**
 * Replace the source of planet positions. Affects every later call.
 *
 * Not part of the sweph API. The default is Astronomy Engine (`createAstronomyEngine()`).
 * @param engine An object that gives geometric positions; see `EphemerisEngine`.
 * @example
 * setEngine(myEngine);           // use your own data
 * setEngine(createJplEngine(bytes)); // a JPL file, read by the core
 * setEngine(createAstronomyEngine()); // back to the default
 */
export function setEngine(engine: EphemerisEngine): void {
  if (builtIn.has(engine)) {
    call('__set_default_engine', []);
    setHostEngine(null);
    return;
  }
  const jplId = jplIds.get(engine);
  if (jplId !== undefined) {
    // The core reads the file itself: no calls back into JavaScript.
    call('__set_jpl_engine', [jplId]);
    setHostEngine(null);
    return;
  }
  setHostEngine({
    state(what, body, tt) {
      const s = what === SUN_BARYCENTRIC ? engine.sunBarycentric(tt)
        : what === GEOCENTRIC_MOON ? engine.geocentricMoon(tt)
        : engine.heliocentric(BODIES[body]!, tt);
      return [s.pos[0], s.pos[1], s.pos[2], s.vel[0], s.vel[1], s.vel[2]];
    },
  });
  call('__set_host_engine', [engine.name, [...engine.bodies], engine.range[0], engine.range[1]]);
}
