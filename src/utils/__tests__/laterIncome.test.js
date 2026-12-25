import { describe, it, expect } from 'vitest';
import {
  drawdownPath,
  monteCarloWithWithdrawals,
  rollingWithdrawalRates,
  spendPlan,
} from '../withdrawal';

// Worked by hand: $1,000,000, no growth or inflation, $4,000 a month, and $2,500 a month of
// Social Security from year 2. 24 x 4,000 + 336 x 1,500 = 600,000, leaving $400,000 at year 30.
// Without the income, 360 x 4,000 = 1,440,000 empties it.
const flat = Array(360).fill(1e6);
const laterIncome = [{ startsInYears: 2, amount: 2500 }];

describe('income that starts later', () => {
  it('spendPlan lists it, and nets what is already paid', () => {
    const born1961 = {
      monthlySpend: 4000,
      socialSecurityMonthly: 2500,
      socialSecurityStartAge: 67,
      pensionMonthly: 500,
      pensionStartAge: 65,
      birthYear: 1961,
    };
    // 65 in 2026: the pension is being paid, Social Security starts in 2 years.
    expect(spendPlan(born1961, 2026)).toMatchObject({
      currentAge: 65,
      netMonthlySpend: 3500,
      bridgeYears: 2,
      laterIncome,
    });
  });
  it('lowers spending in drawdownPath from the year it starts', () => {
    expect(drawdownPath(flat, 4000, { laterIncome }).terminalReal).toBeCloseTo(4e5, 4);
    expect(drawdownPath(flat, 4000).depletedYear).not.toBeNull();
  });
  it('never lets income above spending add money', () => {
    const big = [{ startsInYears: 2, amount: 9000 }];
    expect(drawdownPath(flat, 4000, { laterIncome: big }).terminalReal).toBeCloseTo(904000, 4);
  });
  it('lowers spending while a guardrail is on', () => {
    // Never below 80% of the start in the first 4 years, so the cut never applies:
    // 24 x 4,000 + 24 x 1,500 = 132,000.
    const r = drawdownPath(flat.slice(0, 48), 4000, { laterIncome, guardrail: 'rpr-80' });
    expect(r.terminalReal).toBeCloseTo(868000, 4);
  });
  it('lowers spending in the Monte Carlo', () => {
    const run = extra =>
      monteCarloWithWithdrawals(
        { A: [1, 1] },
        { A: 1 },
        { A: 0 },
        { A: { A: 1 } },
        {
          simulations: 1,
          steps: 360,
          monthlySpend: 4000,
          inflationRate: 0,
          startingValue: 1e6,
          bootstrap: { A: [0] },
          ...extra,
        }
      );
    expect(run({ laterIncome }).terminalValues[0]).toBeCloseTo(4e5, 4);
    expect(run({}).successRate).toBe(0);
  });
  it('counts toward success, scaled to each window', () => {
    // The same portfolio at twice the price: spend and income scale together.
    const opts = { horizonYears: 30, monthlySpend: 4000, startingValue: 1e6 };
    const doubled = Array(371).fill(2e6);
    expect(rollingWithdrawalRates(doubled, { ...opts, laterIncome }).successRate).toBe(1);
    expect(rollingWithdrawalRates(doubled, opts).successRate).toBe(0);
  });
});
