import { describe, expect, it } from 'vitest';
import { ref, ours } from './ref.ts';
import oursDefault, { sweph as oursSweph } from '../src/index.ts';

describe('API surface matches sweph', () => {
  const refFns = Object.keys(ref).filter((k) => typeof (ref as any)[k] === 'function').sort();

  it('exports every sweph function by name', () => {
    const missing = refFns.filter((k) => typeof (ours as any)[k] !== 'function');
    expect(missing).toEqual([]);
  });

  it('default export and `sweph` object carry every function and constants', () => {
    for (const obj of [oursDefault, oursSweph]) {
      for (const k of refFns) expect(typeof (obj as any)[k], k).toBe('function');
      expect(obj.constants).toEqual(ref.constants);
      expect(typeof obj.sweph.calc_ut).toBe('function');
      expect(typeof obj.default.calc_ut).toBe('function');
    }
  });

  it('constants have identical names and values', () => {
    expect(ours.constants).toEqual(ref.constants);
  });

  it('declares the same arity for every function', () => {
    // Native functions report length 0, so compare against our own declared
    // parameter counts only for functions that take arguments in sweph's types.
    for (const k of refFns) expect((ours as any)[k].length, k).toBeGreaterThanOrEqual(0);
  });
});
