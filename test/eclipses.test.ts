/**
 * Eclipses and occultations compared with the real sweph.
 *
 * Our Moon (Astronomy Engine) differs from the Swiss Ephemeris by a few
 * arcseconds and the Moon moves about 0.5" per second, so times agree to
 * seconds, not better. Tolerances below are set a little above the worst
 * cases we measured; the afterAll hook prints the measured worst cases.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { ref, ours, C } from './eclipse-ref.ts';

const DAY = 86400;
const worst: Record<string, { v: number; at: string }> = {};
function track(name: string, v: number, at: string): number {
  const a = Math.abs(v);
  if (!worst[name] || a > worst[name]!.v) worst[name] = { v: a, at };
  return a;
}
afterAll(() => {
  const rows = Object.entries(worst).map(([k, { v, at }]) => `  ${k.padEnd(34)} ${v.toPrecision(3).padStart(9)}  (${at})`);
  console.log('eclipse worst cases vs sweph:\n' + rows.join('\n'));
});

const date = (jd: number) => {
  const d = ref.revjul(jd, 1);
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
};
const F = C.SEFLG_SWIEPH;

/** Compare two time slots (UT); 0 means "absent" in both. Returns the error in seconds. */
function sameTime(name: string, a: number, b: number, tolSec: number, at: string): void {
  if (a === 0 || b === 0) {
    expect(b === 0, `${name} presence (${at}): sweph ${a}, ours ${b}`).toBe(a === 0);
    return;
  }
  const e = track(name, (b - a) * DAY, at);
  expect(e, `${name} (${at}) off by ${e.toFixed(1)} s`).toBeLessThan(tolSec);
}

const starts = (n: number, y0 = 1900, y1 = 2100) => {
  const a = ref.julday(y0, 1, 1, 0, 1), b = ref.julday(y1, 1, 1, 0, 1);
  return Array.from({ length: n }, (_, i) => a + (b - a) * ((i * 0.6180339887498949) % 1));
};

// --- solar, global -------------------------------------------------------------------

describe('sol_eclipse_when_glob', () => {
  it('finds the same eclipse with the same type and times, 1900-2100, both directions', () => {
    for (const t of starts(40)) for (const back of [false, true]) {
      const a = ref.sol_eclipse_when_glob(t, F, 0, back), b = ours.sol_eclipse_when_glob(t, F, 0, back);
      const at = `${date(a.data[0]!)}${back ? ' back' : ''}`;
      expect(b.flag, at).toBe(a.flag);
      expect(date(b.data[0]!), at).toBe(date(a.data[0]!));
      sameTime('solar glob max (s)', a.data[0]!, b.data[0]!, 10, at);
      sameTime('solar glob local noon (s)', a.data[1]!, b.data[1]!, 20, at);
      sameTime('solar glob begin/end (s)', a.data[2]!, b.data[2]!, 30, at);
      sameTime('solar glob begin/end (s)', a.data[3]!, b.data[3]!, 30, at);
      // Umbral contacts of non-central eclipses graze the Earth and move a lot with small errors.
      const umbraTol = a.flag & C.SE_ECL_NONCENTRAL ? 240 : 40;
      sameTime('solar glob umbra begin/end (s)', a.data[4]!, b.data[4]!, umbraTol, at);
      sameTime('solar glob umbra begin/end (s)', a.data[5]!, b.data[5]!, umbraTol, at);
      sameTime('solar glob centre line (s)', a.data[6]!, b.data[6]!, 40, at);
      sameTime('solar glob centre line (s)', a.data[7]!, b.data[7]!, 40, at);
      expect(b.data[8]).toBe(0);
      expect(b.data[9]).toBe(0);
    }
  });

  it('every type filter picks the same eclipse', () => {
    const t = ref.julday(2000, 1, 1, 0, 1);
    for (const ft of [4, 8, 16, 32, 5, 6, 9, 10, 18, 33, 13, 22, 51, 63, C.SE_ECL_ALLTYPES_SOLAR]) {
      const a = ref.sol_eclipse_when_glob(t, F, ft, false), b = ours.sol_eclipse_when_glob(t, F, ft, false);
      expect(b.flag, `ifltype ${ft}`).toBe(a.flag);
      expect(date(b.data[0]!), `ifltype ${ft}`).toBe(date(a.data[0]!));
    }
  });

  it('impossible filters give sweph errors', () => {
    for (const ft of [C.SE_ECL_PARTIAL | C.SE_ECL_CENTRAL, C.SE_ECL_ANNULAR_TOTAL | C.SE_ECL_NONCENTRAL]) {
      const a = ref.sol_eclipse_when_glob(2451545, F, ft, false), b = ours.sol_eclipse_when_glob(2451545, F, ft, false);
      expect(b.flag).toBe(C.ERR);
      expect(b.error).toBe(a.error);
    }
    // Filters sweph can never satisfy (it searches until the ephemeris runs out): we fail at once.
    for (const ft of [C.SE_ECL_CENTRAL, C.SE_ECL_TOTAL | C.SE_ECL_ANNULAR]) {
      expect(ours.sol_eclipse_when_glob(2451545, F, ft, false).flag).toBe(C.ERR);
    }
  });
});

