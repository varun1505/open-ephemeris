/**
 * Test-only engine that takes geometric positions from the real sweph, so
 * algorithm differences can be told apart from ephemeris differences.
 */
import { ref, C } from './eclipse-ref.ts';
import type { EphemerisEngine, EngineBody, StateVector } from '../src/engine/index.ts';
import type { Vec3 } from '../src/core/math.ts';

const IPL: Record<EngineBody, number> = {
  Sun: 0, Moon: 1, Mercury: 2, Venus: 3, Earth: 14, Mars: 4, Jupiter: 5, Saturn: 6, Uranus: 7, Neptune: 8, Pluto: 9,
};
const FL = C.SEFLG_SWIEPH | C.SEFLG_XYZ | C.SEFLG_J2000 | C.SEFLG_ICRS | C.SEFLG_TRUEPOS | C.SEFLG_EQUATORIAL | C.SEFLG_SPEED;

function st(tt: number, ipl: number, extra: number): StateVector {
  const d = ref.calc(tt, ipl, FL | extra).data;
  return { pos: [d[0], d[1], d[2]] as Vec3, vel: [d[3], d[4], d[5]] as Vec3 };
}

export function swephEngine(): EphemerisEngine {
  return {
    name: 'sweph-test',
    bodies: new Set(Object.keys(IPL) as EngineBody[]),
    range: [2378496.5, 2597641.5],
    heliocentric(body, tt) {
      if (body === 'Sun') return { pos: [0, 0, 0], vel: [0, 0, 0] };
      // Heliocentric Earth is minus the geometric geocentric Sun.
      if (body === 'Earth') {
        const s = st(tt, 0, 0);
        return { pos: s.pos.map((x) => -x) as Vec3, vel: s.vel.map((x) => -x) as Vec3 };
      }
      return st(tt, IPL[body], C.SEFLG_HELCTR);
    },
    sunBarycentric(tt) { return st(tt, 0, C.SEFLG_BARYCTR); },
    geocentricMoon(tt) { return st(tt, 1, 0); },
  };
}
