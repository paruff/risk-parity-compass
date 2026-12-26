import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { accountBalances, EXAMPLE_BALANCES } from '../finance';
import {
  NO_HISTORY,
  addValue,
  cleanHistory,
  clearValues,
  priceDate,
  removeValue,
  scaleOf,
  sinceFirst,
  steps,
  totalOf,
  valueOn,
} from '../history';

// Worked by hand in docs/changes/73-value-over-time/spec.md.
const TRAD = 'Traditional IRA / 401k';
const FIRST = { SPY: 600, TLT: 95, VNQ: 90 };
const NEXT = { SPY: 620, TLT: 93, VNQ: 91 };
const HELD = { SPY: 100, TLT: 200, VNQ: 100, CASH: 1000 };
const [DAY1, DAY2, DAY3] = ['2026-11-26', '2026-12-26', '2027-01-26'];

function on(date, holdings, prices, { typed = {}, previous = null } = {}) {
  // One account's holdings, or several accounts by name.
  const several = Object.values(holdings).every(h => typeof h === 'object');
  const currentHoldings = several ? holdings : { Taxable: holdings };
  const balances = accountBalances(currentHoldings, typed, prices);
  return valueOn(date, { currentHoldings, balances, prices, previous });
}
// The change between two visits, to the cent.
function between(first, second) {
  return Object.fromEntries(
    Object.entries(steps([first, second])[1])
      .filter(([k]) => k !== 'date')
      .map(([k, v]) => [k, Math.round(v * 100) / 100 + 0])
  );
}
const first = on(DAY1, HELD, FIRST);

describe('splitting a change in value', () => {
  it.each([
    ['1: cash added', { ...HELD, CASH: 6000 }, NEXT, [95700, 6700, 1700, 5000]],
    ['4: VNQ sold', { SPY: 100, TLT: 200, CASH: 10100 }, NEXT, [90700, 1700, 1700, 0]],
    [
      '5: VNQ sold, and no longer priced',
      { SPY: 100, TLT: 200, CASH: 10100 },
      { SPY: 620, TLT: 93 },
      [90700, 1700, 1600, 100],
    ],
    [
      '6: a loss and a withdrawal',
      { SPY: 100, TLT: 200, VNQ: 100 },
      { SPY: 540, TLT: 97, VNQ: 85 },
      [81900, -7100, -6100, -1000],
    ],
  ])('case %s', (_, holdings, prices, [total, change, fromPrices, fromHoldings]) => {
    expect(totalOf(first)).toBe(89000);
    const second = on(DAY2, holdings, prices, { previous: first });
    expect(between(first, second)).toEqual({ total, change, fromPrices, fromHoldings });
  });

  it('cases 2 and 3: a third visit, and the whole period', () => {
    const second = on(DAY2, { ...HELD, CASH: 6000 }, NEXT, { previous: first });
    const third = on(
      DAY3,
      { SPY: 105, TLT: 200, VNQ: 100, CASH: 2850 },
      { SPY: 630, TLT: 92, VNQ: 91 },
      { previous: second }
    );
    expect(between(second, third)).toEqual({
      total: 96500,
      change: 800,
      fromPrices: 800,
      fromHoldings: 0,
    });
    const whole = sinceFirst([first, second, third]);
    expect(whole.date).toBe(DAY1);
    expect(whole.change).toBeCloseTo(7500, 6);
    expect(whole.fromPrices).toBeCloseTo(2500, 6);
    expect(whole.fromHoldings).toBeCloseTo(5000, 6);
  });

  it('case 7: a typed balance never changes because of prices', () => {
    const a = on(DAY1, HELD, FIRST, { typed: { [TRAD]: 120000 } });
    const b = on(DAY2, { ...HELD, CASH: 6000 }, NEXT, { typed: { [TRAD]: 125000 }, previous: a });
    expect(totalOf(a)).toBe(209000);
    expect(between(a, b)).toEqual({
      total: 220700,
      change: 11700,
      fromPrices: 1700,
      fromHoldings: 10000,
    });
  });

  it('case 8: a rebalance alone is not a change to holdings', () => {
    const a = on(DAY1, { SPY: 100, TLT: 200 }, FIRST);
    const b = on(DAY2, { SPY: 65, TLT: 433.3333 }, NEXT, { previous: a });
    expect(between(a, b)).toEqual({
      total: 80600,
      change: 1600,
      fromPrices: 1600,
      fromHoldings: 0,
    });
  });

  it('case 9: shares bought between visits gain under holdings', () => {
    const a = on(DAY1, { SPY: 100, CASH: 6100 }, FIRST);
    const b = on(DAY2, { SPY: 110 }, NEXT, { previous: a });
    expect(between(a, b)).toEqual({
      total: 68200,
      change: 2100,
      fromPrices: 2000,
      fromHoldings: 100,
    });
  });

  it('has nothing to compare the first value with', () => {
    expect(steps([first])).toEqual([
      { date: DAY1, total: 89000, change: null, fromPrices: null, fromHoldings: null },
    ]);
    expect(sinceFirst([first])).toBeNull();
    expect(steps([])).toEqual([]);
  });

  it('always adds up, at each step and overall', () => {
    const amount = (min, max) => fc.double({ min, max, noNaN: true });
    const position = fc.tuple(fc.oneof(fc.constant(0), amount(0, 5000)), amount(1, 900));
    const held = fc.dictionary(fc.constantFrom('SPY', 'TLT', 'GLD', 'VNQ'), position);
    const visit = fc.record({ held, cash: amount(0, 1e6), typed: amount(0, 1e6) });
    fc.assert(
      fc.property(fc.array(visit, { minLength: 2, maxLength: 12 }), visits => {
        const values = visits.map((v, i) => ({ date: `2026-01-${10 + i}`, ...v }));
        const all = steps(values);
        all.slice(1).forEach((s, i) => {
          expect(s.fromPrices + s.fromHoldings).toBeCloseTo(s.change, 5);
          expect(all[i].total + s.change).toBeCloseTo(s.total, 5);
        });
        const whole = sinceFirst(values);
        expect(whole.change).toBeCloseTo(all.at(-1).total - all[0].total, 5);
        expect(whole.fromPrices + whole.fromHoldings).toBeCloseTo(whole.change, 4);
      }),
      { seed: 20261226, numRuns: 200 }
    );
  });
});

