/**
 * Engine backed by Astronomy Engine (MIT, https://github.com/cosinekitty/astronomy).
 *
 * Pure JavaScript, no data files. Accuracy is about an arcminute or better
 * (VSOP87 truncated series for the planets, a lunar theory for the Moon).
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

// Astronomy Engine's EQJ frame is the J2000 mean equator. The 0.02" frame bias
// to the ICRS is below this engine's accuracy, so it is ignored.
export function createAstronomyEngine(): EphemerisEngine {
  const time = (tt: number) => AE.AstroTime.FromTerrestrialTime(tt - J2000);
  return {
    name: 'astronomy-engine',
    bodies: new Set(Object.keys(BODY) as EngineBody[]),
    // VSOP87 is usable for several millennia; Astronomy Engine documents its
    // Pluto model for years 0 to 4000 but evaluates outside it too.
    range: [J2000 - 365250 * 3, J2000 + 365250 * 3],
    barycentric(body, tt) {
      return toState(AE.BaryState(BODY[body], time(tt)));
    },
    geocentricMoon(tt) {
      return toState(AE.GeoMoonState(time(tt)));
    },
  };
}
