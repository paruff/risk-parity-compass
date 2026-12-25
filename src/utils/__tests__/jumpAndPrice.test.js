import { describe, it, expect } from 'vitest';
import { accountBalances, valueJump } from '../finance';
import { cleanManualPrices, exportPlan, importPlan } from '../storage';

// Cases from docs/changes/69-derive-balances/spec.md: SPY $600, 200 TLT @ $95, $1,000 cash.
const worth = (SPY, extra = {}, prices = {}) =>
  accountBalances(
    { Taxable: { SPY, TLT: 200, CASH: 1000, ...extra } },
    {},
    { SPY: 600, TLT: 95, ...prices }
  ).Taxable;

describe('valueJump', () => {
  it.each([
    [1000, 620000, true], // case 11: +675%
    [126, 95600, false], // case 12: +19.5%
    [127, 96200, true], // case 13: +20.25%
  ])('100 to %i SPY makes $80,000 into $%i, warn: %s', (shares, after, warn) => {
    expect(worth(100).balance).toBe(80000);
    expect(worth(shares).balance).toBe(after);
    expect(valueJump(80000, after)).toBe(warn);
  });
  it('is quiet at exactly 20%, up or down', () => {
    expect(valueJump(80000, 96000)).toBe(false);
    expect(valueJump(80000, 64000)).toBe(false);
    expect(valueJump(80000, 63999)).toBe(true);
  });
  it('warns when an account falls to nothing, not when it starts from nothing', () => {
    expect(valueJump(80000, 0)).toBe(true);
    expect(valueJump(0, 80000)).toBe(false);
  });
});

describe('a typed price', () => {
  it('cases 15 and 16: values the holding like any other price', () => {
    expect(worth(100, { XYZ: 50 }, { XYZ: 20 })).toMatchObject({ balance: 81000, missing: [] });
    expect(worth(100, { XYZ: 50 }, { XYZ: 22 }).balance).toBe(81100);
  });
});

describe('cleanManualPrices', () => {
  const good = { price: 20, enteredAt: '2026-12-25' };
  it('keeps only valid tickers with a finite price above 0', () => {
    const saved = JSON.parse(
      '{"XYZ":{"price":20,"enteredAt":"2026-12-25"},"A":{"price":"20"},"B":{"price":-1},' +
        '"C":{"price":0},"D":{"price":null},"E":20,"F":null,"not a ticker":{"price":5},' +
        '"__proto__":{"price":5}}'
    );
    expect(cleanManualPrices(saved)).toEqual({ XYZ: good });
    expect(cleanManualPrices({ G: { price: NaN }, H: { price: Infinity } })).toEqual({});
  });
  it('drops a date it cannot show, and keeps the price', () => {
    expect(cleanManualPrices({ XYZ: { price: 20, enteredAt: 'soon' } })).toEqual({
      XYZ: { price: 20, enteredAt: null },
    });
    expect(cleanManualPrices({ XYZ: { price: 20, enteredAt: '2026-99-99' } }).XYZ.enteredAt).toBe(
      null
    );
  });
  it.each([null, undefined, 'x', 5, [good]])('returns nothing for %s', value => {
    expect(cleanManualPrices(value)).toEqual({});
  });
  it('goes through a plan file, without refusing the plan for a bad entry', () => {
    const manualPrices = { XYZ: good, BAD: { price: -5 } };
    expect(importPlan(exportPlan({ manualPrices })).state.manualPrices).toEqual({ XYZ: good });
    expect(importPlan(exportPlan({ tickers: ['SPY'] })).state.manualPrices).toBeUndefined();
  });
});
