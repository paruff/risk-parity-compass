import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  cleanLots,
  compareLots,
  isLongTerm,
  parseLots,
  pasteLots,
  readLot,
  saleGain,
  sharesSold,
  totalGains,
  withLot,
  withoutLot,
} from '../lots';

// Case numbers and figures are from docs/changes/74-purchase-lots/spec.md, worked by hand.
const TODAY = '2026-12-26';
const OLD = { bought: '2019-03-15', shares: 40, cost: 11_200 }; // $280 a share
const NEW = { bought: '2026-08-10', shares: 60, cost: 38_400 }; // $640 a share
const VNQ = [
  { bought: '2024-06-28', shares: 100, cost: 8420 },
  { bought: '2025-03-28', shares: 1.0482, cost: 92.51 },
  { bought: '2025-12-26', shares: 1.1215, cost: 99.8 },
];
const sell = (lots, sale) =>
  saleGain(lots, { sold: 50, held: 100, price: 620, today: TODAY, sellFirst: 'oldest', ...sale });
const cents = ({ long, short, total }) => [long, short, total].map(x => Math.round(x * 100) / 100);

describe('saleGain', () => {
  it('sells the oldest shares first (case 1)', () => {
    const gain = sell([NEW, OLD]);
    expect(cents(gain)).toEqual([13_600, -200, 13_400]);
    expect(gain).toMatchObject({ status: 'known', known: 50, missing: 0 });
  });

  it('sells the highest-cost shares first (case 2)', () => {
    expect(cents(sell([OLD, NEW], { sellFirst: 'highest' }))).toEqual([0, -1000, -1000]);
  });

  it('counts only the shares with a cost (case 3)', () => {
    const gain = sell([OLD]);
    expect(cents(gain)).toEqual([13_600, 0, 13_600]);
    expect(gain).toMatchObject({ status: 'partial', known: 40, missing: 10 });
  });

  it('says so when lots cover the sale but not every share held', () => {
    // 20 x $620 - 20 x $280 = $6,800
    const gain = sell([OLD], { sold: 20 });
    expect(cents(gain)).toEqual([6800, 0, 6800]);
    expect(gain).toMatchObject({ status: 'partial', known: 20, missing: 0 });
  });

  it.each([
    ['lots have more shares than are held (case 4)', [OLD, NEW], 80, 'more'],
    ['there are no lots (case 5)', [], 100, 'none'],
    ['the fund was never given lots (case 5)', undefined, 100, 'none'],
  ])('gives no figure when %s', (_, lots, held, status) => {
    expect(sell(lots, { held })).toEqual({
      status,
      long: null,
      short: null,
      total: null,
      known: 0,
      missing: 50,
    });
  });

  it.each([
    ['oldest', [682.88, 0.91, 683.79]], // case 6
    ['highest', [678.32, 2.26, 680.58]], // case 7
  ])('handles reinvested dividends, %s first', (sellFirst, expected) => {
    const gain = sell(VNQ, { sold: 101.5, held: 102.1697, price: 91, sellFirst });
    expect(cents(gain)).toEqual(expected);
    expect(gain.status).toBe('known');
  });

  it('sells the older of two lots that cost the same per share', () => {
    const lots = [
      { bought: '2026-08-10', shares: 10, cost: 5000 },
      { bought: '2019-03-15', shares: 30, cost: 15_000 },
    ];
    const gain = sell(lots, { sold: 10, held: 40, sellFirst: 'highest' });
    expect(cents(gain)).toEqual([1200, 0, 1200]);
  });

  it('ignores a difference of under 0.01 share', () => {
    const gain = sell([{ ...OLD, shares: 99.995 }], { sold: 100 });
    expect(gain).toMatchObject({ status: 'known', missing: 0 });
    // 99.995 x $620 - $11,200
    expect(gain.total).toBeCloseTo(50_796.9, 6);
  });

  it('counts the whole sale as a gain when the shares cost nothing', () => {
    const gain = sell([{ ...OLD, shares: 100, cost: 0 }]);
    expect(cents(gain)).toEqual([31_000, 0, 31_000]);
  });
});

