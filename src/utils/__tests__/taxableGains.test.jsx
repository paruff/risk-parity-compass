// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import TradesTab from '../../tabs/TradesTab';

// Case numbers and figures are from docs/changes/74-purchase-lots/spec.md, worked by hand.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const SPY = [
  { bought: '2019-03-15', shares: 40, cost: 11_200 },
  { bought: '2026-08-10', shares: 60, cost: 38_400 },
];
const TLT = [{ bought: '2021-06-15', shares: 200, cost: 28_000 }];
const trade = (ticker, shares, price, change = {}) => ({
  ticker,
  action: 'SELL',
  account: 'Taxable',
  shares,
  price,
  dollarAmount: shares * price,
  currentWeight: 0.6,
  targetWeight: 0.5,
  drift: 0.1,
  ...change,
});
const SELL_SPY = trade('SPY', 50, 620);
const SELL_TLT = trade('TLT', 100, 93);

let root;
afterEach(() => act(() => root.unmount()));
function show(props) {
  const el = document.createElement('div');
  root = createRoot(el);
  act(() =>
    root.render(
      <TradesTab
        S={{ pill: () => ({}) }}
        analysisState="done"
        accountChanges={[]}
        threshold={0.05}
        trades={[SELL_SPY]}
        lots={{ SPY }}
        lotsToCheck={false}
        sellFirst="oldest"
        onSellFirst={() => {}}
        soldFrom={{ SPY: 100, TLT: 200 }}
        soldAt={{ SPY: 620, TLT: 93 }}
        taxRates={{ income: null, longTerm: null, separately: false }}
        today="2026-12-26"
        {...props}
      />
    )
  );
  const text = node => node.textContent.replace(/\s+/g, ' ').trim();
  const card = el.querySelector('[data-testid="taxable-gains"]');
  return {
    el,
    card,
    // One list per row: long-term, short-term and overall, or the one message.
    rows: [...(card?.querySelectorAll('tbody tr') ?? [])].map(r =>
      [...r.querySelectorAll('td')].map(c => text(c.querySelector('[data-part="amount"]') ?? c))
    ),
    column: [...el.querySelectorAll('[data-part="gain"]')].map(text),
    says: card ? text(card) : '',
  };
}
const WASH = 'No purchase that this app knows about would spoil these losses.';

describe('gains on the Trades tab', () => {
  it('shows case 1, oldest shares first', () => {
    const { rows, column, says } = show();
    expect(rows).toEqual([
      ['+$13,600', '−$200.00', '+$13,400'],
      ['+$13,600', '−$200.00', '+$13,400'], // the total of one sale
    ]);
    expect(column).toEqual(['+$13,400']);
    expect(says).toContain(WASH);
  });

  it('shows case 2, highest-cost shares first', () => {
    const { rows, column } = show({ sellFirst: 'highest' });
    expect(rows[0]).toEqual(['$0.00', '−$1,000', '−$1,000']);
    expect(column).toEqual(['−$1,000']);
  });

  it('shows case 3, with a cost for only some of the shares sold', () => {
    const { rows, column, says } = show({ lots: { SPY: [SPY[0]] } });
    expect(rows[0]).toEqual(['+$13,600', '$0.00', '+$13,600']);
    expect(column).toEqual(['+$13,600 for 40 of 50 shares']);
    expect(says).toContain('For 40 of 50 shares. The other 10 have no recorded cost.');
    expect(says).toContain('The total leaves out shares with no recorded cost.');
    expect(says).not.toContain(WASH);
  });

  it('says what it assumes when lots cover the sale but not every share held', () => {
    const { says, column } = show({ soldFrom: { SPY: 120 } });
    expect(column).toEqual(['+$13,400']);
    expect(says).toContain(
      'Some shares you hold have no recorded cost. This assumes they are sold last.'
    );
  });

  it.each([
    ['case 4', { soldFrom: { SPY: 80 } }, 'your lots have 20 more shares than you hold'],
    ['case 5', { lots: {} }, 'no lots recorded'],
    ['an unanswered import', { lotsToCheck: true }, 'choose whether to keep your lots'],
  ])('gives no figure for %s', (_, props, reason) => {
    const { rows, column, says } = show(props);
    expect(rows).toHaveLength(1); // no total
    expect(rows[0]).toHaveLength(1);
    expect(rows[0][0]).toContain(`Unknown: ${reason}`);
    expect(column).toEqual(['Unknown']);
    expect(says).not.toMatch(/[+−]\$/);
  });

  it('adds up case 8, and leaves out a sale it knows nothing about', () => {
    const trades = [SELL_SPY, SELL_TLT];
    expect(show({ trades, lots: { SPY, TLT } }).rows).toEqual([
      ['+$13,600', '−$200.00', '+$13,400'],
      ['−$4,700', '$0.00', '−$4,700'],
      ['+$8,900', '−$200.00', '+$8,700'],
    ]);
    act(() => root.unmount());
    const { rows, says } = show({ trades, lots: { TLT } });
    expect(rows.at(-1)).toEqual(['−$4,700', '$0.00', '−$4,700']);
    expect(says).toContain('The total leaves out 1 sale with an unknown gain.');
  });

  it('shows gains only for sales in the taxable account', () => {
    const trades = [
      trade('SPY', 50, 620, { action: 'BUY' }),
      trade('SPY', 50, 620, { account: 'Roth IRA' }),
    ];
    const { card, column } = show({ trades });
    expect(card).toBeNull();
    expect(column).toEqual(['–', '–']);
  });

  it('passes on the choice of which shares to sell first', () => {
    const onSellFirst = vi.fn();
    const { card } = show({ onSellFirst });
    const select = card.querySelector('select');
    act(() => {
      select.value = 'highest';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onSellFirst).toHaveBeenCalledWith('highest');
  });
});
