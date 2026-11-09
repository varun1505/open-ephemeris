import { getEngine, setEngine, createAstronomyEngine, calc_ut, julday, constants as C } from 'open-ephemeris';

const jd = julday(2024, 1, 1, 0, C.SE_GREG_CAL);
const e = getEngine();
console.log('engine:', e.name);
console.log('bodies:', [...e.bodies].join(', '));
console.log('range (TT JD):', e.range);

// Wrap the default engine and count the calls the core makes.
const base = createAstronomyEngine();
let calls = 0;
setEngine({
  name: 'counting',
  bodies: base.bodies,
  range: base.range,
  heliocentric(body, tt) { calls++; return base.heliocentric(body, tt); },
  sunBarycentric(tt) { calls++; return base.sunBarycentric(tt); },
  geocentricMoon(tt) { calls++; return base.geocentricMoon(tt); },
});
console.log('Mars:', calc_ut(jd, C.SE_MARS, 0).data[0].toFixed(4), 'engine calls:', calls);

// Restore the default.
setEngine(createAstronomyEngine());
console.log('engine:', getEngine().name);
