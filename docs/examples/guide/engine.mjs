import eph, { getEngine, setEngine, createAstronomyEngine } from 'open-ephemeris';
const C = eph.constants;
const jd = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

const e = getEngine();
console.log('engine', e.name, 'range', e.range);

// Wrap the default engine to count how often it is asked for positions.
const base = createAstronomyEngine();
let calls = 0;
setEngine({
  ...base,
  name: 'counting-engine',
  heliocentric(body, tt) { calls++; return base.heliocentric(body, tt); },
});

const mars = eph.calc_ut(jd, C.SE_MARS, C.SEFLG_SPEED).data[0];
console.log('Mars', mars.toFixed(4), 'after', calls, 'engine calls');

setEngine(base); // back to the default
console.log('engine', getEngine().name);
