import * as AE from 'astronomy-engine';
import { createAstronomyEngine } from './astronomy-engine.ts';
import type { EngineBody, EphemerisEngine, ResolvedEngine, StateVector } from './types.ts';
import { add, type Vec3 } from '../core/math.ts';
import { memo } from '../core/memo.ts';
import { deltat } from '../core/time.ts';
import { J2000 } from '../core/math.ts';

export type { EphemerisEngine, EngineBody, ResolvedEngine, StateVector } from './types.ts';
export { createAstronomyEngine } from './astronomy-engine.ts';

// Astronomy Engine converts UT to TT internally (for sidereal time and
// observers). Make it use the same Delta T as the rest of the library.
AE.SetDeltaTFunction((ut: number) => deltat(ut + J2000) * 86400);

/** Spacing of the grid the Sun's barycentric offset is interpolated on, days. */
const SUN_GRID = 0.5;

/**
 * Wrap an engine with small caches and barycentric states. One calculation
 * asks for the same Earth and Sun states several times (observer, light
 * deflection, ayanamsa), and the Sun's barycentric offset changes slowly
 * enough to interpolate linearly on a half-day grid (error below 1e-9 AU).
 */
function resolve(engine: EphemerisEngine): ResolvedEngine {
  const helio = new Map<EngineBody, (tt: number) => StateVector>();
  const helioOf = (body: EngineBody) => {
    let f = helio.get(body);
    if (!f) { f = memo(24, (t: number) => engine.heliocentric(body, t)); helio.set(body, f); }
    return f;
  };
  const sunNode = memo(8, (k: number) => engine.sunBarycentric(k * SUN_GRID));
  const sunBary = (tt: number): StateVector => {
    const x = tt / SUN_GRID;
    const k = Math.floor(x);
    const f = x - k;
    const a = sunNode(k), b = sunNode(k + 1);
    const lerp = (u: Vec3, v: Vec3): Vec3 => [u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f, u[2] + (v[2] - u[2]) * f];
    return { pos: lerp(a.pos, b.pos), vel: lerp(a.vel, b.vel) };
  };
  const moon = memo(24, (tt: number) => engine.geocentricMoon(tt));
  return {
    name: engine.name,
    bodies: engine.bodies,
    range: engine.range,
    heliocentric: (body, tt) => helioOf(body)(tt),
    sunBarycentric: sunBary,
    geocentricMoon: moon,
    barycentric(body, tt) {
      const s = sunBary(tt);
      if (body === 'Sun') return s;
      const h = helioOf(body)(tt);
      return { pos: add(h.pos, s.pos), vel: add(h.vel, s.vel) };
    },
  };
}

let raw: EphemerisEngine = createAstronomyEngine();
let current: ResolvedEngine = resolve(raw);

/**
 * The engine all calculations use, wrapped with caches and barycentric states.
 *
 * Not part of the sweph API.
 * @returns The active engine. Its `name` and `range` tell you the source and valid TT dates.
 */
export function getEngine(): ResolvedEngine {
  return current;
}

/**
 * Replace the source of planet positions. Affects every later call.
 *
 * Not part of the sweph API. The default is Astronomy Engine (`createAstronomyEngine()`).
 * @param engine An object that gives geometric positions; see `EphemerisEngine`.
 * @example
 * setEngine(myEngine);           // use your own data
 * setEngine(createAstronomyEngine()); // back to the default
 */
export function setEngine(engine: EphemerisEngine): void {
  raw = engine;
  current = resolve(engine);
}