describe('valueOn', () => {
  it('adds up a ticker held in two accounts, and their cash', () => {
    const holdings = {
      Taxable: { SPY: 60, CASH: 400 },
      'Roth IRA': { SPY: 40, TLT: 10, CASH: 600 },
    };
    expect(on(DAY1, holdings, FIRST)).toEqual({
      date: DAY1,
      held: { SPY: [100, 600], TLT: [10, 95] },
      cash: 1000,
      typed: 0,
    });
  });
  it('keeps the price of a ticker sold since the value before, once', () => {
    const sold = on(DAY2, { SPY: 100, TLT: 200, CASH: 10100 }, NEXT, { previous: first });
    expect(sold.held.VNQ).toEqual([0, 91]);
    const later = on(DAY3, { SPY: 100, TLT: 200, CASH: 10100 }, NEXT, { previous: sold });
    expect(Object.keys(later.held)).toEqual(['SPY', 'TLT']);
  });
  it('ignores a typed balance that shares hide', () => {
    expect(on(DAY1, HELD, FIRST, { typed: { Taxable: 50000 } }).typed).toBe(0);
  });
  it.each([[undefined], [null], [0]])('gives nothing to save when a price is %s', price => {
    // Counted as $0, it would save a total that is too low.
    expect(on(DAY1, { ...HELD, XYZ: 5 }, { ...FIRST, XYZ: price })).toBeNull();
  });
  it.each([
    ['the example balances are in use', {}, EXAMPLE_BALANCES, DAY1],
    ['there is nothing of value', {}, {}, DAY1],
    ['no price has a date', HELD, {}, null],
  ])('gives nothing to save when %s', (_, holdings, typed, date) => {
    expect(on(date, holdings, FIRST, { typed })).toBeNull();
  });
});

describe('priceDate', () => {
  const quotes = { SPY: { asOf: DAY1 }, TLT: { asOf: DAY2 }, GLD: { asOf: DAY3 }, XYZ: null };
  it('is the latest date among what is held, not what is only listed', () => {
    expect(priceDate(['SPY', 'TLT', 'XYZ'], ['GLD'], quotes)).toBe(DAY2);
  });
  it('uses the ticker list when nothing held has a date', () => {
    expect(priceDate(['XYZ'], ['SPY', 'GLD'], quotes)).toBe(DAY3);
    expect(priceDate([], ['XYZ'], quotes)).toBeNull();
  });
});

