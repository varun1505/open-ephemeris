/**
 * Reference implementation for comparison tests: the real sweph package
 * (AGPL, dev dependency only, never shipped), loaded with the Swiss
 * Ephemeris data files in test/ephe/ when present.
 */
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as ours from '../src/index.ts';

const require = createRequire(import.meta.url);
export const ref = require('sweph') as typeof import('sweph');
export const C = ref.constants;

const ephe = fileURLToPath(new URL('./ephe/', import.meta.url));
/** True when the reference uses the Swiss Ephemeris files rather than Moshier. */
export const HAS_SE_FILES = existsSync(ephe + 'sepl_18.se1');
if (HAS_SE_FILES) ref.set_ephe_path(ephe);

export { ours };

/** Signed difference of two angles in arcseconds, folded to [-648000, 648000). */
export function arcsec(a: number, b: number): number {
  let d = (a - b) % 360;
  if (d >= 180) d -= 360;
  if (d < -180) d += 360;
  return d * 3600;
}

/** Julian days (UT) spread over [y0, y1], deterministic. */
export function sampleJd(n: number, y0 = 1900, y1 = 2100): number[] {
  const a = ref.julday(y0, 1, 1, 0, 1), b = ref.julday(y1, 1, 1, 0, 1);
  const out: number[] = [];
  // Golden-ratio stepping covers the range without aliasing with the Moon or Sun.
  for (let i = 0; i < n; i++) out.push(a + (b - a) * ((i * 0.6180339887498949) % 1));
  return out;
}

/** Run the same setter on both libraries. */
export function both<K extends keyof typeof ref & keyof typeof ours>(name: K, ...args: unknown[]): void {
  (ref[name] as (...a: unknown[]) => unknown)(...args);
  (ours[name] as (...a: unknown[]) => unknown)(...args);
}
