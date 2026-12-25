import { describe, it, expect } from 'vitest';
import { positionDrift } from '../finance';

describe('positionDrift', () => {
  it('flags positions more than 10 points from target', () => {
    // total 100,000: SPY 60,000 (0.60) vs 0.45 => +0.15 warn; TLT 40,000 (0.40) vs 0.55 => -0.15 warn
    const r = positionDrift({ SPY: 60_000, TLT: 40_000 }, 0, { SPY: 0.45, TLT: 0.55 });
    expect(r.map(p => [p.ticker, p.weight, p.delta, p.warn])).toEqual([
      ['SPY', 0.6, expect.closeTo(0.15, 10), true],
      ['TLT', 0.4, expect.closeTo(-0.15, 10), true],
    ]);
  });
  it('counts cash in the denominator', () => {
    // SPY 45,000 of 45,000 + 55,000 cash = 0.45 on a 0.45 target: no drift
    const [spy] = positionDrift({ SPY: 45_000 }, 55_000, { SPY: 0.45 });
    expect(spy.weight).toBeCloseTo(0.45, 10);
    expect(spy.target).toBe(0.45);
    expect(spy.warn).toBe(false);
  });
  it('is quiet within threshold and with nothing held', () => {
    expect(
      positionDrift({ SPY: 50_000, TLT: 50_000 }, 0, { SPY: 0.45, TLT: 0.55 }).some(p => p.warn)
    ).toBe(false);
    expect(positionDrift({}, 0, { SPY: 1 })).toEqual([]);
  });
});
