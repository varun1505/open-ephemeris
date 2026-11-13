import * as E from '../../src/core/erfa.ts';
import * as F from '../../src/core/frames.ts';
import * as A from '../../src/core/apparent.ts';
import * as K from '../../src/core/kepler.ts';
import { FICTITIOUS, fictitiousHelio, isFictitious } from '../../src/core/fictitious.ts';
import { save, spread } from './lib.ts';
import type { Vec3 } from '../../src/core/math.ts';

const J2000 = 2451545;
const tts = [J2000, ...spread(40, J2000 - 36525 * 2, J2000 + 36525 * 2), ...spread(25, J2000 - 365250 * 30, J2000 + 365250 * 30), ...spread(8, J2000 - 365250 * 190, J2000 + 365250 * 190)];
const vecs: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.3, -0.7, 0.648], [-5.2, 1.1, 0.4], [1e-3, 2e-3, -29.9]];
const opts = [{}, { j2000: true }, { j2000: true, icrs: true }, { noNutation: true }];

const frames = tts.map((tt) => ({
  tt,
  nut00b: E.nut00b(tt), ltpequ: E.ltpequ(tt), ltpecl: E.ltpecl(tt), ltpb: E.ltpb(tt).flat(), ltpObl: E.ltpObliquity(tt),
  meanObl: F.meanObliquity(tt), fw: Object.values(F.fwAngles(tt)), p03: F.precessionMatrixP03(tt).flat(),
  prec: F.precessionMatrix(tt).flat(), nut: Object.values(F.nutation(tt)), trueObl: F.trueObliquity(tt),
  nutM: F.nutationMatrix(tt).flat(),
  gmst: F.gmstDeg(tt - 0.0008, tt), gast: F.gastDeg(tt - 0.0008, tt),
  rot: opts.map((o) => ({
    obl: F.frameObliquity(tt, o),
    to: vecs.map((v) => F.icrsToEquatorOfDate(v, tt, o)), from: vecs.map((v) => F.equatorOfDateToIcrs(v, tt, o)),
  })),
}));

const unit = (v: Vec3): Vec3 => { const n = Math.hypot(...v); return [v[0] / n, v[1] / n, v[2] / n]; };
const apparent = vecs.flatMap((p) => vecs.map((q) => {
  const pu = unit(p);
  const e: Vec3 = [q[1] * 0.9, -q[0] * 0.5 + 0.2, q[2] + 0.1];
  const v: Vec3 = [q[0] * 0.003, q[1] * 0.004, q[2] * 0.0005];
  const lt = A.lightTime((t) => [q[0] + 0.01 * (t - J2000), q[1] - 0.02 * (t - J2000), q[2] + 5], p, J2000);
  return { p: pu, q, e, v, deflect: A.deflect(pu, q, e), deflectBehind: A.deflect(pu, [-e[0], -e[1], -e[2]], e), aberrate: A.aberrate(pu, v), lt: [...lt.pos, lt.tau] };
}));

const kepler = {
  mu: K.MU_SUN,
  solve: spread(60, -10, 10).flatMap((M) => [0, 0.01, 0.2, 0.5, 0.79, 0.8, 0.95, 0.999].map((e) => ({ in: [M, e], out: K.solveKepler(M, e) })))
    // For e >= 0.8 Newton starts at pi and is chaotic outside [0, 2 pi]: not comparable.
    .filter((c) => c.in[1]! < 0.8 || (c.in[0]! >= 0 && c.in[0]! <= 2 * Math.PI)),
  elliptic: spread(40, -720, 720).map((M, i) => {
    const a = 1 + i, e = (i * 0.137) % 0.9, inc = (i * 7.3) % 180, node = (i * 31.7) % 360, w = (i * 53.1) % 360;
    return { in: [a, e, inc, node, w, M], out: K.ellipticPosition(a, e, inc, node, w, M) };
  }),
  propagate: spread(40, -40000, 40000).map((dt, i) => {
    const r0: Vec3 = [30 + i, -5 + 0.3 * i, 2 - 0.1 * i], v0: Vec3 = [0.0004 * (1 + i % 3), 0.0021, -0.0003 * (i % 5)];
    const { r, v } = K.propagate(r0, v0, dt);
    return { in: [...r0, ...v0, dt], out: [...r, ...v] };
  }),
};

const fict = {
  list: FICTITIOUS,
  is: [-1, 0, 39, 40, 47, 48, 54, 55, 100].map((i) => [i, isFictitious(i)]),
  helio: FICTITIOUS.flatMap(([id]) => [J2000, ...spread(8, J2000 - 73050, J2000 + 73050)].map((tt) => ({ in: [id, tt], out: fictitiousHelio(id, tt) }))),
};

save('frames', { frames, apparent, kepler, fict });
