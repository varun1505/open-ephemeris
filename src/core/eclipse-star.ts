/** Fixed stars as occultation targets, using fixstar2 from the horizon module. */

import { fixstar2 } from '../api/horizon.ts';
import { DEG, type Vec3 } from './math.ts';
import { F } from './calc.ts';
import type { Target } from './eclipse-geom.ts';

/** A star target, or the error message sweph would give for the name. */
export function starTarget(name: string): Target | string {
  const flags = F.SWIEPH | F.EQUATORIAL;
  let probe;
  try {
    probe = fixstar2(name, 2451545, flags);
  } catch (e) {
    return (e as Error).message;
  }
  if (probe.flag < 0) return probe.error;
  const dir = (tt: number): Vec3 => {
    const d = fixstar2(name, tt, flags).data;
    const ra = d[0] * DEG, dec = d[1] * DEG;
    return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  };
  return { ipl: -1, star: probe.name, radius: 0, starDir: dir };
}
