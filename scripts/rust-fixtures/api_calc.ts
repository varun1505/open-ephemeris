import * as A from '../../src/api/calc.ts';
import * as S from '../../src/api/settings.ts';
import { state, resetState } from '../../src/state.ts';
import { constants as K } from '../../src/constants.ts';
import { save, spread } from './lib.ts';

const J2000 = 2451545;
const SP = K.SEFLG_SPEED;
const dates = [J2000, 2433282.4235, 2469807.623, 2378496.5, 2305447.9, 2816787.5];
const bodies = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 21, 22, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54];
const badBodies = [-2, 15, 16, 17, 20, 23, 39, 55, 999, 9001, 10001, 10433, 1000000];
const flagsets = [
  0, SP, SP | K.SEFLG_SIDEREAL, SP | K.SEFLG_EQUATORIAL, SP | K.SEFLG_TOPOCTR, SP | K.SEFLG_XYZ | K.SEFLG_HELCTR,
  SP | K.SEFLG_RADIANS | K.SEFLG_J2000, SP | K.SEFLG_MOSEPH | K.SEFLG_NONUT, SP | K.SEFLG_BARYCTR | K.SEFLG_TRUEPOS,
];
const r = (x: A.Calc) => ({ flag: x.flag, error: x.error, data: x.data });
const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: (e as Error).message }; } };

resetState();
S.set_topo(73.86, 18.52, 560);
S.set_sid_mode(K.SE_SIDM_LAHIRI, 0, 0);

let k = 0;
const calc = [
  ...bodies.flatMap((b) => flagsets.map((fl) => { const t = dates[k++ % dates.length]!; return { in: [t, b, fl], out: tryCall(() => r(A.calc(t, b, fl))) }; })),
  ...badBodies.flatMap((b) => [0, SP | K.SEFLG_TOPOCTR].map((fl) => ({ in: [J2000, b, fl], out: tryCall(() => r(A.calc(J2000, b, fl))) }))),
  // Far outside the engine's range.
  ...[0, 1, 4, 11].flatMap((b) => [-3e6, 9e6].map((t) => ({ in: [t, b, SP], out: tryCall(() => r(A.calc(t, b, SP))) }))),
];
const calcUt = [
  ...bodies.flatMap((b) => [0, SP, SP | K.SEFLG_SIDEREAL | K.SEFLG_EQUATORIAL].map((fl) => { const t = dates[k++ % dates.length]!; return { in: [t, b, fl], out: tryCall(() => r(A.calc_ut(t, b, fl))) }; })),
  ...badBodies.map((b) => ({ in: [J2000, b, SP], out: tryCall(() => r(A.calc_ut(J2000, b, SP))) })),
  ...[0, 1, 5].flatMap((b) => spread(5, J2000 - 700000, J2000 + 700000).map((t) => ({ in: [t, b, SP], out: tryCall(() => r(A.calc_ut(t, b, SP))) }))),
];
const pctr = [[0, 4], [1, 14], [14, 1], [4, 4], [5, 0], [9, 3], [3, 9], [10, 4], [4, 10], [4, 15], [77, 4], [2, 1], [4, -1], [-1, 4], [40, 5]].flatMap(([ipl, ctr]) =>
  [0, SP, SP | K.SEFLG_NOGDEFL, SP | K.SEFLG_HELCTR | K.SEFLG_EQUATORIAL, SP | K.SEFLG_TOPOCTR | K.SEFLG_XYZ].map((fl, i) => {
    const t = dates[i]!;
    return { in: [t, ipl, ctr, fl], out: tryCall(() => r(A.calc_pctr(t, ipl!, ctr!, fl))) };
  }));

// Without set_topo, a topocentric request fails, except for nodes and apogees.
S.close();
const noTopo = [0, 1, 10, 11, 12, 13, 21, 22, 40, -1].flatMap((b) => [
  { fn: 'calc', in: [J2000, b, SP | K.SEFLG_TOPOCTR], out: tryCall(() => r(A.calc(J2000, b, SP | K.SEFLG_TOPOCTR))) },
  { fn: 'calc_ut', in: [J2000, b, SP | K.SEFLG_TOPOCTR], out: tryCall(() => r(A.calc_ut(J2000, b, SP | K.SEFLG_TOPOCTR))) },
]);

const ids: number[] = [];
for (let i = -5; i <= 60; i++) ids.push(i);
ids.push(999, 1000, 9000, 9001, 9999, 10000, 10001, 10433, 110000, 2147483647, -2147483648, -1000);
const names = ids.map((i) => [i, A.get_planet_name(i)]);

save('api_calc', { calc, calcUt, pctr, noTopo, names });
