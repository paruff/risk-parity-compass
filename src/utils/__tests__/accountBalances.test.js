import { describe, it, expect } from 'vitest';
import {
  EXAMPLE_BALANCES,
  accountBalances,
  accountChanges,
  generateTrades,
  taxLocationWaterfall,
} from '../finance';
import { requiredMinimumDistribution } from '../withdrawal';

// Worked by hand in docs/changes/69-derive-balances/spec.md. XYZ has no price.
const prices = { SPY: 600, TLT: 95, VNQ: 90 };
const TRAD = 'Traditional IRA / 401k';
const taxable = { SPY: 100, TLT: 200, CASH: 1000 }; // 60,000 + 19,000 + 1,000 = 80,000
const total = balances => Object.values(balances).reduce((sum, b) => sum + b.balance, 0);

describe('accountBalances', () => {
  it('case 1: shares x price + cash replaces the typed balance', () => {
    const r = accountBalances({ Taxable: taxable }, { Taxable: 50000 }, prices);
    expect(r.Taxable).toEqual({ balance: 80000, source: 'shares', missing: [] });
  });
  it('case 2: an account without shares or cash uses its typed balance', () => {
    const r = accountBalances({ [TRAD]: {} }, { [TRAD]: 120000 }, prices);
    expect(r[TRAD]).toEqual({ balance: 120000, source: 'typed', missing: [] });
  });
  it('case 3: both kinds add up, and an empty account is listed at 0', () => {
    const r = accountBalances({ Taxable: taxable }, { Taxable: 50000, [TRAD]: 120000 }, prices);
    expect(total(r)).toBe(200000);
    expect(r['Roth IRA']).toEqual({ balance: 0, source: 'empty', missing: [] });
  });
  it('case 4: a holding with no price counts as 0 and is named', () => {
    const r = accountBalances({ Taxable: { ...taxable, XYZ: 50 } }, {}, prices);
    expect(r.Taxable).toEqual({ balance: 80000, source: 'shares', missing: ['XYZ'] });
  });
  it('case 5: a holding outside the ticker list counts', () => {
    const r = accountBalances({ Taxable: { ...taxable, VNQ: 40 } }, {}, prices);
    expect(r.Taxable.balance).toBe(83600);
  });
  it('case 6: cash alone replaces the typed balance', () => {
    const r = accountBalances({ Taxable: { CASH: 10000 } }, { Taxable: 50000 }, prices);
    expect(r.Taxable).toEqual({ balance: 10000, source: 'shares', missing: [] });
  });
  it('case 7: untouched example balances count, and are labeled', () => {
    const r = accountBalances({ Taxable: {} }, EXAMPLE_BALANCES, prices);
    expect(total(r)).toBe(100000);
    expect(Object.values(r).map(b => b.source)).toEqual(['example', 'example', 'example']);
  });
  it('case 8: example balances count as 0 once shares are entered anywhere', () => {
    const r = accountBalances({ Taxable: taxable }, EXAMPLE_BALANCES, prices);
    expect(total(r)).toBe(80000);
    expect(r[TRAD]).toEqual({ balance: 0, source: 'empty', missing: [] });
    expect(r['Roth IRA'].source).toBe('empty');
  });
  it('treats the figures as typed once one of them differs', () => {
    const r = accountBalances({}, { ...EXAMPLE_BALANCES, Taxable: 60000 }, prices);
    expect(r[TRAD]).toEqual({ balance: 30000, source: 'typed', missing: [] });
  });
  it('an account holding only unpriced shares is worth 0, not its typed balance', () => {
    const r = accountBalances({ Taxable: { XYZ: 50 } }, { Taxable: 50000 }, prices);
    expect(r.Taxable).toEqual({ balance: 0, source: 'shares', missing: ['XYZ'] });
  });
  it.each([-5000, NaN, '50000', null, undefined, Infinity])(
    'counts a typed balance of %s as 0',
    typed => {
      const r = accountBalances({ Taxable: { SPY: 0 } }, { Taxable: typed }, prices);
      expect(r.Taxable).toEqual({ balance: 0, source: 'empty', missing: [] });
    }
  );
});

describe('figures built on derived balances', () => {
  it('case 9: trades invest what the account is worth, cash included', () => {
    const holdings = { Taxable: taxable };
    const { balance } = accountBalances(holdings, { Taxable: 50000 }, prices).Taxable;
    const target = taxLocationWaterfall(
      { SPY: 0.5, TLT: 0.5 },
      prices,
      { Taxable: balance },
      balance
    );
    const trades = generateTrades(holdings, target, prices, balance, 0.05);
    const by = Object.fromEntries(trades.map(t => [t.ticker, t]));
    // 40,000 each: sell 20,000 of SPY (33.33 shares), buy 21,000 of TLT (221.05 shares)
    expect(by.SPY).toMatchObject({ action: 'SELL', shares: 33.33 });
    expect(by.SPY.dollarAmount).toBeCloseTo(20000, 6);
    expect(by.TLT).toMatchObject({ action: 'BUY', shares: 221.05 });
    expect(by.TLT.dollarAmount).toBeCloseTo(21000, 6);
    const [{ rows }] = accountChanges(
      holdings,
      accountBalances(holdings, {}, prices),
      prices,
      trades
    );
    expect(rows.find(r => r.name === 'Cash').after.value).toBe(0);
  });
  it('case 10: the required distribution uses shares and cash', () => {
    // 400 x 600 + 25,000 = 265,000; / 26.5 = 10,000
    const r = accountBalances({ [TRAD]: { SPY: 400, CASH: 25000 } }, { [TRAD]: 1 }, prices);
    expect(r[TRAD].balance).toBe(265000);
    expect(requiredMinimumDistribution(73, r[TRAD].balance).rmd).toBeCloseTo(10000, 6);
  });
});
