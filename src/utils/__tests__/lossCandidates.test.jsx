// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import TradesTab from '../../tabs/TradesTab';

// Case numbers and figures are from docs/changes/75-loss-harvesting/spec.md, worked by hand.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const OLD = { bought: '2019-03-15', shares: 40, cost: 11_200 };
const AUGUST = { bought: '2026-08-10', shares: 60, cost: 38_400 };
const DECEMBER = { bought: '2026-12-10', shares: 10, cost: 6300 };
const TLT = { bought: '2021-06-15', shares: 200, cost: 28_000 };
const PRICES = { SPY: 620, VOO: 570, TLT: 93, GLD: 400, GLDM: 80 };
const trade = (action, ticker, shares, account) => ({
  action,
  ticker,
  shares,
  account,
  price: PRICES[ticker],
  dollarAmount: shares * PRICES[ticker],
  currentWeight: 0.6,
  targetWeight: 0.5,
  drift: 0.1,
});
const buy = (ticker, shares, account = 'Roth IRA') => trade('BUY', ticker, shares, account);
const NO_RATES = { income: null, longTerm: null, separately: false };
const RATES = { income: 0.22, longTerm: 0.15, separately: false };
const SELL_SPY = trade('SELL', 'SPY', 50, 'Taxable');

let root;
afterEach(() => act(() => root.unmount()));
function show(props) {
  const el = document.createElement('div');
  root = createRoot(el);
  const lots = props.lots ?? { SPY: [OLD, AUGUST] };
  act(() =>
    root.render(
      <TradesTab
        S={{ pill: () => ({}) }}
        analysisState="done"
        accountChanges={[]}
        threshold={0.05}
        trades={[]}
        lots={lots}
        lotsToCheck={false}
        sellFirst="oldest"
        onSellFirst={() => {}}
        soldFrom={Object.fromEntries(
          Object.entries(lots).map(([t, l]) => [t, l.reduce((n, x) => n + x.shares, 0)])
        )}
        soldAt={PRICES}
        taxRates={NO_RATES}
        onTaxRates={() => {}}
        today="2026-12-27"
        {...props}
      />
    )
  );
  const text = node => node.textContent.replace(/\s+/g, ' ').trim();
  const card = el.querySelector('[data-testid="loss-candidates"]');
  const gains = el.querySelector('[data-testid="taxable-gains"]');
  return {
    card,
    says: card ? text(card) : '',
    gains: gains ? text(gains) : '',
    gainRows: [...(gains?.querySelectorAll('tbody tr') ?? [])].map(text),
    // One per row: the lot, its loss, the part at risk, and why.
    rows: [...(card?.querySelectorAll('tbody tr') ?? [])].map(r => [
      text(r.querySelector('th')),
      ...[...r.querySelectorAll('[data-part="amount"]')].map(text),
      ...[...r.querySelectorAll('li')].map(text),
    ]),
  };
}
const LOT = 'SPY, 60 shares Bought Aug 10, 2026, short-term';
const TOTAL = 'Total, if you sell all of these';
const ROTH_20 =
  'The app suggests buying 20 SPY in your Roth IRA. The loss on 20 shares would be gone for good, unless you wait until Jan 27, 2027 to buy.';