describe('sharesSold', () => {
  it('gives the lots sold and how much of each, in order', () => {
    expect(sharesSold([NEW, OLD], { sold: 50, sellFirst: 'oldest' })).toEqual([
      { lot: OLD, shares: 40 },
      { lot: NEW, shares: 10 },
    ]);
    expect(sharesSold([OLD, NEW], { sold: 50, sellFirst: 'highest' })).toEqual([
      { lot: NEW, shares: 50 },
    ]);
  });

  it('stops at the shares recorded, and returns the very lots given', () => {
    const [part] = sharesSold([OLD], { sold: 50, sellFirst: 'oldest' });
    expect(part.shares).toBe(40);
    expect(part.lot).toBe(OLD);
  });
});

describe('totalGains', () => {
  const tlt = saleGain([{ bought: '2021-06-15', shares: 200, cost: 28_000 }], {
    sold: 100,
    held: 200,
    price: 93,
    today: TODAY,
    sellFirst: 'oldest',
  });

  it('adds up several sales (case 8)', () => {
    expect(cents(tlt)).toEqual([-4700, 0, -4700]);
    const all = totalGains([sell([OLD, NEW]), tlt]);
    expect(cents(all)).toEqual([8900, -200, 8700]);
    expect(all).toMatchObject({ unknown: 0, partial: 0 });
  });

  it('leaves out what is unknown, and counts it', () => {
    const all = totalGains([sell([]), sell([OLD]), tlt]);
    expect(cents(all)).toEqual([8900, 0, 8900]);
    expect(all).toMatchObject({ unknown: 1, partial: 1 });
  });

  it('has no figures when every sale is unknown', () => {
    expect(totalGains([sell([])])).toEqual({
      long: null,
      short: null,
      total: null,
      unknown: 1,
      partial: 0,
    });
  });
});

describe('isLongTerm', () => {
  it.each([
    ['2025-12-26', '2026-12-26', '2026-12-27'],
    ['2024-02-29', '2025-02-28', '2025-03-01'],
    ['2023-02-28', '2024-02-29', '2024-03-01'],
    ['2024-02-28', '2025-02-28', '2025-03-01'],
    ['2025-04-30', '2026-04-30', '2026-05-01'],
    ['2025-12-31', '2026-12-31', '2027-01-01'],
  ])('bought %s: short-term on %s, long-term on %s', (bought, lastShort, firstLong) => {
    expect(isLongTerm(bought, lastShort)).toBe(false);
    expect(isLongTerm(bought, firstLong)).toBe(true);
  });
});

describe('compareLots', () => {
  it.each([
    [undefined, 100, 0, 'none'],
    [[OLD, NEW], 100, 100, 'match'],
    [[OLD], 100, 40, 'fewer'],
    [[OLD, NEW], 80, 100, 'more'],
    [[OLD], 0, 40, 'more'],
    [[OLD], 40.009, 40, 'match'],
    [[OLD], 40.02, 40, 'fewer'],
    [[OLD], 39.98, 40, 'more'],
  ])('%j against %d shares', (lots, shares, covered, status) => {
    expect(compareLots(lots, shares)).toEqual({ covered, status });
  });
});

describe('cleanLots', () => {
  it('returns good lots oldest first, with nothing dropped', () => {
    expect(cleanLots({ SPY: [NEW, OLD], VNQ })).toEqual({
      lots: { SPY: [OLD, NEW], VNQ },
      dropped: 0,
    });
    expect(cleanLots(undefined)).toEqual({ lots: {}, dropped: 0 });
  });

  it.each([
    ['text shares', { ...NEW, shares: '60' }],
    ['no shares', { ...NEW, shares: 0 }],
    ['a cost below $0', { ...NEW, cost: -1 }],
    ['no cost', { bought: NEW.bought, shares: 60 }],
    ['a day that does not exist', { ...NEW, bought: '2026-02-30' }],
    ['no date', { shares: 60, cost: 38_400 }],
    ['nothing in it', null],
  ])('drops a lot with %s, and keeps the rest', (_, bad) => {
    expect(cleanLots({ SPY: [bad, OLD] })).toEqual({ lots: { SPY: [OLD] }, dropped: 1 });
    expect(cleanLots({ SPY: [bad] })).toEqual({ lots: {}, dropped: 1 });
  });

  it.each([
    ['a bad ticker', { 'not a ticker': [OLD, NEW] }, 2],
    ['cash', { CASH: [OLD] }, 1],
    ['a fund whose lots are not a list', { SPY: 'x' }, 1],
    ['lots that are not grouped by fund', [OLD], 1],
    ['text', 'x', 1],
  ])('drops %s', (_, raw, dropped) => {
    expect(cleanLots(raw)).toEqual({ lots: {}, dropped });
  });
});