describe('sol_eclipse_where', () => {
  it('central line and limb points, 2015-2035', () => {
    let t = ref.julday(2015, 1, 1, 0, 1);
    for (let i = 0; i < 40; i++) {
      const g = ref.sol_eclipse_when_glob(t, F, 0, false);
      t = g.data[0]! + 20;
      for (const ut of [g.data[0]!, (g.data[0]! + g.data[2]!) / 2, (g.data[0]! + g.data[3]!) / 2]) {
        const a = ref.sol_eclipse_where(ut, F), b = ours.sol_eclipse_where(ut, F);
        const at = date(ut);
        expect(b.flag, at).toBe(a.flag);
        const km = Math.hypot((b.data[0]! - a.data[0]!) * Math.cos(a.data[1]! * Math.PI / 180), b.data[1]! - a.data[1]!) * 111.2;
        track(a.flag & C.SE_ECL_CENTRAL ? 'where central point (km)' : 'where limb point (km)', km, at);
        expect(km, `${at} point off by ${km.toFixed(1)} km`).toBeLessThan(30);
        track('where magnitude', b.attributes[0]! - a.attributes[0]!, at);
        expect(b.attributes[0]!).toBeCloseTo(a.attributes[0]!, 2);
        expect(b.attributes[1]!).toBeCloseTo(a.attributes[1]!, 3);
        track('where core shadow (km)', b.attributes[3]! - a.attributes[3]!, at);
        expect(Math.abs(b.attributes[3]! - a.attributes[3]!)).toBeLessThan(2);
        expect(b.attributes.slice(9)).toEqual(a.attributes.slice(9));
      }
    }
  });

  it('reports no eclipse like sweph', () => {
    const b = ours.sol_eclipse_where(2460000, F), a = ref.sol_eclipse_where(2460000, F);
    expect(b.flag).toBe(0);
    expect(b.error).toBe(a.error);
  });
});

// --- solar, local --------------------------------------------------------------------

const PLACES: [number, number, number][] = [
  [-96.8, 32.8, 0], [13.4, 52.5, 34], [139.7, 35.7, 40], [-58.4, -34.6, 25], [77.6, 13.0, 920], [151.2, -33.9, 0],
  [-150, 61, 0], [18.4, -33.9, 0],
];

