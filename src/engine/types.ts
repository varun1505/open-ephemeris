import type { Vec3 } from '../core/math.ts';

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