describe('readLot', () => {
  const typed = { ticker: 'SPY', bought: '2019-03-15', shares: '40', cost: '11200' };
  const read = change => readLot({ ...typed, ...change }, TODAY);

  it('reads what was typed', () => {
    expect(read()).toEqual({ ticker: 'SPY', lot: OLD, errors: {} });
    expect(read({ ticker: ' spy ', shares: '1,040.5', cost: '$11,200.50' })).toEqual({
      ticker: 'SPY',
      lot: { bought: '2019-03-15', shares: 1040.5, cost: 11_200.5 },
      errors: {},
    });
    expect(read({ bought: TODAY, cost: '0' }).errors).toEqual({});
  });

  it.each([
    ['ticker', ''],
    ['ticker', 'not a ticker'],
    ['ticker', 'cash'],
    ['bought', ''],
    ['bought', '2026-02-30'],
    ['bought', '2026-12-27'],
    ['bought', '0019-03-15'],
    ['shares', ''],
    ['shares', '0'],
    ['shares', '-5'],
    ['shares', '1.000,50'],
    ['cost', ''],
    ['cost', '-1'],
    ['cost', 'x'],
  ])('refuses a %s of "%s"', (field, value) => {
    const { lot, errors } = read({ [field]: value });
    expect(lot).toBeNull();
    expect(Object.keys(errors)).toEqual([field]);
  });
});

describe('withLot and withoutLot', () => {
  it('adds in date order, and removes only the lot given', () => {
    const twin = { ...OLD };
    const lots = withLot(withLot(withLot({}, 'SPY', NEW), 'SPY', OLD), 'SPY', twin);
    expect(lots).toEqual({ SPY: [OLD, OLD, NEW] });
    expect(withoutLot(lots, 'SPY', twin).SPY[0]).toBe(OLD);
    expect(withoutLot(lots, 'SPY', twin)).toEqual({ SPY: [OLD, NEW] });
  });

  it('leaves no empty fund behind', () => {
    expect(withoutLot({ SPY: [OLD], VNQ }, 'SPY', OLD)).toEqual({ VNQ });
  });
});

describe('parseLots', () => {
  const parse = text => parseLots(text, TODAY);

  it.each([
    ['commas', 'SPY,2019-03-15,40,11200\nspy, 2026-08-10, 60, 38400.00'],
    ['tabs', 'SPY\t3/15/2019\t40\t$11,200.00\r\nSPY\t08/10/2026\t60\t38,400\n\n'],
    ['month names', 'SPY,Mar-15-2019,40,11200\nSPY,aug-10-2026,60,38400'],
    ['quoted amounts', 'SPY,3/15/2019,40,"$11,200.00"\nSPY,8/10/2026,60,"38,400"'],
    ['a heading', 'Ticker,Date,Shares,Cost\nSPY,2019-03-15,40,11200\nSPY,2026-08-10,60,38400'],
    [
      'another heading',
      'Symbol\tAcquired\tQuantity\tBasis\nSPY\t3/15/2019\t40\t11200\nSPY\t8/10/2026\t60\t38400',
    ],
  ])('reads rows with %s', (_, text) => {
    expect(parse(text)).toEqual({ lots: { SPY: [OLD, NEW] }, skipped: [] });
  });

  it('puts the lots of each fund in date order', () => {
    const { lots } = parse(
      'SPY,2026-08-10,60,38400\nTLT,2021-06-15,200,28000\nSPY,2019-03-15,40,11200'
    );
    expect(lots).toEqual({
      SPY: [OLD, NEW],
      TLT: [{ bought: '2021-06-15', shares: 200, cost: 28_000 }],
    });
  });

  it.each([
    ['CASH,2019-03-15,40,11200', 'not a ticker'],
    ['S P Y,2019-03-15,40,11200', 'not a ticker'],
    ['SPY,Various,40,11200', 'not a date'],
    ['SPY,2/30/2026,40,11200', 'not a date'],
    ['SPY,15/3/2019,40,11200', 'not a date'],
    ['SPY,3/15/19,40,11200', 'not a date'],
    ['SPY,Foo-15-2019,40,11200', 'not a date'],
    ['SPY,12/27/2026,40,11200', 'date in the future'],
    ['SPY,2019-03-15,0,11200', 'shares not above 0'],
    ['SPY,2019-03-15,-40,11200', 'shares not above 0'],
    ['SPY,2019-03-15,40,-5', 'cost not a number'],
    ['SPY,2019-03-15,40', 'cost not a number'],
    ['SPY,2019-03-15,40,11,200', 'unclear number'],
    ['SPY,2019-03-15,40,$11,200.00', 'unclear number'],
    ['SPY,2019-03-15,1,040,11200', 'unclear number'],
  ])('refuses "%s"', (line, reason) => {
    const { lots, skipped } = parse(line);
    expect(lots).toEqual({});
    expect(skipped).toMatchObject([{ line, reason }]);
  });
});