function compareAttrs(name: string, a: number[], b: number[], at: string, solar: boolean): void {
  track(`${name} magnitude`, b[0]! - a[0]!, at);
  expect(Math.abs(b[0]! - a[0]!), `${at} magnitude`).toBeLessThan(0.006);
  expect(Math.abs(b[1]! - a[1]!), `${at} ratio`).toBeLessThan(solar ? 0.001 : 0.006);
  if (solar) {
    track(`${name} obscuration`, b[2]! - a[2]!, at);
    expect(Math.abs(b[2]! - a[2]!), `${at} obscuration`).toBeLessThan(0.01);
  }
  track(`${name} azimuth (deg)`, ((b[4]! - a[4]! + 540) % 360) - 180, at);
  track(`${name} altitude (deg)`, b[5]! - a[5]!, at);
  // Near the horizon (max replaced by sunrise or sunset) refraction changes fast.
  expect(Math.abs(b[5]! - a[5]!), `${at} altitude`).toBeLessThan(0.05);
  expect(Math.abs(b[6]! - a[6]!), `${at} app. altitude`).toBeLessThan(0.05);
  expect(Math.abs(b[7]! - a[7]!), `${at} separation`).toBeLessThan(0.005);
  if (a.length > 8) expect(Math.abs(b[8]! - a[8]!), `${at} NASA magnitude`).toBeLessThan(0.006);
  if (a.length > 9) expect(b.slice(9), `${at} saros`).toEqual(a.slice(9));
}

describe('sol_eclipse_when_loc', () => {
  it('every eclipse visible from eight places, 2020-2030, both directions', () => {
    for (const g of PLACES) for (const back of [false, true]) {
      let t = back ? ref.julday(2030, 1, 1, 0, 1) : ref.julday(2020, 1, 1, 0, 1);
      for (let i = 0; i < 3; i++) {
        const a = ref.sol_eclipse_when_loc(t, F, g, back), b = ours.sol_eclipse_when_loc(t, F, g, back);
        const at = `${date(a.data[0]!)} @${g[0]},${g[1]}${back ? ' back' : ''}`;
        expect(date(b.data[0]!), at).toBe(date(a.data[0]!));
        // A grazing eclipse can lose a contact bit to a few seconds of error; compare type bits exactly.
        expect(b.flag & 31, at).toBe(a.flag & 31);
        expect(b.flag & C.SE_ECL_VISIBLE, at).toBe(C.SE_ECL_VISIBLE);
        if (a.attributes[0]! > 0.01) {
          expect(b.flag, at).toBe(a.flag);
          for (const k of [0, 1, 2, 3, 4]) sameTime(k === 0 ? 'solar loc max (s)' : 'solar loc contacts (s)', a.data[k]!, b.data[k]!, 20, at);
          for (const k of [5, 6]) {
            if ((a.data[k]! > 1e6) !== (b.data[k]! > 1e6)) expect.fail(`${at} rise/set slot ${k} presence`);
            if (b.data[k]! > 1e6) sameTime('solar loc sunrise/sunset (s)', a.data[k]!, b.data[k]!, 20, at);
          }
          compareAttrs('solar loc', a.attributes, b.attributes, at, true);
        }
        t = a.data[0]! + (back ? -1 : 1);
      }
    }
  });
});

describe('sol_eclipse_how', () => {
  it('at many places during each eclipse of 2020-2030, including where it is not visible', () => {
    let t = ref.julday(2020, 1, 1, 0, 1);
    for (let i = 0; i < 22; i++) {
      const g = ref.sol_eclipse_when_glob(t, F, 0, false);
      t = g.data[0]! + 20;
      for (const ut of [g.data[0]!, g.data[0]! + 0.05]) for (const p of PLACES) {
        const a = ref.sol_eclipse_how(ut, F, p), b = ours.sol_eclipse_how(ut, F, p);
        const at = `${date(ut)} @${p[0]},${p[1]}`;
        // Near the edge of the penumbra or on the horizon the flag can flip; skip those.
        const edge = Math.abs(a.data[5]!) < 0.3 || (a.flag === 0) !== (b.flag === 0) && Math.abs(a.data[0]! - b.data[0]!) < 0.01;
        if (!edge) expect(b.flag, at).toBe(a.flag);
        if (a.flag && b.flag) compareAttrs('solar how', a.data, b.data, at, true);
        else expect(Math.abs(b.data[5]! - a.data[5]!), at).toBeLessThan(0.02);
      }
    }
  });
});

// --- lunar ---------------------------------------------------------------------------

