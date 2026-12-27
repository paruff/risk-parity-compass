import { existsSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { addDays, cleanTaxRates, lossCandidates, sameFund, taxSaved, washSale } from '../harvest';
import sameIndex from '../same-index.json';

// Case numbers and figures are from docs/changes/75-loss-harvesting/spec.md, worked by hand.
const TODAY = '2026-12-27';
const OLD = { bought: '2019-03-15', shares: 40, cost: 11_200 }; // $280 a share
const AUGUST = { bought: '2026-08-10', shares: 60, cost: 38_400 }; // $640 a share
const DECEMBER = { bought: '2026-12-10', shares: 10, cost: 6300 }; // $630 a share
const TLT = { bought: '2021-06-15', shares: 200, cost: 28_000 }; // $140 a share
const PRICES = { SPY: 620, VOO: 570, TLT: 93 };
const RATES = { income: 0.22, longTerm: 0.15, separately: false };
const IRA = 'Traditional IRA / 401k';

const buy = (ticker, shares, account = 'Roth IRA') => ({
  action: 'BUY',
  ticker,
  shares,
  account,
  price: PRICES[ticker],
});
const sharesOf = lots =>
  Object.fromEntries(
    Object.entries(lots).map(([t, l]) => [t, l.reduce((n, x) => n + x.shares, 0)])
  );
const candidates = (lots, trades = [], more = {}) =>
  lossCandidates({ lots, held: sharesOf(lots), prices: PRICES, trades, today: TODAY, ...more });
const check = (sold, { lots = {}, trades = [], ...more } = {}) =>
  washSale(sold, { lots, trades, prices: PRICES, today: TODAY, ...more });

const cents = x => (x === null ? null : Math.round(x * 100) / 100);
// Loss, gone, postponed, then the tax saved against gains and against income.
const figures = ({ loss, gone, postponed }, rates = RATES) => {
  const saved = taxSaved(loss - gone - postponed, rates);
  return [loss, gone, postponed, saved.gains, saved.income].map(cents);
};

describe('lossCandidates', () => {
  it('lists a lot at a loss, and not one at a gain (case 1)', () => {
    const { rows, total } = candidates({ SPY: [OLD, AUGUST] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ticker: 'SPY', lot: AUGUST, long: false });
    expect(figures(rows[0])).toEqual([1200, 0, 0, 180, 264]);
    expect(figures(total)).toEqual([1200, 0, 0, 180, 264]);
  });

  it('marks what a suggested IRA purchase would lose for good (case 2)', () => {
    const { rows } = candidates({ SPY: [OLD, AUGUST] }, [buy('SPY', 20)]);
    expect(figures(rows[0])).toEqual([1200, 400, 0, 120, 176]);
    expect(rows[0].matches).toEqual([
      {
        ticker: 'SPY',
        lot: AUGUST,
        shares: 20,
        loss: 400,
        effect: 'gone',
        fund: 'same',
        purchase: { ticker: 'SPY', shares: 20, account: 'Roth IRA', bought: null },
        until: '2027-01-27',
      },
    ]);
  });

  it('marks a lot bought in the last 30 days, unless that is sold too (case 3)', () => {
    const { rows, total } = candidates({ SPY: [OLD, AUGUST, DECEMBER] });
    expect(rows.map(r => r.lot)).toEqual([AUGUST, DECEMBER]); // largest loss first
    expect(figures(rows[0])).toEqual([1200, 0, 200, 150, 220]);
    expect(rows[0].matches).toMatchObject([
      { shares: 10, purchase: { bought: '2026-12-10', account: 'Taxable' }, until: '2027-01-10' },
    ]);
    expect(figures(rows[1])).toEqual([100, 0, 0, 15, 22]);
    expect(figures(total)).toEqual([1300, 0, 0, 195, 286]);
  });

  it('adds a recent lot and a suggested purchase together (case 4)', () => {
    const { rows, total } = candidates({ SPY: [OLD, AUGUST, DECEMBER] }, [buy('SPY', 20)]);
    expect(figures(rows[0])).toEqual([1200, 400, 200, 90, 132]);
    expect(figures(rows[1])).toEqual([100, 100, 0, 0, 0]);
    expect(figures(total)).toEqual([1300, 400, 0, 135, 198]);
    expect(total.matches.map(m => m.lot)).toEqual([AUGUST]);
  });

  it('converts a nearly identical fund by value (case 5)', () => {
    const { rows } = candidates({ SPY: [OLD, AUGUST] }, [buy('VOO', 10, IRA)]);
    expect(figures(rows[0])).toEqual([1200, 183.87, 0, 152.42, 223.55]);
    expect(rows[0].matches).toMatchObject([{ fund: 'similar', purchase: { ticker: 'VOO' } }]);
  });

  it('adds up the losses of several funds (cases 6 and 8)', () => {
    const { rows, total } = candidates({ SPY: [OLD, AUGUST], TLT: [TLT] });
    expect(rows.map(r => r.ticker)).toEqual(['TLT', 'SPY']);
    expect(rows[0].long).toBe(true);
    expect(figures(rows[0])).toEqual([9400, 0, 0, 1410, 660]);
    expect(figures(total)).toEqual([10_600, 0, 0, 1590, 660]);
  });

  it('uses one purchase once across two similar funds', () => {
    // VOO: 10 x ($600 - $570) = $300 of loss. Bought first, so 10 VOO ($5,700) are matched first,
    // which leaves 20 - 5,700 / 620 = 10.8065 SPY for the SPY lot, at $20 a share.
    const voo = { bought: '2025-01-02', shares: 10, cost: 6000 };
    const { rows, total } = candidates({ SPY: [AUGUST], VOO: [voo] }, [buy('SPY', 20)]);
    expect(rows.map(r => cents(r.gone))).toEqual([400, 300]);
    expect(cents(total.gone)).toBe(516.13);
  });

  it('leaves out a loss under one cent', () => {
    const lots = cost => ({ SPY: [{ bought: '2025-01-02', shares: 1, cost }] });
    expect(candidates(lots(620.009)).rows).toEqual([]);
    expect(candidates(lots(620.01)).rows).toHaveLength(1);
  });

  it('leaves out a fund whose lots exceed the shares held, or with no price, and says why', () => {
    const lots = { SPY: [OLD, AUGUST], TLT: [TLT], ABC: [TLT] };
    const { rows, leftOut } = candidates(lots, [], { held: { SPY: 80, TLT: 200, ABC: 200 } });
    expect(rows.map(r => r.ticker)).toEqual(['TLT']);
    expect(leftOut).toEqual([
      { ticker: 'SPY', reason: 'more', excess: 20 },
      { ticker: 'ABC', reason: 'price', excess: 0 },
    ]);
  });

  it('counts shares with no recorded date, in the fund at a loss and in similar ones', () => {
    const held = { SPY: 100, VOO: 5, TLT: 30 };
    const { rows, undated } = candidates({ SPY: [AUGUST] }, [], { held });
    expect(rows).toHaveLength(1);
    expect(undated).toEqual([
      { ticker: 'SPY', shares: 40 },
      { ticker: 'VOO', shares: 5 },
    ]);
  });

  it('gives an empty list with no lots', () => {
    expect(candidates({})).toEqual({
      rows: [],
      total: { loss: 0, gone: 0, postponed: 0, matches: [] },
      checked: 0,
      leftOut: [],
      undated: [],
    });
  });
});

describe('washSale on a suggested sale', () => {
  const lots = { SPY: [OLD, AUGUST] };
  const roth = [buy('SPY', 20)];

  it('checks only the shares sold at a loss (case 9)', () => {
    const sold = [
      { ticker: 'SPY', lot: OLD, shares: 40 },
      { ticker: 'SPY', lot: AUGUST, shares: 10 },
    ];
    expect(check(sold, { lots, trades: roth })).toMatchObject({
      loss: 200,
      gone: 200,
      postponed: 0,
    });
  });

  it('checks a sale of the highest-cost shares (case 10)', () => {
    const sold = [{ ticker: 'SPY', lot: AUGUST, shares: 50 }];
    expect(check(sold, { lots, trades: roth })).toMatchObject({ loss: 1000, gone: 400 });
  });

  it('does not count what is left of the same lot (case 11)', () => {
    const lot = { ...AUGUST, bought: '2026-12-10' };
    const sold = [{ ticker: 'SPY', lot, shares: 50 }];
    expect(check(sold, { lots: { SPY: [lot] } })).toMatchObject({
      loss: 1000,
      gone: 0,
      postponed: 0,
    });
  });

  it('counts what is left of another recent lot', () => {
    // 4 of the December shares are sold and 6 are kept: 6 x $20 = $120.
    const sold = [
      { ticker: 'SPY', lot: AUGUST, shares: 60 },
      { ticker: 'SPY', lot: DECEMBER, shares: 4 },
    ];
    const out = check(sold, { lots: { SPY: [AUGUST, DECEMBER] } });
    expect([out.loss, out.postponed].map(cents)).toEqual([1240, 120]);
  });

  it('matches an IRA purchase before a taxable one made the same day', () => {
    const sold = [{ ticker: 'SPY', lot: AUGUST, shares: 15 }]; // $300 of loss
    const trades = [buy('SPY', 10, 'Taxable'), buy('SPY', 10, IRA)];
    expect(check(sold, { lots, trades })).toMatchObject({ gone: 200, postponed: 100 });
    const bought = { ...DECEMBER, bought: TODAY };
    expect(
      check(sold, { lots: { SPY: [AUGUST, bought] }, trades: [buy('SPY', 10)] })
    ).toMatchObject({ gone: 200, postponed: 100 });
  });

  it('puts the whole loss at risk when a similar fund has no price', () => {
    const sold = [{ ticker: 'SPY', lot: AUGUST, shares: 60 }];
    const out = check(sold, { lots: { ...lots, IVV: [DECEMBER] } });
    expect(out).toMatchObject({ loss: 1200, postponed: 1200 });
  });

  it('ignores suggested sales and unrelated funds', () => {
    const sold = [{ ticker: 'SPY', lot: AUGUST, shares: 60 }];
    const trades = [{ ...buy('SPY', 20), action: 'SELL' }, buy('TLT', 50)];
    expect(check(sold, { lots, trades }).matches).toEqual([]);
  });
});

describe('the 30-day window', () => {
  const postponed = (bought, today) => {
    const recent = { ...DECEMBER, bought };
    const sold = [{ ticker: 'SPY', lot: AUGUST, shares: 60 }];
    return check(sold, { lots: { SPY: [AUGUST, recent] }, today }).postponed;
  };

  it.each([
    ['2026-11-27', TODAY, 200],
    ['2026-11-26', TODAY, 0],
    ['2027-01-30', '2027-03-01', 200], // across the end of February
    ['2027-01-29', '2027-03-01', 0],
    ['2027-02-20', '2027-03-22', 200], // across a clock change
    ['2027-02-19', '2027-03-22', 0],
  ])('bought %s, sold %s', (bought, today, expected) => {
    expect(postponed(bought, today)).toBe(expected);
  });

  it('counts days across months and years', () => {
    expect(addDays('2026-12-27', 31)).toBe('2027-01-27');
    expect(addDays('2026-12-10', 31)).toBe('2027-01-10');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
});

describe('taxSaved', () => {
  it('limits what counts against income, and carries over the rest (cases 6, 7 and 8)', () => {
    expect(taxSaved(9400, RATES)).toEqual({ gains: 1410, income: 660, carried: 6400 });
    expect(taxSaved(9400, { ...RATES, separately: true })).toEqual({
      gains: 1410,
      income: 330,
      carried: 7900,
    });
    expect(taxSaved(10_600, RATES)).toEqual({ gains: 1590, income: 660, carried: 7600 });
  });

  it('gives nothing for a rate that is not set, and $0 for a rate of 0', () => {
    const none = { income: null, longTerm: null, separately: false };
    expect(taxSaved(1200, none)).toEqual({ gains: null, income: null, carried: null });
    expect(taxSaved(1200, { ...RATES, longTerm: 0 })).toEqual({
      gains: 0,
      income: 264,
      carried: 0,
    });
  });
});

describe('cleanTaxRates', () => {
  const none = { income: null, longTerm: null, separately: false };

  it('keeps a rate of 0, which is not the same as one that is not set', () => {
    expect(cleanTaxRates({ ...none, longTerm: 0 })).toEqual({ ...none, longTerm: 0 });
    expect(cleanTaxRates(RATES)).toEqual(RATES);
    expect(cleanTaxRates({ ...none, separately: true })).toEqual({ ...none, separately: true });
  });

  it('leaves out only what is not one of the choices', () => {
    expect(cleanTaxRates({ income: 0.23, longTerm: 0.15, separately: 'yes', x: 1 })).toEqual({
      income: null,
      longTerm: 0.15,
      separately: false,
    });
    expect(cleanTaxRates({ income: '0.22', longTerm: 0.2 }).income).toBe(null);
  });

  it.each([[undefined], [null], ['x'], [[0.22]], [none], [{ income: 22 }]])(
    'gives null when %j has nothing set',
    raw => expect(cleanTaxRates(raw)).toBe(null)
  );
});

describe('the same-index list', () => {
  const funds = sameIndex.groups.flatMap(g => g.funds);

  it('compares funds', () => {
    expect(sameFund('SPY', 'SPY')).toBe('same');
    expect(sameFund('SPY', 'VOO')).toBe('similar');
    expect(sameFund('ABC', 'ABC')).toBe('same');
    expect(sameFund('SPY', 'VTI')).toBe(null);
    expect(sameFund('AGG', 'BND')).toBe(null);
    expect(sameFund('ABC', 'XYZ')).toBe(null);
  });

  it('has a bundled price for every fund, and each fund once', () => {
    expect(funds.length).toBeGreaterThan(0);
    expect(new Set(funds).size).toBe(funds.length);
    expect(funds.filter(t => !existsSync(`public/prices/${t}.json`))).toEqual([]);
  });

  it('gives a source for every fund, and the date checked', () => {
    expect(sameIndex.checked).toMatch(/^\d{4}-\d\d-\d\d$/);
    for (const { index, funds: list, sources } of sameIndex.groups) {
      expect(index).toBeTruthy();
      expect(Object.keys(sources)).toEqual(list);
      for (const url of Object.values(sources)) expect(url).toMatch(/^https:\/\//);
    }
  });
});

describe('for any lots and purchases', () => {
  const day = fc.integer({ min: -60, max: 0 }).map(n => addDays(TODAY, n));
  const fund = fc.constantFrom('SPY', 'VOO');
  const shares = fc.integer({ min: 1, max: 1_000_000 }).map(n => n / 10_000);
  const lot = fc.record({
    ticker: fund,
    lot: fc.record({
      bought: day,
      shares,
      cost: fc.integer({ min: 0, max: 10_000_000 }).map(n => n / 100),
    }),
    part: fc.integer({ min: 0, max: 100 }).map(n => n / 100),
  });
  const trade = fc
    .tuple(fund, shares, fc.constantFrom('Taxable', IRA, 'Roth IRA'))
    .map(args => buy(...args));
  const scenario = fc.record({
    all: fc.array(lot, { minLength: 1, maxLength: 8 }),
    trades: fc.array(trade, { maxLength: 4 }),
    extra: trade,
  });

  it('keeps the four properties', () => {
    let atRisk = 0;
    fc.assert(
      fc.property(scenario, ({ all, trades, extra }) => {
        const lots = { SPY: [], VOO: [] };
        for (const x of all) lots[x.ticker].push(x.lot);
        const sold = all
          .filter(x => x.part > 0)
          .map(x => ({ ticker: x.ticker, lot: x.lot, shares: x.lot.shares * x.part }));
        const out = check(sold, { lots, trades });
        const risk = out.gone + out.postponed;
        if (risk > 0) atRisk += 1;

        expect(risk).toBeLessThanOrEqual(out.loss + 0.001);
        const matched = effect =>
          out.matches.filter(m => m.effect === effect).reduce((n, m) => n + m.loss, 0);
        expect(Math.abs(matched('gone') - out.gone)).toBeLessThan(0.001);
        expect(Math.abs(matched('postponed') - out.postponed)).toBeLessThan(0.001);

        const more = check(sold, { lots, trades: [...trades, extra] });
        expect(more.gone + more.postponed).toBeGreaterThan(risk - 0.001);

        // In dollars, so that both funds can be added up.
        const value = list => list.reduce((n, x) => n + x.shares * PRICES[x.ticker], 0);
        const recent = all
          .filter(x => x.lot.bought >= '2026-11-27')
          .map(x => ({ ticker: x.ticker, shares: x.lot.shares * (1 - x.part) }));
        expect(value(out.matches)).toBeLessThan(value([...recent, ...trades]) + 0.01);
      }),
      { seed: 20261227, numRuns: 300 }
    );
    expect(atRisk).toBeGreaterThan(100); // the scenarios do reach the check
  });
});
