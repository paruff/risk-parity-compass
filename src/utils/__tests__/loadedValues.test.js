import { describe, it, expect } from 'vitest';
import { CASH, fmt, heldTickers, oldestQuote, unpricedHoldings, valueByTicker } from '../finance';

// Hand-computed: 100 SPY @ $600 = $60,000 and 200 TLT @ $95 = $19,000.
const prices = { SPY: 600, TLT: 95 };
const taxable = { SPY: 100, TLT: 200, [CASH]: 1000 };
const quote = (price, asOf) => ({ price, asOf });

describe('valueByTicker', () => {
  it('multiplies shares by price and leaves cash out', () => {
    expect(valueByTicker({ Taxable: taxable }, prices)).toEqual({ SPY: 60000, TLT: 19000 });
  });

  it('adds up one ticker held in several accounts', () => {
    const held = { Taxable: taxable, 'Roth IRA': { SPY: 10 } };
    expect(valueByTicker(held, prices)).toEqual({ SPY: 66000, TLT: 19000 });
  });

  it('skips a ticker with no price', () => {
    expect(valueByTicker({ Taxable: { ...taxable, XYZ: 50 } }, prices)).not.toHaveProperty('XYZ');
  });
});

describe('oldestQuote', () => {
  const list = ['SPY', 'TLT'];

  it('names every ticker when the dates match', () => {
    const quotes = { SPY: quote(600, '2026-10-28'), TLT: quote(95, '2026-10-28') };
    expect(oldestQuote(list, quotes)).toEqual({
      asOf: '2026-10-28',
      tickers: ['SPY', 'TLT'],
      mixed: false,
    });
  });

  it('names only the tickers with the oldest date when they differ', () => {
    const quotes = { SPY: quote(600, '2026-10-28'), TLT: quote(95, '2026-12-24') };
    expect(oldestQuote(list, quotes)).toEqual({
      asOf: '2026-10-28',
      tickers: ['SPY'],
      mixed: true,
    });
  });

  it('ignores quotes without a date and tickers outside the list', () => {
    expect(oldestQuote(list, { SPY: quote(600, undefined) })).toBeNull();
    expect(oldestQuote(list, { VNQ: quote(90, '2026-01-02') })).toBeNull();
  });
});

describe('heldTickers', () => {
  it('lists each ticker once across accounts, in the order found', () => {
    const held = { Taxable: { ...taxable, VNQ: 40 }, 'Roth IRA': { VNQ: 1, GLD: 5, SPY: 2 } };
    expect(heldTickers(held)).toEqual(['SPY', 'TLT', 'VNQ', 'GLD']);
  });

  it('leaves out zero shares and cash', () => {
    expect(heldTickers({ Taxable: { SPY: 0, [CASH]: 1000 }, 'Roth IRA': {} })).toEqual([]);
  });
});

describe('unpricedHoldings', () => {
  it('lists held tickers with no price', () => {
    const held = { Taxable: { ...taxable, XYZ: 50 }, 'Roth IRA': { XYZ: 5 } };
    expect(unpricedHoldings(held, prices)).toEqual(['XYZ']);
  });

  it('ignores zero shares and cash', () => {
    expect(unpricedHoldings({ Taxable: { XYZ: 0, [CASH]: 1000 } }, {})).toEqual([]);
  });
});

describe('fmt.day', () => {
  it('formats a calendar date without shifting it', () => {
    expect(fmt.day('2026-10-28')).toBe('Oct 28, 2026');
  });
});
