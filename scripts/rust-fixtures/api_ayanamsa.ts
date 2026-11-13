import * as A from '../../src/api/ayanamsa.ts';
import * as S from '../../src/api/settings.ts';
import { state, resetState } from '../../src/state.ts';
import { constants as K } from '../../src/constants.ts';
import { save } from './lib.ts';

const tryCall = <T>(f: () => T): T | { throws: string } => { try { return f(); } catch (e) { return { throws: (e as Error).message }; } };
const dates = [2451545, 2433282.4235, 2469807.623, 2378496.5, 2305447.9, 2816787.5, 1757584.5];
const NONUT = K.SEFLG_NONUT;
const exFlags = [0, NONUT, K.SEFLG_SWIEPH, K.SEFLG_MOSEPH, K.SEFLG_JPLEPH, 7 | NONUT, K.SEFLG_SPEED | K.SEFLG_SIDEREAL | NONUT, -1];
const bitsets = [
  0, K.SE_SIDBIT_ECL_T0, K.SE_SIDBIT_SSY_PLANE, K.SE_SIDBIT_USER_UT, K.SE_SIDBIT_ECL_DATE, K.SE_SIDBIT_NO_PREC_OFFSET,
  K.SE_SIDBIT_PREC_ORIG, K.SE_SIDBIT_ECL_T0 | K.SE_SIDBIT_USER_UT,
];
const ex = (x: A.Ayanamsa) => ({ flag: x.flag, error: x.error, data: x.data });

resetState();
const modes: number[] = [];
for (let m = 0; m < K.SE_NSIDM_PREDEF; m++) modes.push(m);
// 47 and 99 are unknown: set_sid_mode falls back to Fagan/Bradley.
modes.push(K.SE_SIDM_USER, 47, 99);

let k = 0;
const cases = modes.flatMap((mode) => bitsets.map((bits) => {
  const args = [mode | bits, 2415020.5 + mode, 22.5 + mode / 100];
  S.set_sid_mode(args[0]!, args[1]!, args[2]!);
  const t = dates[k++ % dates.length]!;
  return {
    set: args, t, sid: [state.sid.mode, state.sid.bits, state.sid.t0, state.sid.ayanT0],
    get: tryCall(() => A.get_ayanamsa(t)),
    getUt: tryCall(() => A.get_ayanamsa_ut(t)),
    ex: exFlags.map((fl) => tryCall(() => ex(A.get_ayanamsa_ex(t, fl)))),
    exUt: [0, NONUT, K.SEFLG_MOSEPH].map((fl) => tryCall(() => ex(A.get_ayanamsa_ex_ut(t, fl)))),
  };
}));

// Lahiri over a long span, and with a fixed Delta T.
S.set_sid_mode(K.SE_SIDM_LAHIRI, 0, 0);
const span = [-3000000, 0, 625000, 1721057.5, 2000000, 2451545, 2488070, 3000000, 5000000, 1e7].map((t) => ({
  t, get: tryCall(() => A.get_ayanamsa(t)), getUt: tryCall(() => A.get_ayanamsa_ut(t)),
  ex: tryCall(() => ex(A.get_ayanamsa_ex(t, 0))), exUt: tryCall(() => ex(A.get_ayanamsa_ex_ut(t, NONUT))),
}));
S.set_delta_t_userdef(0.01);
const fixedDt = dates.map((t) => ({ t, getUt: tryCall(() => A.get_ayanamsa_ut(t)), exUt: tryCall(() => ex(A.get_ayanamsa_ex_ut(t, 0))) }));
S.set_delta_t_userdef(K.SE_DELTAT_AUTOMATIC);

// A mode that set_sid_mode would refuse, written into the state directly.
state.sid = { mode: 99, bits: 0, t0: 0, ayanT0: 0 };
const invalid = {
  get: tryCall(() => A.get_ayanamsa(2451545)), getUt: tryCall(() => A.get_ayanamsa_ut(2451545)),
  ex: tryCall(() => ex(A.get_ayanamsa_ex(2451545, 0))), exUt: tryCall(() => ex(A.get_ayanamsa_ex_ut(2451545, NONUT))),
};

const ids: number[] = [];
for (let i = -3; i <= 300; i++) ids.push(i);
ids.push(1 | 256, 27 | 1024 | 4096, 255 | 256, 47 | 256, 511, 512, 65536 + 5, -256, -255, 0x7fffffff);
const names = ids.map((i) => [i, tryCall(() => A.get_ayanamsa_name(i))]);

save('api_ayanamsa', { cases, span, fixedDt, invalid, names });