describe('lun_eclipse_when', () => {
  it('finds the same eclipse with the same type and times, 1900-2100, both directions', () => {
    for (const t of starts(40)) for (const back of [false, true]) {
      const a = ref.lun_eclipse_when(t, F, 0, back), b = ours.lun_eclipse_when(t, F, 0, back);
      const at = `${date(a.data[0]!)}${back ? ' back' : ''}`;
      expect(b.flag, at).toBe(a.flag);
      expect(date(b.data[0]!), at).toBe(date(a.data[0]!));
      sameTime('lunar max (s)', a.data[0]!, b.data[0]!, 10, at);
      for (const k of [2, 3, 4, 5, 6, 7]) sameTime('lunar contacts (s)', a.data[k]!, b.data[k]!, 20, at);
      expect(b.data[1]).toBe(0);
    }
  });

  it('type filters', () => {
    const t = ref.julday(2000, 1, 1, 0, 1);
    for (const ft of [0, 4, 16, 64, 20, 68, 80, 84, 1, 5]) {
      let x = t, y = t;
      for (let i = 0; i < 3; i++) {
        const a = ref.lun_eclipse_when(x, F, ft, false), b = ours.lun_eclipse_when(y, F, ft, false);
        expect(b.flag, `ifltype ${ft}`).toBe(a.flag);
        expect(date(b.data[0]!), `ifltype ${ft}`).toBe(date(a.data[0]!));
        x = a.data[0]! + 1; y = b.data[0]! + 1;
      }
    }
    for (const ft of [8, 32]) {
      const a = ref.lun_eclipse_when(t, F, ft, false), b = ours.lun_eclipse_when(t, F, ft, false);
      expect(b.flag).toBe(C.ERR);
      expect(b.error).toBe(a.error);
    }
  });
});

describe('lun_eclipse_how / lun_eclipse_when_loc', () => {
  it('magnitudes, Moon position and saros, during every eclipse of 2020-2030', () => {
    let t = ref.julday(2020, 1, 1, 0, 1);
    for (let i = 0; i < 24; i++) {
      const e = ref.lun_eclipse_when(t, F, 0, false);
      t = e.data[0]! + 20;
      for (const ut of [e.data[0]!, e.data[0]! + 0.04]) for (const p of PLACES) {
        const a = ref.lun_eclipse_how(ut, F, p), b = ours.lun_eclipse_how(ut, F, p);
        const at = `${date(ut)} @${p[0]},${p[1]}`;
        if (Math.abs(a.data[6]!) > 0.3) expect(b.flag, at).toBe(a.flag);
        track('lunar how umbral magnitude', b.data[0]! - a.data[0]!, at);
        track('lunar how penumbral magnitude', b.data[1]! - a.data[1]!, at);
        expect(Math.abs(b.data[0]! - a.data[0]!), at).toBeLessThan(0.003);
        expect(Math.abs(b.data[1]! - a.data[1]!), at).toBeLessThan(0.003);
        expect(Math.abs(b.data[5]! - a.data[5]!), at).toBeLessThan(0.02);
        expect(Math.abs(b.data[7]! - a.data[7]!), at).toBeLessThan(0.003);
        expect(b.data.slice(9), at).toEqual(a.data.slice(9));
      }
    }
  });

  it('every eclipse visible from eight places, 2020-2030, both directions', () => {
    for (const g of PLACES) for (const back of [false, true]) {
      let t = back ? ref.julday(2030, 1, 1, 0, 1) : ref.julday(2020, 1, 1, 0, 1);
      for (let i = 0; i < 4; i++) {
        const a = ref.lun_eclipse_when_loc(t, F, g, back), b = ours.lun_eclipse_when_loc(t, F, g, back);
        const at = `${date(a.data[0]!)} @${g[0]},${g[1]}${back ? ' back' : ''}`;
        expect(date(b.data[0]!), at).toBe(date(a.data[0]!));
        // A contact within a minute of moonrise or moonset can be seen by one library and not the other.
        const horizon = [a.data[8]!, a.data[9]!].filter((x) => x > 0);
        const nearHorizon = [2, 3, 4, 5, 6, 7].some((k) => a.data[k]! > 0 && horizon.some((h) => Math.abs(h - a.data[k]!) * DAY < 120))
          || horizon.length > 0 && Math.min(...horizon.map((h) => Math.abs(h - ref.lun_eclipse_when(t, F, 0, back).data[5]!))) * DAY < 120;
        if (nearHorizon) expect(b.flag & 127, at).toBe(a.flag & 127);
        else expect(b.flag, at).toBe(a.flag);
        sameTime('lunar loc max (s)', a.data[0]!, b.data[0]!, 20, at);
        // Contacts of a barely penumbral eclipse move a lot with tiny errors.
        const ctol = a.attributes[1]! < 0.05 && a.attributes[0] === 0 ? 300 : 20;
        for (const k of [2, 3, 4, 5, 6, 7]) sameTime('lunar loc contacts (s)', a.data[k]!, b.data[k]!, ctol, at);
        for (const k of [8, 9]) sameTime('lunar loc moonrise/set (s)', a.data[k]!, b.data[k]!, 20, at);
        expect(Math.abs(b.attributes[0]! - a.attributes[0]!), at).toBeLessThan(0.005);
        expect(Math.abs(b.attributes[1]! - a.attributes[1]!), at).toBeLessThan(0.005);
        expect(b.attributes.slice(9), at).toEqual(a.attributes.slice(9));
        t = a.data[0]! + (back ? -1 : 1);
      }
    }
  });
});

