import { describe, it, expect } from 'vitest';
import { nextFloat, nextInt, pick } from '../../src/core/rng';

function draw5(seed: number): number[] {
  const out: number[] = [];
  let r = seed;
  for (let i = 0; i < 5; i++) {
    const [v, n] = nextFloat(r);
    out.push(v);
    r = n;
  }
  return out;
}

describe('rng', () => {
  it('rng is deterministic', () => {
    expect(draw5(42)).toEqual(draw5(42));
  });

  it('different seeds give different first values', () => {
    expect(draw5(1)[0]).not.toBe(draw5(2)[0]);
  });

  it('nextFloat stays in [0,1)', () => {
    let r = 7;
    for (let i = 0; i < 1000; i++) {
      const [v, n] = nextFloat(r);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      r = n;
    }
  });

  it('nextInt(r,1,6) stays within 1..6 and hits both ends', () => {
    let r = 123;
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const [v, n] = nextInt(r, 1, 6);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
      r = n;
    }
    expect(seen.size).toBe(6);
  });

  it('pick returns an element and advances state', () => {
    const arr = ['a', 'b', 'c'];
    const [v, n] = pick(9, arr);
    expect(arr).toContain(v);
    expect(n).not.toBe(9);
  });
});
