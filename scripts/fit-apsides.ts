/**
 * Dev-only: fit periodic series for the interpolated lunar apogee and perigee
 * (bodies 21 and 22) against the reference library, as a black box.
 * Writes src/core/apsides-data.ts. Run: bun scripts/fit-apsides.ts
 */
import { ref, C, arcsec } from '../test/ref.ts';
import { writeFileSync } from 'node:fs';

const DEG = Math.PI / 180;
export function lunarArgs(tt: number) {
  const T = (tt - 2451545) / 36525;
  return {
    D: (297.8501921 + 445267.1114034 * T) * DEG, M: (357.5291092 + 35999.0502909 * T) * DEG,
    Mp: (134.9633964 + 477198.8675055 * T) * DEG, F: (93.272095 + 483202.0175233 * T) * DEG,
  };
}
function basis(kmax: number): number[][] {
  const out: number[][] = []; const seen = new Set<string>();
  for (let k = 0; k <= kmax; k++) for (const m of [-2, -1, 0, 1, 2]) for (const j of [-1, 0, 1]) for (const q of [-1, 0, 1]) {
    const d = k, mp = -k - 2 * j + q, f = 2 * j;
    if (k === 0 && m === 0 && j === 0 && q === 0) continue;
    if (Math.abs(m) + Math.abs(j) + Math.abs(q) > 2) continue;
    const key = [d, m, mp, f].join(); if (seen.has(key)) continue; seen.add(key); out.push([d, m, mp, f]);
  }
  return out;
}
/** Normal matrix shared by the three fits (same design matrix). */
function normal(rows: Float64Array[]): Float64Array[] {
  const n = rows[0]!.length; const A = Array.from({ length: n }, () => new Float64Array(n));
  for (const r of rows) for (let a = 0; a < n; a++) { const ra = r[a]!; const Aa = A[a]!; for (let b = a; b < n; b++) Aa[b] += ra * r[b]!; }
  for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) A[a]![b] = A[b]![a]!;
  return A;
}
/** Latitude basis: odd multiples of F (the Moon's argument of latitude). */
function latBasis(): number[][] {
  const out: number[][] = [];
  for (const f of [-3, -1, 1, 3]) for (let d = -6; d <= 6; d++) for (const m of [-1, 0, 1]) for (const mp of [-3, -2, -1, 0, 1, 2, 3]) {
    if (f < 0 && (d < 0 || (d === 0 && (m < 0 || (m === 0 && mp < 0))))) continue;
    out.push([d, m, mp, f]);
  }
  return out;
}
function design(tt: number, combos: number[][]): Float64Array {
  const { D, M, Mp, F } = lunarArgs(tt); const r = new Float64Array(1 + 2 * combos.length); r[0] = 1;
  combos.forEach(([d, mm, mp, f], i) => { const x = d! * D + mm! * M + mp! * Mp + f! * F; r[1 + 2 * i] = Math.sin(x); r[2 + 2 * i] = Math.cos(x); });
  return r;
}
function solve(rows: Float64Array[], y: number[], A0: Float64Array[]): Float64Array {
  const n = rows[0]!.length; const A = A0.map((r) => Float64Array.from(r)); const B = new Float64Array(n);
  for (let i = 0; i < rows.length; i++) { const r = rows[i]!; for (let a = 0; a < n; a++) B[a] += r[a]! * y[i]!; }
  for (let i = 0; i < n; i++) A[i]![i] += 1e-6;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const f = A[j]![i]! / A[i]![i]!; if (!f) continue; for (let k = i; k < n; k++) A[j]![k] -= f * A[i]![k]!; B[j] -= f * B[i]!; }
  const c = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let v = B[i]!; for (let k = i + 1; k < n; k++) v -= A[i]![k]! * c[k]!; c[i] = v / A[i]![i]!; }
  return c;
}
const FL = C.SEFLG_NONUT | C.SEFLG_TRUEPOS;
// Dense sampling: the highest harmonics have periods near 10 days.
const tts: number[] = []; for (let tt = 2378496.5; tt < 2597641.5; tt += 3.1) tts.push(tt + 0.37);
type Series = { args: number[][]; coef: number[][] };
const result: Record<string, { lon: Series; lat: Series; dist: Series }> = {};
function prune(combos: number[][], c: Float64Array, thr: number, digits: number): Series {
  const args: number[][] = [], coef: number[][] = [[+c[0]!.toFixed(digits), 0]];
  combos.forEach((cb, i) => { if (Math.hypot(c[1 + 2 * i]!, c[2 + 2 * i]!) > thr) { args.push(cb); coef.push([+c[1 + 2 * i]!.toFixed(digits), +c[2 + 2 * i]!.toFixed(digits)]); } });
  return { args, coef };
}
const latCombos = latBasis();
const latRows = tts.map((tt) => design(tt, latCombos));
const latA = normal(latRows);
for (const [body, kmax] of [[21, 16], [22, 40]] as const) {
  const combos = basis(kmax);
  const rows = tts.map((tt) => design(tt, combos));
  const yl: number[] = [], yb: number[] = [], yr: number[] = [];
  for (const tt of tts) {
    const a = ref.calc(tt, body, FL).data, m = ref.calc(tt, 12, FL).data, node = ref.calc(tt, 10, FL).data[0];
    // Latitude: residual from a point on the mean lunar orbit plane.
    const plane = Math.asin(Math.sin(5.1453964 * DEG) * Math.sin((a[0] - node) * DEG)) / DEG;
    yl.push(arcsec(a[0], m[0] + (body === 22 ? 180 : 0))); yb.push((a[1] - plane) * 3600); yr.push((a[2] - m[2]) * 1e6);
  }
  const A = normal(rows);
  result[body] = {
    lon: prune(combos, solve(rows, yl, A), 0.3, 3),
    dist: prune(combos, solve(rows, yr, A), 0.01, 4),
    lat: prune(latCombos, solve(latRows, yb, latA), 0.3, 3),
  };
  console.log(body, 'terms lon/lat/dist', result[body]!.lon.args.length, result[body]!.lat.args.length, result[body]!.dist.args.length);
}
writeFileSync('src/core/apsides-data.ts', `/**
 * Series for the interpolated lunar apogee (21) and perigee (22), valid
 * 1800-2400. Longitude: offset from the mean apogee (perigee: mean apogee +
 * 180), arcsec. Latitude: offset from the point at that longitude on the mean
 * lunar orbit plane, arcsec. Distance: offset from the mean apogee distance,
 * 1e-6 AU. Each series: args = multiples of [D, M, M', F]; coef row 0 is the
 * constant, then [sin, cos] per argument. Generated by scripts/fit-apsides.ts.
 */
export type Series = { args: number[][]; coef: number[][] };
export const APSIDES: Record<21 | 22, { lon: Series; lat: Series; dist: Series }> = ${JSON.stringify(result)};
`);