describe('scaleOf', () => {
  it.each([
    [[89000, 95700], 88000, 96000],
    [[89000, 96500, 95700], 88000, 97000],
    [[1147700, 1268700], 1100000, 1300000],
    [[50, 900], 0, 1000],
    [[80000, 80000], 79000, 81000],
  ])('%j fits between %d and %d', (totals, low, high) => {
    expect(scaleOf(totals)).toEqual({ low, high });
  });
});

describe('the list of values', () => {
  const value = (date, cash) => ({ date, held: {}, cash, typed: 0 });
  const one = addValue(NO_HISTORY, value(DAY2, 100));

  it('keeps the last value of a date', () => {
    expect(addValue(one, value(DAY2, 200)).values).toEqual([value(DAY2, 200)]);
    expect(addValue(one, value(DAY3, 200)).values).toEqual([value(DAY2, 100), value(DAY3, 200)]);
  });
  it('is the same object when there is nothing to save', () => {
    const paused = { ...one, paused: true };
    expect(addValue(one, null)).toBe(one);
    expect(addValue(one, value(DAY2, 100))).toBe(one);
    expect(addValue(one, value(DAY1, 200))).toBe(one);
    expect(addValue(paused, value(DAY3, 200))).toBe(paused);
  });
  it('does not save a deleted value for the current date again, until the next date', () => {
    const two = addValue(one, value(DAY3, 200));
    expect(removeValue(two, DAY2, DAY3)).toEqual({ ...two, values: [value(DAY3, 200)] });
    const without = removeValue(two, DAY3, DAY3);
    expect(without).toEqual({ values: [value(DAY2, 100)], paused: false, skipped: DAY3 });
    expect(addValue(without, value(DAY3, 200))).toBe(without);
    const later = addValue(without, value('2027-01-27', 300));
    expect(later.values.map(v => v.date)).toEqual([DAY2, '2027-01-27']);
    expect(later.skipped).toBeNull();
  });
  it('deletes everything, and stays paused if it was', () => {
    expect(clearValues({ ...one, paused: true }, DAY2)).toEqual({
      values: [],
      paused: true,
      skipped: DAY2,
    });
    expect(clearValues(one, DAY3).skipped).toBeNull();
  });
  it('still adds up after a value in the middle is deleted', () => {
    const second = on(DAY2, { ...HELD, CASH: 6000 }, NEXT, { previous: first });
    const third = on(
      DAY3,
      { ...HELD, CASH: 6000 },
      { SPY: 630, TLT: 92, VNQ: 91 },
      { previous: second }
    );
    const history = [first, second, third].reduce(addValue, NO_HISTORY);
    const [, step] = steps(removeValue(history, DAY2, DAY3).values);
    // 100 x 30 - 200 x 3 + 100 x 1 = 2,500
    expect([step.change, step.fromPrices, step.fromHoldings]).toEqual([7500, 2500, 5000]);
  });
});

describe('cleanHistory', () => {
  const good = { values: [first], paused: true, skipped: DAY2 };

  it('returns good data unchanged, and an empty history when there is none', () => {
    expect(cleanHistory(good)).toEqual({ history: good, damaged: false });
    expect(cleanHistory(undefined)).toEqual({ history: NO_HISTORY, damaged: false });
  });
  it.each([
    ['a date that does not exist', { date: '2026-02-31' }],
    ['a date in another form', { date: '12/26/2026' }],
    ['negative shares', { held: { SPY: [-1, 600] } }],
    ['a price that is text', { held: { SPY: [1, '600'] } }],
    ['a price of 0', { held: { SPY: [1, 0] } }],
    ['no list of holdings', { held: null }],
    ['a missing price', { held: { SPY: [1] } }],
    ['negative cash', { cash: -5 }],
    ['no typed amount', { typed: undefined }],
  ])('drops a value with %s', (_, bad) => {
    const raw = { ...good, values: [{ ...first, date: DAY2, ...bad }, first] };
    expect(cleanHistory(raw)).toEqual({ history: good, damaged: true });
  });
  it('sorts by date, and keeps the later of two values for one date', () => {
    const later = { ...first, date: DAY2 };
    const again = { ...first, cash: 5 };
    const { history, damaged } = cleanHistory({ ...good, values: [later, first, null, again] });
    expect(history.values).toEqual([again, later]);
    expect(damaged).toBe(true);
  });
  it.each([[null], ['text'], [[]], [{ values: 'none' }]])('starts again from %j', raw => {
    expect(cleanHistory(raw)).toEqual({ history: NO_HISTORY, damaged: true });
  });
});
