import { describe, expect, it } from 'vitest';
import { ref, ours, C } from './ref.ts';

const same = (name: string, ...args: unknown[]) => {
  const a = (ref as any)[name](...args), b = (ours as any)[name](...args);
  if (typeof a === 'number') expect(b, `${name}(${args})`).toBeCloseTo(a, 9);
  else expect(b, `${name}(${JSON.stringify(args)})`).toEqual(a);
};

describe('angle helpers', () => {
  const vals = [-725.5, -360, -180.0001, -1e-12, 0, 1e-12, 12.3, 179.9999, 180, 359.999999, 360, 1234.5];
  it('degnorm / radnorm', () => { for (const v of vals) { same('degnorm', v); same('radnorm', v / 10); } });
  it('differences and midpoints', () => {
    for (const a of vals) for (const b of [0, 10, 190, 350, -20]) {
      same('difdegn', a, b); same('difdeg2n', a, b); same('deg_midp', a, b);
      same('difrad2n', a / 50, b / 50); same('rad_midp', a / 50, b / 50);
    }
  });
  it('d2l rounds half away from zero', () => { for (const v of [2.5, -2.5, 3.49, -3.51, 0, 1e9 + 0.5]) same('d2l', v); });
});

describe('centisecond helpers', () => {
  const cs = [0, 5, 100, 12345650, 12345678, 4567890, 4500000, 1800000, 129599999, 129600005, 3 * 30 * 360000 - 30];
  it('csnorm / difcsn / difcs2n / csroundsec', () => {
    for (const c of [...cs, -100, -129600001]) { same('csnorm', c); same('csroundsec', Math.abs(c)); }
    for (const a of cs) for (const b of [100, 129599900]) { same('difcsn', a, b); same('difcs2n', a, b); }
  });
  it('string formatters', () => {
    for (const c of cs) {
      same('cs2degstr', c);
      same('cs2lonlatstr', c, 'N', 'S'); same('cs2lonlatstr', -c, 'E', 'W');
      same('cs2timestr', c % 8640000, ':', false); same('cs2timestr', c % 8640000, ':', true);
    }
  });
});

describe('split_deg', () => {
  const S = C;
  const flags = [0, S.SE_SPLIT_DEG_ROUND_SEC, S.SE_SPLIT_DEG_ROUND_MIN, S.SE_SPLIT_DEG_ROUND_DEG,
    S.SE_SPLIT_DEG_ZODIACAL, S.SE_SPLIT_DEG_ZODIACAL | S.SE_SPLIT_DEG_ROUND_SEC,
    S.SE_SPLIT_DEG_ZODIACAL | S.SE_SPLIT_DEG_ROUND_SEC | S.SE_SPLIT_DEG_KEEP_SIGN,
    S.SE_SPLIT_DEG_ROUND_SEC | S.SE_SPLIT_DEG_KEEP_DEG, S.SE_SPLIT_DEG_NAKSHATRA,
    S.SE_SPLIT_DEG_NAKSHATRA | S.SE_SPLIT_DEG_ROUND_MIN];
  const vals = [0, 123.456789, -123.456789, 29.99999, 359.9999, 13.3333334, 200.5, 59.999999];
  it('matches for every flag combination', () => {
    for (const f of flags) for (const v of vals) {
      const a = ref.split_deg(v, f), b = ours.split_deg(v, f);
      expect({ ...b, fraction: 0 }, `split_deg(${v}, ${f})`).toEqual({ ...a, fraction: 0 });
      expect(b.fraction).toBeCloseTo(a.fraction, 6);
    }
  });
});

describe('cotrans', () => {
  it('ecliptic <-> equatorial', () => {
    for (const eps of [23.44, -23.44, 0, 90]) for (const [l, b] of [[10, 5], [200, -60], [359, 89]]) {
      const a = ref.cotrans([l, b, 1.5], eps), o = ours.cotrans([l, b, 1.5], eps);
      o.forEach((x, i) => expect(x).toBeCloseTo(a[i]!, 9));
      const as = ref.cotrans_sp([l, b, 1.5, 1, 0.1, 0.01], eps), os = ours.cotrans_sp([l, b, 1.5, 1, 0.1, 0.01], eps);
      os.forEach((x, i) => expect(x).toBeCloseTo(as[i]!, 9));
    }
  });
});