describe('losses on the Trades tab', () => {
  it('lists a loss with nothing found against it, never as safe (case 1)', () => {
    const { rows, says } = show({});
    expect(rows).toEqual([
      [LOT, '−$1,200', 'None found'],
      [TOTAL, '−$1,200', 'None found'],
    ]);
    expect(says).toContain("This app can't see everything.");
    for (const check of ['IRA or 401(k)', 'reinvested dividends', 'spouse', 'nearly identical']) {
      expect(says).toContain(check);
    }
    expect(says).not.toMatch(/\bsafe\b/i);
  });

  it('says why a loss would be gone, and until when to wait (case 2)', () => {
    const { rows } = show({ trades: [buy('SPY', 20)] });
    expect(rows).toEqual([
      [LOT, '−$1,200', '−$400.00', ROTH_20],
      [TOTAL, '−$1,200', '−$400.00'],
    ]);
  });

  it('says when a loss would only be postponed (cases 3 and 4)', () => {
    const recent =
      'You bought 10 SPY on Dec 10, 2026. The loss on 10 shares would be postponed, unless you sell those too or wait until Jan 10, 2027 to sell.';
    const lots = { SPY: [OLD, AUGUST, DECEMBER] };
    const december = 'SPY, 10 shares Bought Dec 10, 2026, short-term';
    expect(show({ lots }).rows).toEqual([
      [LOT, '−$1,200', '−$200.00', recent],
      [december, '−$100.00', 'None found'],
      [TOTAL, '−$1,300', 'None found'],
    ]);
    act(() => root.unmount());
    expect(show({ lots, trades: [buy('SPY', 20)] }).rows).toEqual([
      [LOT, '−$1,200', '−$600.00', recent, ROTH_20],
      [
        december,
        '−$100.00',
        '−$100.00',
        'The app suggests buying 20 SPY in your Roth IRA. The loss on 10 shares would be gone for good, unless you wait until Jan 27, 2027 to buy.',
      ],
      [TOTAL, '−$1,300', '−$400.00'],
    ]);
  });

  it('says a suggested purchase in the taxable account only postpones a loss', () => {
    const { rows } = show({ trades: [buy('SPY', 1, 'Taxable')] });
    expect(rows[0].at(-1)).toBe(
      'The app suggests buying 1 SPY in your taxable account. The loss on 1 share would be postponed, unless you wait until Jan 27, 2027 to buy.'
    );
  });

  it('says a similar fund may count (case 5)', () => {
    const { rows } = show({ trades: [buy('VOO', 10, 'Traditional IRA / 401k')] });
    expect(rows[0]).toEqual([
      LOT,
      '−$1,200',
      '−$183.87',
      'The app suggests buying 10 VOO in your Traditional IRA / 401k. SPY and VOO both follow the S&P 500 index, so it may count as the same fund. If it does, the loss on 9.19 shares would be gone for good, unless you wait until Jan 27, 2027 to buy.',
    ]);
    act(() => root.unmount());
    const lots = { GLD: [{ bought: '2025-01-02', shares: 10, cost: 5000 }] };
    const gold = show({ lots, trades: [buy('GLDM', 10)] });
    expect(gold.rows[0].at(-1)).toContain('GLD and GLDM both follow the price of gold, so');
  });

  it('puts the largest loss first, and says when a lot is long-term (case 8)', () => {
    const { rows } = show({ lots: { SPY: [OLD, AUGUST], TLT: [TLT] } });
    expect(rows.map(r => r.slice(0, 2))).toEqual([
      ['TLT, 200 shares Bought Jun 15, 2021, long-term', '−$9,400'],
      [LOT, '−$1,200'],
      [TOTAL, '−$10,600'],
    ]);
  });

  it('names what it leaves out, and shares with no recorded date', () => {
    const { rows, says } = show({
      lots: { SPY: [OLD, AUGUST], TLT: [TLT], ABC: [TLT] },
      soldFrom: { SPY: 80, TLT: 240, ABC: 200 },
    });
    expect(rows).toHaveLength(2);
    expect(says).toContain(
      'SPY: your lots have 20 more shares than you hold. Update them on the Current Holdings tab.'
    );
    expect(says).toContain('ABC: no price in this analysis.');
    expect(says).toContain(
      "40 of your TLT shares have no recorded date, so this app can't tell whether you bought them in the last 30 days."
    );
  });

  it('says so when no lot is at a loss, but not about funds it could not check', () => {
    expect(show({ lots: { SPY: [OLD] } }).says).toContain(
      'None of your lots is at a loss at the prices in this analysis.'
    );
    act(() => root.unmount());
    const some = show({ lots: { SPY: [OLD], TLT: [TLT] }, soldFrom: { SPY: 40, TLT: 100 } });
    expect(some.says).toContain('None of your other lots is at a loss');
    act(() => root.unmount());
    const none = show({ lots: { TLT: [TLT] }, soldFrom: { TLT: 100 } });
    expect(none.says).not.toContain('at a loss at the prices');
    expect(none.says).toContain('100 more shares than you hold');
  });

  it('only asks when it is not known whose lots these are', () => {
    const { rows, says } = show({ lotsToCheck: true });
    expect(rows).toEqual([]);
    expect(says).toBe(
      'Losses you could useChoose whether to keep your lots, on the Current Holdings tab.'
    );
  });

  it('shows no card without lots, or before an analysis', () => {
    expect(show({ lots: {} }).card).toBeNull();
    act(() => root.unmount());
    expect(show({ analysisState: 'idle' }).card).toBeNull();
  });
});

