import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FanChart from '../../components/FanChart';
import rmdTable from '../rmd-tables.json';
import { rollingLongRun } from '../longRun';
import {
  monteCarloWithWithdrawals,
  requiredMinimumDistribution,
  rollingWithdrawalRates,
  yearlyWithdrawals,
} from '../withdrawal';

const TRAD = 'Traditional IRA / 401k';

describe('IRS Uniform Lifetime Table', () => {
  it('matches 26 CFR 1.401(a)(9)-9(c) for every age from 73', () => {
    // prettier-ignore
    const published = [
      26.5, 25.5, 24.6, 23.7, 22.9, 22.0, 21.1, 20.2, 19.4, 18.5, 17.7, 16.8, // 73-84
      16.0, 15.2, 14.4, 13.7, 12.9, 12.2, 11.5, 10.8, 10.1, 9.5, 8.9, 8.4, // 85-96
      7.8, 7.3, 6.8, 6.4, 6.0, 5.6, 5.2, 4.9, 4.6, 4.3, 4.1, 3.9, // 97-108
      3.7, 3.5, 3.4, 3.3, 3.1, 3.0, 2.9, 2.8, 2.7, 2.5, 2.3, 2.0, // 109-120
    ];
    expect(rmdTable.table).toEqual(Object.fromEntries(published.map((d, i) => [73 + i, d])));
  });
  it('gives $59,523.81 at 84 on $1,000,000, and uses the last row past 120', () => {
    expect(requiredMinimumDistribution(84, 1e6, { birthYear: 1955 }).rmd).toBeCloseTo(59523.81, 2);
    expect(requiredMinimumDistribution(123, 1e6, { birthYear: 1955 }).rmd).toBe(500000);
  });
});

describe('yearlyWithdrawals', () => {
  it('takes one year of RMD, not twelve', () => {
    // $48,000 from taxable covers the spend; the RMD is still due: 500,000 / 26.5 = 18,867.92
    const r = yearlyWithdrawals({ Taxable: 1e6, [TRAD]: 5e5, 'Roth IRA': 0 }, 48000, {
      birthYear: 1953,
      currentYear: 2026,
    });
    expect(r.byAccount.Taxable).toBe(48000);
    expect(r.byAccount[TRAD]).toBeCloseTo(18867.92, 2);
    expect(r.totalSpend).toBeCloseTo(66867.92, 2);
  });
  it.each([
    // [birth year, age in 2026, RMD on $500,000]
    [1940, 86, 32894.74], // 500,000 / 15.2
    [1951, 75, 20325.2], // 500,000 / 24.6
    [1954, 72, 0], // starts at 73
    [1959, 67, 0],
  ])('uses the age reached this year: born %i, age %i', (birthYear, _age, rmd) => {
    const r = yearlyWithdrawals({ Taxable: 1e6, [TRAD]: 5e5, 'Roth IRA': 0 }, 48000, {
      birthYear,
      currentYear: 2026,
    });
    expect(r.byAccount[TRAD]).toBeCloseTo(rmd, 2);
  });
  it('waits until 75 for people born in 1960 or later', () => {
    const rmdIn = currentYear =>
      yearlyWithdrawals({ Taxable: 1e6, [TRAD]: 5e5, 'Roth IRA': 0 }, 48000, {
        birthYear: 1960,
        currentYear,
      }).byAccount[TRAD];
    expect(rmdIn(2034)).toBe(0);
    expect(rmdIn(2035)).toBeCloseTo(20325.2, 2);
  });
  it('never plans more in a year than an account holds', () => {
    // $10,000 taxable, then 38,000 of the 48,000 from traditional
    const r = yearlyWithdrawals({ Taxable: 10000, [TRAD]: 5e5, 'Roth IRA': 1e5 }, 48000, {
      birthYear: 1965,
      currentYear: 2026,
    });
    expect(r.byAccount).toEqual({ Taxable: 10000, [TRAD]: 38000, 'Roth IRA': 0 });
  });
  it('fills $44,000 of bracket a year, then taxable', () => {
    const r = yearlyWithdrawals({ Taxable: 5e5, [TRAD]: 5e5, 'Roth IRA': 0 }, 60000, {
      birthYear: 1965,
      currentYear: 2026,
      strategy: 'bracket-fill',
    });
    expect(r.byAccount).toEqual({ Taxable: 16000, [TRAD]: 44000, 'Roth IRA': 0 });
  });
});

describe('short horizons on annual data', () => {
  it('computes a 10-year horizon from 98 years of returns', () => {
    const r = rollingLongRun({ VTI: 0.5, VGIT: 0.5 }, 1e6, {
      horizonYears: 10,
      inflationRate: 0.03,
      annualSpend: 40000,
    });
    // 99 points, 10-point windows: 90 starts. 4% for 10 years never fails.
    expect(r.windowCount).toBe(90);
    expect(r.withheld).toBe(false);
    expect(r.successRate).toBe(1);
  });
  it('finds the rate that empties a flat portfolio in 10 annual withdrawals', () => {
    // No growth, no inflation: 1/10 of the start each year.
    const r = rollingWithdrawalRates(Array(30).fill(1e6), { horizonYears: 10, periodsPerYear: 1 });
    expect(r.swr).toBeCloseTo(0.1, 4);
  });
});

describe('Monte Carlo order of events', () => {
  it('withdraws before growth, as contract 1 says', () => {
    // (1,000,000 - 4,000) x 1.01 = 1,005,960
    const r = monteCarloWithWithdrawals(
      { A: [1, 1] },
      { A: 1 },
      { A: 0 },
      { A: { A: 1 } },
      {
        simulations: 1,
        steps: 1,
        monthlySpend: 4000,
        startingValue: 1e6,
        bootstrap: { A: [1.01 ** 12 - 1] },
      }
    );
    expect(r.terminalValues[0]).toBeCloseTo(1005960, 4);
  });
});

describe('FanChart bands', () => {
  it('draws the top edge of each band at the year it belongs to', () => {
    const bands = {
      p10: [1, 1, 1],
      p25: [2, 2, 2],
      p50: [3, 3, 3],
      p75: [4, 5, 6],
      p90: [5, 7, 10],
    };
    const html = renderToStaticMarkup(<FanChart bands={bands} steps={3} />);
    const paths = [...html.matchAll(/<path d="M([^"]+) Z"/g)].map(m =>
      m[1].split(' L').map(p => p.split(',').map(Number))
    );
    // Plot is 60..580 wide and 20..160 high; the axis tops out at 10 x 1.05.
    const y = v => 160 - (v / 10.5) * 140;
    // Along the bottom left to right, then back along the top from the last year.
    const top = path => path.slice(3).map(([x, yy]) => [x, Number(yy.toFixed(6))]);
    const want = vals => vals.map((v, i) => [[60, 320, 580][i], Number(y(v).toFixed(6))]).reverse();
    expect(top(paths[0])).toEqual(want(bands.p90));
    expect(top(paths[1])).toEqual(want(bands.p75));
  });
});