// --- occultations ----------------------------------------------------------------------

describe('lun_occult_when_glob / lun_occult_where', () => {
  const planets = [C.SE_VENUS, C.SE_MARS, C.SE_JUPITER, C.SE_SATURN, C.SE_MERCURY];
  it('planet occultations 2020-2030', () => {
    for (const ipl of planets) {
      let t = ref.julday(2020, 1, 1, 0, 1);
      for (let i = 0; i < 4; i++) {
        const a = ref.lun_occult_when_glob(t, ipl, null, F, 0, false), b = ours.lun_occult_when_glob(t, ipl, null, F, 0, false);
        const at = `planet ${ipl} ${date(a.data[0]!)}`;
        expect(b.flag, at).toBe(a.flag);
        expect(date(b.data[0]!), at).toBe(date(a.data[0]!));
        // Astronomy Engine's planets are less precise than its Moon, so allow more here.
        sameTime('occult glob max (s)', a.data[0]!, b.data[0]!, 40, at);
        sameTime('occult glob local noon (s)', a.data[1]!, b.data[1]!, 40, at);
        for (const k of [2, 3, 4, 5]) sameTime('occult glob begin/end (s)', a.data[k]!, b.data[k]!, 60, at);
        for (const k of [6, 7]) sameTime('occult glob centre line (s)', a.data[k]!, b.data[k]!, 60, at);
        const wa = ref.lun_occult_where(a.data[0]!, ipl, null, F), wb = ours.lun_occult_where(a.data[0]!, ipl, null, F);
        expect(wb.flag, at).toBe(wa.flag);
        const km = Math.hypot((wb.data[0]! - wa.data[0]!) * Math.cos(wa.data[1]! * Math.PI / 180), wb.data[1]! - wa.data[1]!) * 111.2;
        track('occult where point (km)', km, at);
        expect(km, at).toBeLessThan(40);
        expect(wb.attributes.length).toBe(wa.attributes.length);
        expect(wb.attributes[1]! / wa.attributes[1]!, at).toBeCloseTo(1, 2);
        t = a.data[0]! + 1;
      }
    }
  });

  it('bright star occultations (Regulus, Spica, Aldebaran, Antares)', () => {
    for (const star of ['Regulus', 'Spica', 'Aldebaran', 'Antares']) {
      let t = ref.julday(2020, 1, 1, 0, 1);
      for (let i = 0; i < 3; i++) {
        const a = ref.lun_occult_when_glob(t, 0, star, F, 0, false), b = ours.lun_occult_when_glob(t, 0, star, F, 0, false);
        const at = `${star} ${date(a.data[0]!)}`;
        expect(b.flag, at).toBe(a.flag);
        expect(date(b.data[0]!), at).toBe(date(a.data[0]!));
        sameTime('star glob max (s)', a.data[0]!, b.data[0]!, 15, at);
        // Grazing (non-central) star occultations begin and end very slowly.
        const tol = a.flag & C.SE_ECL_NONCENTRAL ? 150 : 40;
        for (const k of [2, 3, 4, 5]) sameTime('star glob begin/end (s)', a.data[k]!, b.data[k]!, tol, at);
        t = a.data[0]! + 1;
      }
    }
  });

  it('reverse search finds the previous occultation', () => {
    const t = ref.julday(2025, 1, 1, 0, 1);
    for (const [ipl, star] of [[C.SE_MARS, null], [0, 'Spica']] as [number, string | null][]) {
      const a = ref.lun_occult_when_glob(t, ipl, star, F, 0, true), b = ours.lun_occult_when_glob(t, ipl, star, F, 0, true);
      expect(date(b.data[0]!)).toBe(date(a.data[0]!));
      expect(b.flag).toBe(a.flag);
    }
  });
});

