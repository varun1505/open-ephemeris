import * as S from '../../src/api/settings.ts';
import { state, resetState } from '../../src/state.ts';
import { constants as K } from '../../src/constants.ts';
import { save } from './lib.ts';

type Op = [string, ...(number | string | boolean)[]];

function snapshot() {
  return {
    sid: [state.sid.mode, state.sid.bits, state.sid.t0, state.sid.ayanT0],
    topo: state.topo ? [state.topo.lon, state.topo.lat, state.topo.alt] : null,
    deltaTUserDef: state.deltaTUserDef,
    tidAcc: state.tidAcc,
    getTidAcc: S.get_tid_acc(),
    lapseRate: state.lapseRate,
    interpolateNut: state.interpolateNut,
    ephePath: state.ephePath,
    jplFile: state.jplFile,
  };
}

function apply(op: Op): void {
  const [name, ...a] = op;
  const n = a as number[];
  switch (name) {
    case 'close': S.close(); break;
    case 'reset': resetState(); break;
    case 'set_ephe_path': S.set_ephe_path(a[0] as string); break;
    case 'set_jpl_file': S.set_jpl_file(a[0] as string); break;
    case 'set_sid_mode': S.set_sid_mode(n[0]!, n[1]!, n[2]!); break;
    case 'set_topo': S.set_topo(n[0]!, n[1]!, n[2]!); break;
    case 'set_delta_t_userdef': S.set_delta_t_userdef(n[0]!); break;
    case 'set_tid_acc': S.set_tid_acc(n[0]!); break;
    case 'set_lapse_rate': S.set_lapse_rate(n[0]!); break;
    case 'set_interpolate_nut': S.set_interpolate_nut(a[0] as boolean); break;
    default: throw new Error(name);
  }
}

const UT = K.SE_SIDBIT_USER_UT;
const ops: Op[] = [
  ['set_ephe_path', '/usr/share/ephe:/opt/ephe'],
  ['set_jpl_file', 'de406.eph'],
  ['set_sid_mode', K.SE_SIDM_LAHIRI, 0, 0],
  ['set_sid_mode', K.SE_SIDM_LAHIRI, 2415020.5, 22.5],
  ['set_sid_mode', K.SE_SIDM_KRISHNAMURTI | K.SE_SIDBIT_ECL_T0, 0, 0],
  ['set_sid_mode', 46, 1, 2],
  ['set_sid_mode', 47, 1, 2],
  ['set_sid_mode', 99 | K.SE_SIDBIT_SSY_PLANE, 3, 4],
  ['set_sid_mode', 254, 3, 4],
  ['set_sid_mode', K.SE_SIDM_USER, 2415020.5, 22.46],
  ['set_sid_mode', K.SE_SIDM_USER | UT, 2415020.5, 22.46],
  ['set_sid_mode', K.SE_SIDM_USER | UT | K.SE_SIDBIT_ECL_DATE | K.SE_SIDBIT_NO_PREC_OFFSET | K.SE_SIDBIT_PREC_ORIG, 1721057.5, -3.25],
  ['set_sid_mode', K.SE_SIDM_LAHIRI | UT, 2415020.5, 22.46],
  ['set_sid_mode', -1, 2451545, 24],
  ['set_sid_mode', 0x7fffffff, 2451545, 24],
  ['set_sid_mode', 256 + 300, 2451545, 24],
  ['set_topo', 73.86, 18.52, 560],
  ['set_topo', -122.4, -47.3, 3000],
  ['set_topo', 0, 0, 0],
  ['set_delta_t_userdef', 0.0008],
  // With a fixed Delta T and another tidal acceleration, USER_UT converts t0 differently.
  ['set_sid_mode', K.SE_SIDM_USER | UT, 2415020.5, 22.46],
  ['set_delta_t_userdef', 0],
  ['set_delta_t_userdef', -0.5],
  ['set_delta_t_userdef', K.SE_DELTAT_AUTOMATIC],
  ['set_delta_t_userdef', -1.0000001e-10],
  ['set_delta_t_userdef', K.SE_DELTAT_AUTOMATIC],
  ['set_tid_acc', K.SE_TIDAL_DE431],
  ['set_tid_acc', K.SE_TIDAL_DE200],
  ['set_sid_mode', K.SE_SIDM_USER | UT, 2000000.5, 10],
  ['set_tid_acc', 0],
  ['set_tid_acc', K.SE_TIDAL_AUTOMATIC],
  ['set_tid_acc', 999998],
  ['set_lapse_rate', 0.0034],
  ['set_lapse_rate', 0],
  ['set_interpolate_nut', true],
  ['set_delta_t_userdef', 0.001],
  ['close'],
  ['set_interpolate_nut', false],
  ['set_interpolate_nut', true],
  ['set_ephe_path', ''],
  ['set_ephe_path', 'C:\\ephe;D:\\more'],
  ['set_topo', 10, 20, 30],
  ['set_sid_mode', K.SE_SIDM_RAMAN, 0, 0],
  ['set_tid_acc', -23],
  ['reset'],
  ['set_jpl_file', ''],
  ['set_topo', 1, 2, 3],
  ['set_sid_mode', 5, 6, 7],
  ['close'],
  ['close'],
];

resetState();
const start = snapshot();
const steps = ops.map((op) => { apply(op); return { op, state: snapshot() }; });

const fd = (i: number) => { const d = S.get_current_file_data(i); return { ifno: i, path: d.path, start: d.start, end: d.end, denum: d.denum }; };
save('api_settings', {
  start, steps,
  version: S.version(), sweph: S.SWEPH_API_VERSION, open: S.OPEN_SWEPH_VERSION,
  libraryPath: S.get_library_path(),
  fileData: [0, 1, 2, 4, -3, 99].map(fd),
});
