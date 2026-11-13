/** Helpers for the scripts that write fixtures for the Rust tests. */
import { writeFileSync } from 'node:fs';

/** JSON has no NaN or infinities: write them as strings. */
function replacer(_k: string, v: unknown): unknown {
  if (typeof v === 'number' && !Number.isFinite(v)) return Number.isNaN(v) ? 'NaN' : v > 0 ? 'Infinity' : '-Infinity';
  return v;
}

/** Write crates/open-ephemeris/tests/fixtures/<name>.json. */
export function save(name: string, data: unknown): void {
  const url = new URL(`../../crates/open-ephemeris/tests/fixtures/${name}.json`, import.meta.url);
  const text = JSON.stringify(data, replacer);
  writeFileSync(url, text + '\n');
  console.log(`${name}.json: ${(text.length / 1024).toFixed(0)} KB`);
}

/** n values spread over [a, b] by golden-ratio stepping (deterministic, no aliasing). */
export function spread(n: number, a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(a + (b - a) * ((i * 0.6180339887498949) % 1));
  return out;
}
