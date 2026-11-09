import { describe, expect, it } from 'vitest';
import { ref, ours, C, sampleJd, both } from './ref.ts';

const SEC = 1 / 86400;

describe('solcross', () => {
  // Sun is ~2" off in the engine: about 50 seconds of time at 1 deg/day.
  it('Sun ingress into every sign, 1900-2100', () => {
    let worst = 0;
    for (const jd of sampleJd(20)) {
      for (let sign = 0; sign < 12; sign++) {
        const x = sign * 30;
        const a = ref.solcross(x, jd, C.SEFLG_SWIEPH), b = ours.solcross(x, jd, C.SEFLG_SWIEPH);
        expect(b.error).toBe('');
        worst = Math.max(worst, Math.abs(a.date - b.date));
      }
    }
    expect(worst / SEC).toBeLessThan(90);
  });

  it('UT variant, flags and odd longitudes', () => {
    const jd = 2451545;
    for (const [x, f] of [[0, 2], [-30, 2], [400, 2], [185.25, 2 | C.SEFLG_TRUEPOS], [90, 2 | C.SEFLG_J2000],
      [45, 2 | C.SEFLG_EQUATORIAL], [45, 2 | C.SEFLG_NOABERR], [10, 0], [10, 256]] as const) {
      expect(Math.abs(ours.solcross(x, jd, f).date - ref.solcross(x, jd, f).date) / SEC, `${x} ${f}`).toBeLessThan(90);
      expect(Math.abs(ours.solcross_ut(x, jd, f).date - ref.solcross_ut(x, jd, f).date) / SEC, `ut ${x} ${f}`).toBeLessThan(90);
    }
  });

  it('barycentric Sun (slow, irregular motion: hours of difference)', () => {
    const f = 2 | C.SEFLG_BARYCTR;
    const a = ref.solcross(10, 2451545, f), b = ours.solcross(10, 2451545, f);
    expect(b.error).toBe('');
    expect(Math.abs(a.date - b.date)).toBeLessThan(0.5);
  });

  it('sidereal zodiac', () => {
    both('set_sid_mode', 1, 0, 0);
    try {
      const f = C.SEFLG_SWIEPH | C.SEFLG_SIDEREAL;
      for (const x of [0, 120, 240]) {
        expect(Math.abs(ours.solcross(x, 2451545, f).date - ref.solcross(x, 2451545, f).date) / SEC).toBeLessThan(90);
      }
    } finally {
      both('set_sid_mode', 0, 0, 0);
    }
  });

  it('missing topo: date one day before the start, with the error', () => {
    const jd = 2451545;
    const a = ref.solcross(0, jd, 2 | C.SEFLG_TOPOCTR), b = ours.solcross(0, jd, 2 | C.SEFLG_TOPOCTR);
    expect(b).toEqual(a);
  });
});

describe('mooncross', () => {
  it('Moon crossings, 1900-2100, within 10 s', () => {
    let worst = 0;
    for (const jd of sampleJd(25)) {
      for (const x of [0, 45, 123.4, 270, 359.9]) {
        worst = Math.max(worst, Math.abs(ours.mooncross(x, jd, 2).date - ref.mooncross(x, jd, 2).date));
        worst = Math.max(worst, Math.abs(ours.mooncross_ut(x, jd, 2).date - ref.mooncross_ut(x, jd, 2).date));
      }
    }
    expect(worst / SEC).toBeLessThan(10);
  });

  it('equatorial (right ascension) crossing', () => {
    const f = 2 | C.SEFLG_EQUATORIAL;
    expect(Math.abs(ours.mooncross(45, 2451545, f).date - ref.mooncross(45, 2451545, f).date) / SEC).toBeLessThan(10);
  });
});

describe('mooncross_node', () => {
  it('next node crossing, longitude at the node', () => {
    let dt = 0, dl = 0;
    for (const jd of sampleJd(40)) {
      const a = ref.mooncross_node(jd, 2), b = ours.mooncross_node(jd, 2);
      dt = Math.max(dt, Math.abs(a.date - b.date));
      dl = Math.max(dl, Math.abs(a.longitude - b.longitude));
      expect(Math.abs(b.latitude)).toBeLessThan(1e-6);
      const c = ref.mooncross_node_ut(jd, 2), d = ours.mooncross_node_ut(jd, 2);
      dt = Math.max(dt, Math.abs(c.date - d.date));
    }
    expect(dt / SEC).toBeLessThan(40);
    expect(dl * 3600).toBeLessThan(30);
  });
});

describe('helio_cross', () => {
  // Slow planets turn small position errors into long time errors:
  // 8" for Uranus is about 3.5 hours.
  const tolSec: Record<number, number> = { 2: 200, 3: 200, 4: 300, 5: 3000, 6: 6000, 7: 15000, 8: 90000, 14: 120 };
  for (const p of [2, 3, 4, 5, 6, 7, 8, 14]) {
    it(`body ${p}, both directions`, () => {
      for (const jd of sampleJd(6)) {
        for (const x of [0, 100, 250]) {
          for (const dir of [0, 1, -1]) {
            const a = ref.helio_cross(p, x, jd, 2, dir), b = ours.helio_cross(p, x, jd, 2, dir);
            expect(b.flag).toBe(a.flag);
            expect(Math.abs(a.date - b.date) / SEC, `${p} ${x} ${dir}`).toBeLessThan(tolSec[p]!);
            if (dir < 0) expect(b.date).toBeLessThan(jd);
            else expect(b.date).toBeGreaterThan(jd);
          }
        }
      }
    });
  }

  it('UT variant and flags', () => {
    const jd = 2451545;
    for (const f of [2, 2 | C.SEFLG_TRUEPOS, 2 | C.SEFLG_J2000, 2 | C.SEFLG_EQUATORIAL, 2 | C.SEFLG_BARYCTR]) {
      expect(Math.abs(ours.helio_cross(4, 100, jd, f, 0).date - ref.helio_cross(4, 100, jd, f, 0).date) / SEC, `${f}`).toBeLessThan(400);
    }
    expect(Math.abs(ours.helio_cross_ut(4, 100, jd, 2, 0).date - ref.helio_cross_ut(4, 100, jd, 2, 0).date) / SEC).toBeLessThan(400);
  });

  it('refuses the Sun, Moon, nodes and apsides with sweph\'s message', () => {
    for (const p of [0, 1, 10, 11, 12, 13, 21, 22]) {
      const a = ref.helio_cross(p, 100, 2451545, 2, 0), b = ours.helio_cross(p, 100, 2451545, 2, 0);
      expect(b.flag).toBe(-1);
      expect(b.error).toBe(a.error);
    }
  });
});