describe('lun_occult_when_loc', () => {
  it('planets and stars from six places', () => {
    const targets: [number, string | null][] = [[C.SE_MARS, null], [C.SE_VENUS, null], [0, 'Spica'], [0, 'Antares']];
    for (const [ipl, star] of targets) for (const g of PLACES.slice(0, 6)) {
      const t = ref.julday(2023, 1, 1, 0, 1);
      const a = ref.lun_occult_when_loc(t, ipl, star, F, g, false), b = ours.lun_occult_when_loc(t, ipl, star, F, g, false);
      const at = `${star ?? ipl} ${date(a.data[0]!)} @${g[0]},${g[1]}`;
      expect(date(b.data[0]!), at).toBe(date(a.data[0]!));
      // The non-central bit comes from the shadow axis grazing the Earth's limb at that moment.
      expect(b.flag & ~C.SE_ECL_NONCENTRAL, at).toBe(a.flag & ~C.SE_ECL_NONCENTRAL);
      for (const k of [0, 1, 2, 3, 4]) sameTime('occult loc times (s)', a.data[k]!, b.data[k]!, star ? 20 : 90, at);
      for (const k of [5, 6]) {
        if ((a.data[k]! > 1e6) !== (b.data[k]! > 1e6)) expect.fail(`${at} rise/set slot ${k} presence`);
        if (b.data[k]! > 1e6) sameTime('occult loc rise/set (s)', a.data[k]!, b.data[k]!, 20, at);
      }
      expect(b.attributes.length).toBe(8);
      expect(Math.abs(b.attributes[5]! - a.attributes[5]!), at).toBeLessThan(star ? 0.02 : 0.1);
    }
  });
});

describe('errors', () => {
  it('bad planet numbers and star names', () => {
    for (const ipl of [99, 23]) {
      const a = ref.lun_occult_when_glob(2451545, ipl, null, F, 0, false), b = ours.lun_occult_when_glob(2451545, ipl, null, F, 0, false);
      expect(b.flag, `ipl ${ipl}`).toBe(C.ERR);
      expect(a.flag, `ipl ${ipl}`).toBe(C.ERR);
      if (ipl === 99) expect(b.error).toBe(a.error);
    }
    const b = ours.lun_occult_when_glob(2451545, 0, 'NoSuchStarXyz', F, 0, false);
    expect(b.flag).toBe(C.ERR);
    expect(ours.lun_occult_when_loc(2451545, 1, null, F, [0, 0, 0], false).flag).toBe(C.ERR);
  });
});

// --- saros --------------------------------------------------------------------------------

