import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  ACCOUNT_TYPES,
  EXAMPLE_BALANCES,
  accountBalances,
  accountChanges,
  generateTrades,
  taxLocationWaterfall,
} from '../finance';

// Worked by hand in docs/changes/72-account-before-after/spec.md. XYZ has no price.
const TRAD = 'Traditional IRA / 401k';
const PRICES = { SPY: 600, TLT: 95, VNQ: 90 };
const HALVES = { SPY: 0.5, TLT: 0.5 };
const HELD = { SPY: 100, TLT: 200, VNQ: 100, CASH: 1000 };
const NOTHING_TYPED = { Taxable: 0, [TRAD]: 0, 'Roth IRA': 0 };

function changes(holdings, { typed = {}, prices = PRICES, weights = HALVES } = {}) {
  const balances = accountBalances(holdings, { ...NOTHING_TYPED, ...typed }, prices);
  const values = Object.fromEntries(ACCOUNT_TYPES.map(a => [a, balances[a].balance]));
  const total = ACCOUNT_TYPES.reduce((t, a) => t + values[a], 0);
  const target = taxLocationWaterfall(weights, prices, values, total);
  const trades = generateTrades(holdings, target, prices, total, 0.05);
  return { list: accountChanges(holdings, balances, prices, trades), trades, total };
}
const named = (list, account) => list.find(a => a.account === account);
// [name, shares, dollars, percent] on one side, rounded as they are on screen.
const side = (account, when) =>
  account.rows.map(({ name, [when]: s }) => [
    name,
    s.shares === undefined ? null : Number(s.shares.toFixed(2)),
    s.value === null ? null : Number(s.value.toFixed(2)),
    s.weight === null ? null : Number((s.weight * 100).toFixed(1)),
  ]);