describe('the tax a loss could save', () => {
  const headings = card => [...card.querySelectorAll('thead th')].map(h => h.textContent);
  const amounts = rows => rows.map(r => r.slice(1, 5));

  it('asks for rates first, and then shows a column for each', () => {
    const bare = show({});
    expect(headings(bare.card)).toEqual(['Lot', 'Loss', 'At risk']);
    expect(bare.says).toContain('Choose your rates to see the tax a loss could save.');
    act(() => root.unmount());
    const one = show({ taxRates: { ...NO_RATES, longTerm: 0 } });
    expect(headings(one.card).slice(3)).toEqual(['Saves against long-term gains']);
    expect(amounts(one.rows)[0]).toEqual(['−$1,200', 'None found', '$0.00']);
    expect(one.says).not.toMatch(/Choose your rates|alternatives/);
  });

  it('leaves out what is at risk (cases 1 to 4)', () => {
    expect(amounts(show({ taxRates: RATES }).rows)).toEqual([
      ['−$1,200', 'None found', '$180.00', '$264.00'],
      ['−$1,200', 'None found', '$180.00', '$264.00'],
    ]);
    act(() => root.unmount());
    const two = show({ taxRates: RATES, trades: [buy('SPY', 20)] });
    expect(amounts(two.rows)[0]).toEqual(['−$1,200', '−$400.00', '$120.00', '$176.00']);
    expect(two.says).toContain('The two savings are alternatives, not a sum.');
    act(() => root.unmount());
    const lots = { SPY: [OLD, AUGUST, DECEMBER] };
    expect(amounts(show({ taxRates: RATES, lots, trades: [buy('SPY', 20)] }).rows)).toEqual([
      ['−$1,200', '−$600.00', '$90.00', '$132.00'],
      ['−$100.00', '−$100.00', '$0.00', '$0.00'],
      ['−$1,300', '−$400.00', '$135.00', '$198.00'],
    ]);
  });

  it('limits what counts against income (cases 6, 7 and 8)', () => {
    const lots = { TLT: [TLT] };
    const six = show({ lots, taxRates: RATES });
    expect(amounts(six.rows)[0]).toEqual(['−$9,400', 'None found', '$1,410', '$660.00']);
    expect(six.says).toContain('$6,400 more would carry over');
    expect(six.says).toContain('up to $3,000 of other income a year');
    act(() => root.unmount());
    const seven = show({ lots, taxRates: { ...RATES, separately: true } });
    expect(amounts(seven.rows)[0]).toEqual(['−$9,400', 'None found', '$1,410', '$330.00']);
    expect(seven.says).toContain('$7,900 more would carry over');
    expect(seven.says).toContain('up to $1,500 of other income a year');
    expect(seven.says).not.toContain('$3,000');
    act(() => root.unmount());
    const eight = show({ lots: { SPY: [OLD, AUGUST], TLT: [TLT] }, taxRates: RATES });
    expect(amounts(eight.rows).at(-1)).toEqual(['−$10,600', 'None found', '$1,590', '$660.00']);
    expect(eight.says).toContain('$7,600 more would carry over');
  });

  it('passes on each choice, and can go back to not set', () => {
    const onTaxRates = vi.fn();
    const { card } = show({ onTaxRates, taxRates: RATES });
    const [income, longTerm] = card.querySelectorAll('select');
    const choose = (select, value) =>
      act(() => {
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
    choose(income, '0.24');
    expect(onTaxRates).toHaveBeenLastCalledWith({ ...RATES, income: 0.24 });
    choose(longTerm, '0');
    expect(onTaxRates).toHaveBeenLastCalledWith({ ...RATES, longTerm: 0 });
    choose(longTerm, '');
    expect(onTaxRates).toHaveBeenLastCalledWith({ ...RATES, longTerm: null });
    act(() => card.querySelector('input[type="checkbox"]').click());
    expect(onTaxRates).toHaveBeenLastCalledWith({ ...RATES, separately: true });
  });
});

describe('wash sales on suggested sales', () => {
  const trades = [SELL_SPY, buy('SPY', 20)];

  it('checks only the shares sold at a loss (case 9)', () => {
    const { gainRows } = show({ trades });
    expect(gainRows[1]).toBe(
      'At risk: −$200.00 of the loss. The app suggests buying 20 SPY in your Roth IRA. The loss on 10 shares would be gone for good, unless you wait until Jan 27, 2027 to buy.'
    );
  });

  it('follows the choice of which shares to sell first (case 10)', () => {
    const { gainRows, gains } = show({ trades, sellFirst: 'highest' });
    expect(gainRows[1]).toBe(`At risk: −$400.00 of the loss. ${ROTH_20}`);
    expect(gains).toContain("This app can't see every purchase: check the list below.");
  });

  it('finds nothing when what is left is from the same lot (case 11)', () => {
    const lots = { SPY: [{ ...AUGUST, bought: '2026-12-10' }] };
    const { gains } = show({ lots, trades: [SELL_SPY] });
    expect(gains).not.toContain('At risk');
    expect(gains).toContain(
      "No purchase that this app knows about would spoil these losses. It can't see everything: check the list below."
    );
  });

  it('checks a loss hidden inside an overall long-term gain', () => {
    // 40 at a $13,600 gain and 10 at a $100 loss, both long-term.
    const lots = { SPY: [OLD, { bought: '2020-01-02', shares: 60, cost: 37_800 }] };
    const { gainRows } = show({ lots, trades });
    expect(gainRows[1]).toContain('At risk: −$100.00 of the loss.');
  });

  it('says nothing about wash sales when nothing is sold at a loss', () => {
    const { gains } = show({ lots: { SPY: [OLD] }, soldFrom: { SPY: 100 }, trades });
    expect(gains).not.toMatch(/At risk|check the list below/);
  });
});
