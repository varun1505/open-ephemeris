import * as AE from 'astronomy-engine';
import { createAstronomyEngine } from './astronomy-engine.ts';
import type { EphemerisEngine } from './types.ts';
import { deltat } from '../core/time.ts';
import { J2000 } from '../core/math.ts';

export type { EphemerisEngine, EngineBody, StateVector } from './types.ts';
export { createAstronomyEngine } from './astronomy-engine.ts';

// Astronomy Engine converts UT to TT internally (for sidereal time and
// observers). Make it use the same Delta T as the rest of the library.
AE.SetDeltaTFunction((ut: number) => deltat(ut + J2000) * 86400);

let current: EphemerisEngine = createAstronomyEngine();

/** The engine all calculations use. */
export function getEngine(): EphemerisEngine {
  return current;
}

/** Swap the position source. Affects every later call. */
export function setEngine(engine: EphemerisEngine): void {
  current = engine;
}