describe('accountChanges', () => {
  it('case 1: every account, before and after', () => {
    const { list } = changes(
      {
        Taxable: { SPY: 80, CASH: 2000 },
        [TRAD]: { TLT: 200, SPY: 20 },
        'Roth IRA': { GLD: 40, VNQ: 80, CASH: 800 },
      },
      {
        prices: { SPY: 600, TLT: 90, GLD: 300, VNQ: 90 },
        weights: { SPY: 0.4, TLT: 0.35, GLD: 0.25 },
      }
    );
    expect(list.map(a => [a.account, a.value, a.source])).toEqual([
      ['Taxable', 50000, 'shares'],
      [TRAD, 30000, 'shares'],
      ['Roth IRA', 20000, 'shares'],
    ]);
    const [taxable, traditional, roth] = list;
    expect(side(taxable, 'before')).toEqual([
      ['SPY', 80, 48000, 96],
      ['GLD', 0, 0, 0],
      ['Cash', null, 2000, 4],
    ]);
    expect(side(taxable, 'after')).toEqual([
      ['SPY', 66.67, 40000, 80],
      ['GLD', 33.33, 10000, 20],
      ['Cash', null, 0, 0],
    ]);
    expect(side(traditional, 'before')).toEqual([
      ['TLT', 200, 18000, 60],
      ['GLD', 0, 0, 0],
      ['SPY', 20, 12000, 40],
    ]);
    expect(side(traditional, 'after')).toEqual([
      ['TLT', 166.67, 15000, 50],
      ['GLD', 50, 15000, 50],
      ['SPY', 0, 0, 0],
    ]);
    expect(side(roth, 'before')).toEqual([
      ['TLT', 0, 0, 0],
      ['GLD', 40, 12000, 60],
      ['VNQ', 80, 7200, 36],
      ['Cash', null, 800, 4],
    ]);
    expect(side(roth, 'after')).toEqual([
      ['TLT', 222.22, 20000, 100],
      ['GLD', 0, 0, 0],
      ['VNQ', 0, 0, 0],
      ['Cash', null, 0, 0],
    ]);
    const across = name =>
      list.flatMap(a => a.rows).reduce((t, r) => t + (r.name === name ? r.after.value : 0), 0);
    expect(across('SPY')).toBeCloseTo(40000, 6);
    expect(across('TLT')).toBeCloseTo(35000, 6);
    expect(across('GLD')).toBeCloseTo(25000, 6);
  });

  it('case 2: equal values after the trades go by value before, with the trade beside each', () => {
    const { list } = changes({ Taxable: HELD });
    expect(list).toHaveLength(1);
    expect(side(list[0], 'after')).toEqual([
      ['SPY', 74.17, 44500, 50],
      ['TLT', 468.42, 44500, 50],
      ['VNQ', 0, 0, 0],
      ['Cash', null, 0, 0],
    ]);
    expect(list[0].rows.map(r => r.trade)).toEqual([
      { action: 'SELL', shares: 25.83 },
      { action: 'BUY', shares: 268.42 },
      { action: 'SELL', shares: 100 },
      null,
    ]);
  });

  it('case 3: a typed balance becomes the funds bought', () => {
    const { list } = changes({ Taxable: HELD }, { typed: { [TRAD]: 120000 } });
    const traditional = named(list, TRAD);
    expect(traditional.source).toBe('typed');
    expect(side(traditional, 'before')).toEqual([
      ['TLT', 0, 0, 0],
      ['SPY', 0, 0, 0],
      ['Typed balance', null, 120000, 100],
    ]);
    expect(side(traditional, 'after')).toEqual([
      ['TLT', 1100, 104500, 87.1],
      ['SPY', 25.83, 15500, 12.9],
      ['Typed balance', null, 0, 0],
    ]);
    expect(side(named(list, 'Taxable'), 'after')[0]).toEqual(['SPY', 148.33, 89000, 100]);
  });

  it('names the starting examples', () => {
    const { list } = changes({}, { typed: EXAMPLE_BALANCES });
    expect(list.map(a => a.source)).toEqual(['example', 'example', 'example']);
    expect(list.map(a => a.rows.at(-1).name)).toEqual(Array(3).fill('Example balance'));
  });

  it('case 4: an account with no trades stays the same', () => {
    const { list } = changes({ Taxable: { SPY: 100 }, 'Roth IRA': { TLT: 200 } });
    const roth = named(list, 'Roth IRA');
    expect(side(roth, 'before')).toEqual([['TLT', 200, 19000, 100]]);
    expect(side(roth, 'after')).toEqual([['TLT', 200, 19000, 100]]);
    expect(roth.rows[0].trade).toBeNull();
    expect(side(named(list, 'Taxable'), 'after')).toEqual([
      ['SPY', 65.83, 39500, 65.8],
      ['TLT', 215.79, 20500, 34.2],
    ]);
  });

  it('case 5: a holding with no price keeps its shares and has no value', () => {
    const { list } = changes({ Taxable: { XYZ: 5, ...HELD } });
    const unpriced = ['XYZ', 5, null, null];
    expect(side(list[0], 'before')[3]).toEqual(unpriced);
    expect(side(list[0], 'after')[3]).toEqual(unpriced);
    expect(list[0].rows.map(r => r.name)).toEqual(['SPY', 'TLT', 'VNQ', 'XYZ', 'Cash']);
  });

  it('lists an account whose only shares have no price, and leaves out an empty one', () => {
    const { list } = changes({ Taxable: HELD, 'Roth IRA': { XYZ: 5 }, [TRAD]: { SPY: 0 } });
    expect(list.map(a => [a.account, a.value])).toEqual([
      ['Taxable', 89000],
      ['Roth IRA', 0],
    ]);
    expect(side(list[1], 'after')).toEqual([['XYZ', 5, null, null]]);
  });

  it('shows exactly 0 for a holding sold completely', () => {
    const { list, trades } = changes({ Taxable: { SPY: 100, VNQ: 33.335 } });
    expect(trades.find(t => t.ticker === 'VNQ').action).toBe('SELL');
    const { after } = list[0].rows.find(r => r.name === 'VNQ');
    // toBe tells 0 from -0, which would show as "-0.00".
    expect([after.shares, after.value, after.weight].map(n => Object.is(n, 0))).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('keeps every account at its value and the whole portfolio on target', () => {
    const tickers = ['SPY', 'TLT', 'GLD', 'VNQ'];
    const each = arb => fc.record(Object.fromEntries(tickers.map(t => [t, arb])));
    const amount = (min, max) => fc.double({ min, max, noNaN: true });
    const account = fc.record({
      shares: each(fc.oneof(fc.constant(0), amount(0.01, 900))),
      cash: fc.oneof(fc.constant(0), amount(1, 50000)),
      typed: fc.oneof(fc.constant(0), amount(1, 1e6)),
    });
    let traded = 0;
    fc.assert(
      fc.property(
        fc.tuple(account, account, account),
        each(amount(5, 600)),
        fc.tuple(amount(0.1, 1), amount(0.1, 1), amount(0.1, 1)),
        (accounts, prices, [a, b, c]) => {
          const by = f =>
            Object.fromEntries(ACCOUNT_TYPES.map((name, i) => [name, f(accounts[i])]));
          const weights = { SPY: a / (a + b + c), TLT: b / (a + b + c), GLD: c / (a + b + c) };
          const { list, trades, total } = changes(
            by(x => ({ ...x.shares, CASH: x.cash })),
            { typed: by(x => x.typed), prices, weights }
          );
          for (const { value, rows } of list) {
            for (const when of ['before', 'after']) {
              const sum = key => rows.reduce((t, r) => t + r[when][key], 0);
              expect(Math.abs(sum('value') - value)).toBeLessThan(0.05);
              expect(sum('weight')).toBeCloseTo(1, 1);
              expect(rows.every(r => r[when].value >= 0 && !(r[when].shares < 0))).toBe(true);
            }
          }
          if (trades.length === 0) return;
          traded++;
          for (const t of tickers) {
            const after = list
              .flatMap(x => x.rows)
              .reduce((s, r) => s + (r.name === t ? r.after.value : 0), 0);
            expect(Math.abs(after - (weights[t] ?? 0) * total)).toBeLessThan(0.05);
          }
        }
      ),
      { seed: 20261226, numRuns: 200 }
    );
    expect(traded).toBeGreaterThan(100);
  });
});

describe('accountChanges with a cash target', () => {
  it('shows the cash an account ends with, so it is worth the same before and after', () => {
    const { list } = changes(
      { Taxable: { SPY: 100 } },
      { weights: { SPY: 0.9, CASH: 0.1 }, prices: { SPY: 600 } }
    );
    // All $60,000 is in SPY: 100 shares become 90, and $6,000 is left in cash.
    expect(side(named(list, 'Taxable'), 'after')).toEqual([
      ['SPY', 90, 54000, 90],
      ['Cash', null, 6000, 10],
    ]);
    expect(side(named(list, 'Taxable'), 'before')).toEqual([
      ['SPY', 100, 60000, 100],
      ['Cash', null, 0, 0],
    ]);
  });
});
