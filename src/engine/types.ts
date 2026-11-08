import type { Vec3 } from '../core/math.ts';

/**
 * Bodies an engine can be asked for. Everything else (nodes, apogees, stars,
 * houses, ayanamsas) is computed from these by the core.
 */
export type EngineBody =
  | 'Sun' | 'Moon' | 'Mercury' | 'Venus' | 'Earth' | 'Mars'
  | 'Jupiter' | 'Saturn' | 'Uranus' | 'Neptune' | 'Pluto';

export interface StateVector {
  /** Position in AU. */
  pos: Vec3;
  /** Velocity in AU per day. */
  vel: Vec3;
}

/**
 * The swappable part of open-sweph: a source of geometric positions.
 *
 * All vectors are barycentric, in the ICRF (J2000 mean equator), geometric
 * (no light time, no aberration), at the given TT Julian day. The core applies
 * every correction on top of this.
 */
export interface EphemerisEngine {
  readonly name: string;
  /** Bodies this engine supports. */
  readonly bodies: ReadonlySet<EngineBody>;
  /** Valid TT Julian day range, inclusive. */
  readonly range: readonly [number, number];
  barycentric(body: EngineBody, tt: number): StateVector;
  /**
   * Geocentric Moon. Engines often model the Moon relative to the Earth, so
   * this avoids the round trip through the barycentre.
   */
  geocentricMoon(tt: number): StateVector;
}
