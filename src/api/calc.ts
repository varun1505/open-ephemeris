/** Body positions. */

import { calcPctrSafe, calcSafe, type CalcResult } from '../core/calc.ts';
import { utToTt } from '../core/time.ts';

export type { CalcResult as Calc } from '../core/calc.ts';

export function calc(tjd_et: number, ipl: number, iflag: number): CalcResult {
  return calcSafe(tjd_et, ipl, iflag);
}

export function calc_ut(tjd_ut: number, ipl: number, iflag: number): CalcResult {
  return calcSafe(utToTt(tjd_ut), ipl, iflag);
}

export function calc_pctr(tjd_et: number, ipl: number, iplctr: number, iflag: number): CalcResult {
  return calcPctrSafe(tjd_et, ipl, iplctr, iflag);
}

const NAMES: Record<number, string> = {
  0: 'Sun', 1: 'Moon', 2: 'Mercury', 3: 'Venus', 4: 'Mars', 5: 'Jupiter', 6: 'Saturn', 7: 'Uranus',
  8: 'Neptune', 9: 'Pluto', 10: 'mean Node', 11: 'true Node', 12: 'mean Apogee', 13: 'osc. Apogee',
  14: 'Earth', 15: 'Chiron', 16: 'Pholus', 17: 'Ceres', 18: 'Pallas', 19: 'Juno', 20: 'Vesta',
  21: 'intp. Apogee', 22: 'intp. Perigee',
  40: 'Cupido', 41: 'Hades', 42: 'Zeus', 43: 'Kronos', 44: 'Apollon', 45: 'Admetos', 46: 'Vulkanus',
  47: 'Poseidon', 48: 'Isis-Transpluto', 49: 'Nibiru', 50: 'Harrington', 51: 'Leverrier', 52: 'Adams',
  53: 'Lowell', 54: 'Pickering',
};

export function get_planet_name(ipl: number): string {
  if (NAMES[ipl] !== undefined) return NAMES[ipl]!;
  if (ipl >= 10000) return `${ipl - 10000}: not found (asteroid)`;
  if (ipl < 0) return String(ipl);
  return 'name not found';
}