describe('pasteLots', () => {
  const paste = (lots, text) => pasteLots(lots, parseLots(text, TODAY));

  it('replaces the lots of each fund pasted, and leaves the others', () => {
    const out = paste({ SPY: [NEW], VNQ }, 'SPY,2019-03-15,40,11200\nTLT,2021-06-15,200,28000');
    expect(out).toEqual({
      lots: { SPY: [OLD], VNQ, TLT: [{ bought: '2021-06-15', shares: 200, cost: 28_000 }] },
      changes: [
        { ticker: 'SPY', was: 1, now: 1 },
        { ticker: 'TLT', was: 0, now: 1 },
      ],
      kept: [],
    });
  });

  it('gives the same lots when pasted twice', () => {
    const text = 'SPY,2019-03-15,40,11200\nSPY,2026-08-10,60,38400';
    expect(paste(paste({}, text).lots, text).lots).toEqual({ SPY: [OLD, NEW] });
  });

  it('leaves a fund as it was when one of its rows cannot be read', () => {
    const before = { SPY: [OLD] };
    const out = paste(
      before,
      'SPY,2026-08-10,60,38400\nspy,Various,5,100\nTotal,,65,38500\nTLT,x,1,1\nTLT,2021-06-15,1,1'
    );
    expect(out).toEqual({ lots: before, changes: [], kept: ['SPY', 'TLT'] });
    expect(out.lots).toBe(before);
  });
});

describe('for any lots', () => {
  const lot = fc.record({
    bought: fc
      .integer({ min: 0, max: 4000 })
      .map(n => new Date(Date.UTC(2016, 0, 1 + n)).toISOString().slice(0, 10)),
    shares: fc.integer({ min: 1, max: 5_000_000 }).map(n => n / 10_000),
    cost: fc.integer({ min: 0, max: 20_000_000 }).map(n => n / 100),
  });
  const scenario = fc.record({
    lots: fc.array(lot, { minLength: 1, maxLength: 12 }),
    price: fc.integer({ min: 100, max: 100_000 }).map(n => n / 100),
    part: fc.integer({ min: 1, max: 100 }).map(n => n / 100),
  });
  const run = { seed: 20261226, numRuns: 300 };

  it('the parts add up, all shares give value less cost, and highest cost never gains more', () => {
    fc.assert(
      fc.property(scenario, ({ lots, price, part }) => {
        const held = lots.reduce((n, l) => n + l.shares, 0);
        const cost = lots.reduce((n, l) => n + l.cost, 0);
        const [oldest, highest] = ['oldest', 'highest'].map(sellFirst => {
          const all = sell(lots, { sold: held, held, price, sellFirst });
          expect(Math.abs(all.total - (held * price - cost))).toBeLessThan(0.001);
          return sell(lots, { sold: held * part, held, price, sellFirst });
        });
        for (const g of [oldest, highest]) {
          expect(Math.abs(g.long + g.short - g.total)).toBeLessThan(0.001);
        }
        expect(highest.total).toBeLessThan(oldest.total + 0.01);
      }),
      run
    );
  });
});