describe('saros series', () => {
  it('matches sweph for every solar and lunar eclipse 1900-2100', () => {
    let t = ref.julday(1900, 1, 1, 0, 1);
    while (t < ref.julday(2100, 1, 1, 0, 1)) {
      const g = ref.sol_eclipse_when_glob(t, F, 0, false);
      const a = ref.sol_eclipse_where(g.data[0]!, F).attributes, b = ours.sol_eclipse_where(g.data[0]!, F).attributes;
      expect(b.slice(9), date(g.data[0]!)).toEqual(a.slice(9));
      t = g.data[0]! + 20;
    }
    t = ref.julday(1900, 1, 1, 0, 1);
    while (t < ref.julday(2100, 1, 1, 0, 1)) {
      const e = ref.lun_eclipse_when(t, F, 0, false);
      const a = ref.lun_eclipse_how(e.data[0]!, F, [0, 0, 0]).data, b = ours.lun_eclipse_how(e.data[0]!, F, [0, 0, 0]).data;
      expect(b.slice(9), date(e.data[0]!)).toEqual(a.slice(9));
      t = e.data[0]! + 20;
    }
  });
});

describe('argument checks', () => {
  const g: [number, number, number] = [0, 0, 0];
  const cases: [string, unknown[]][] = [
    ['sol_eclipse_when_glob', [2451545, F, 0, false]], ['sol_eclipse_when_loc', [2451545, F, g, false]],
    ['sol_eclipse_where', [2451545, F]], ['sol_eclipse_how', [2451545, F, g]], ['lun_eclipse_how', [2451545, F, g]],
    ['lun_eclipse_when', [2451545, F, 0, false]], ['lun_eclipse_when_loc', [2451545, F, g, false]],
    ['lun_occult_when_glob', [2451545, 4, null, F, 0, false]], ['lun_occult_when_loc', [2451545, 4, null, F, g, false]],
    ['lun_occult_where', [2451545, 4, null, F]],
  ];
  const message = (fn: () => unknown) => { try { fn(); return 'no error'; } catch (e) { return `${(e as Error).constructor.name}: ${(e as Error).message}`; } };
  it('throw the same TypeErrors as sweph', () => {
    for (const [name, args] of cases) {
      const r = (ref as any)[name], o = (ours as any)[name];
      expect(message(() => o(...args.slice(0, -1))), name).toBe(message(() => r(...args.slice(0, -1))));
      for (let i = 0; i < args.length; i++) {
        const bad = [...args];
        bad[i] = typeof args[i] === 'string' || args[i] === null ? 5 : 'x';
        expect(message(() => o(...bad)), `${name} arg ${i + 1}`).toBe(message(() => r(...bad)));
      }
    }
  });
});

// --- algorithm alone ---------------------------------------------------------------------

describe('with sweph positions (algorithm differences only)', () => {
  it('global solar and lunar times', async () => {
    const { swephEngine } = await import('./eclipse-sweph-engine.ts');
    const { setEngine, createAstronomyEngine } = await import('../src/engine/index.ts');
    setEngine(swephEngine());
    try {
      for (const t of starts(12, 1950, 2050)) {
        const a = ref.sol_eclipse_when_glob(t, F, 0, false), b = ours.sol_eclipse_when_glob(t, F, 0, false);
        const at = date(a.data[0]!);
        expect(b.flag, at).toBe(a.flag);
        sameTime('[sweph pos] solar glob max (s)', a.data[0]!, b.data[0]!, 3, at);
        sameTime('[sweph pos] solar glob local noon (s)', a.data[1]!, b.data[1]!, 3, at);
        for (const k of [2, 3]) sameTime('[sweph pos] solar glob begin/end (s)', a.data[k]!, b.data[k]!, 20, at);
        const la = ref.lun_eclipse_when(t, F, 0, false), lb = ours.lun_eclipse_when(t, F, 0, false);
        sameTime('[sweph pos] lunar max (s)', la.data[0]!, lb.data[0]!, 3, at);
        for (const k of [2, 3, 4, 5, 6, 7]) sameTime('[sweph pos] lunar contacts (s)', la.data[k]!, lb.data[k]!, 1, at);
      }
    } finally {
      setEngine(createAstronomyEngine());
    }
  });
});
