/**
 * Engine backed by Astronomy Engine (MIT, https://github.com/cosinekitty/astronomy).
 *
 * Pure JavaScript, no data files. Accuracy is a few arcseconds for the Sun and
 * Moon and 10-20 arcseconds for the planets (truncated VSOP87).
 */

import * as AE from 'astronomy-engine';
import { J2000, type Vec3 } from '../core/math.ts';
import type { EngineBody, EphemerisEngine, StateVector } from './types.ts';

const BODY: Record<EngineBody, AE.Body> = {
  Sun: AE.Body.Sun,
  Moon: AE.Body.Moon,
  Mercury: AE.Body.Mercury,
  Venus: AE.Body.Venus,
  Earth: AE.Body.Earth,
  Mars: AE.Body.Mars,
  Jupiter: AE.Body.Jupiter,
  Saturn: AE.Body.Saturn,
  Uranus: AE.Body.Uranus,
  Neptune: AE.Body.Neptune,
  Pluto: AE.Body.Pluto,
};

const toState = (s: AE.StateVector): StateVector => ({
  pos: [s.x, s.y, s.z] as Vec3,
  vel: [s.vx, s.vy, s.vz] as Vec3,
});

const ZERO: StateVector = { pos: [0, 0, 0], vel: [0, 0, 0] };

// Astronomy Engine's EQJ frame is the J2000 mean equator. The 0.02" frame bias
// to the ICRS is below this engine's accuracy, so it is ignored.
/**
 * Create the default engine, backed by Astronomy Engine.
 *
 * It is already active. Call this only to switch back after `setEngine`.
 * Sun, Moon and Mercury to Pluto. No asteroids. Valid for about 3,000 years either side of AD 2000.
 * @example setEngine(createAstronomyEngine());
 */
export function createAstronomyEngine(): EphemerisEngine {
  const time = (tt: number) => AE.AstroTime.FromTerrestrialTime(tt - J2000);
  return {
    name: 'astronomy-engine',
    bodies: new Set(Object.keys(BODY) as EngineBody[]),
    range: [J2000 - 365250 * 3, J2000 + 365250 * 3],
    heliocentric(body, tt) {
      if (body === 'Sun') return { pos: [0, 0, 0], vel: [0, 0, 0] };
      return toState(AE.HelioState(BODY[body], time(tt)));
    },
    sunBarycentric(tt) {
      return toState(AE.BaryState(AE.Body.Sun, time(tt)));
    },
    geocentricMoon(tt) {
      return toState(AE.GeoMoonState(time(tt)));
    },
  };
}

export { ZERO as ZERO_STATE };
