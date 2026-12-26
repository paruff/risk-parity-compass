# Spec: see what each account holds before and after the trades

**Status:** Accepted
**Intent:** [intent.md](intent.md)

## Requirements

| ID | Requirement | Outcome |
|---|---|---|
| FR-22 | Each account shows the shares, value and share of the account for everything in it, including cash, before and after the suggested trades | O9 |
| FR-22a | Before and after come from the same analysis, and an account is worth the same in both | O7, O9 |
| FR-22b | An account with only a typed or example balance shows that balance before and the funds bought after, and says what this assumes | O7, O9 |

No contract in `docs/spec.md` changes. The suggested trades stay as they are.

## What the code does today

- Under the trade list, each account with trades has a card that repeats them. An account with no trades has no card.
- "Cash after trades" shows only where cash was entered. It uses the cash on screen now with the trades from the last analysis, so editing cash makes it wrong until the next one.
- The trades always invest everything. After them, every account has $0 cash, including the full amount of a typed balance. The card's "add funds" warning can therefore only appear because of the mix-up above.

## Design

### What the user sees

One card per account replaces the cards under the trade list. The Roth IRA from the intent:

```
ROTH IRA                                 $20,000

                 BEFORE            AFTER
TLT              0.00 sh           222.22 sh
Buy 222.22       $0.00 · 0.0%      $20,000 · 100.0%

GLD              40.00 sh          0.00 sh
Sell 40.00       $12,000 · 60.0%   $0.00 · 0.0%

VNQ              80.00 sh          0.00 sh
Sell 80.00       $7,200 · 36.0%    $0.00 · 0.0%

Cash             $800.00 · 4.0%    $0.00 · 0.0%
```

- **Heading:** the account and its value, which is the same before and after.
- **Under each ticker:** "Buy" or "Sell" with the share count from the trade list, or "No trade".
- **Percentages:** each holding's share of that account.
- **Order:** largest value after the trades first, then largest before. Holdings with no price come next, and cash is last. Cash has a row only if the account held some.
- **Which accounts:** each one that is worth something or holds shares, in the app's usual order. One with no trades says "No trades in this account".
- **When no trades are needed:** the tab keeps its current message and shows no cards.

Above the cards:

> **Each account, before and after**
> Percentages are of each account. A single account won't match your targets: the app puts each fund where it is taxed least, so only your whole portfolio does. Trading costs and taxes are not included.

Under the "Rebalancing Trades" title, one new line: "Percentages are of your whole portfolio."

### Special cases

- **Typed balance:** one row, "Typed balance", or "Example balance" for the starting examples. It shows the amount and 100.0% before, and $0.00 and 0.0% after. The funds bought are the other rows, placed above it. A note says: "This assumes the whole balance is available to invest. The app doesn't know what it is invested in now."
- **No price:** the row shows the same shares before and after, with "No price" in place of the value and percentage.
- **Inputs edited after an analysis:** the cards keep the analysis's figures, and the "Inputs changed" banner already asks for a new one. Nothing is mixed.

### Rounding

The share count after the trades is worked out from exact dollars, then rounded for display. The trade list rounds each trade to 0.01 of a share, so adding by hand can differ by 0.01. A holding sold completely always shows 0.00.

### Accessibility

- Each card is a table with column and row headers, so a screen reader says the ticker and "Before" or "After" with each figure.
- "Buy", "Sell" and "No trade" are words. Colour only repeats them.
- Nothing scrolls sideways at 360px wide, or at the largest text size on a 390px phone. Cards are one per row on a phone.

### Code

- `src/utils/finance.js` gains one pure function. It takes the holdings, account values, prices and trades, and returns each account's rows.
- `App.jsx` calls it when an analysis runs and keeps the result beside the trades, so later edits can't change it.
- A new component, `src/components/AccountChange.jsx`, draws one card. `TradesTab.jsx` uses it in place of the old cards.
- `cashAfterTrades` is removed. Its only other use is adding up cash, which needs no trades.

Nothing new is saved, and the CSV and JSON copies don't change.

## Test values

Worked by hand. Funds are placed by the app's existing rule: TLT first, then GLD, then SPY; Roth first, then Traditional, then Taxable. The trade trigger is 5%.

**Case 1.** SPY $600, TLT $90, GLD $300, VNQ $90. Targets: SPY 40%, TLT 35%, GLD 25%. Total $100,000.

| Account | Holding | Before | After |
|---|---|---|---|
| Taxable, $50,000 | SPY | 80 sh, $48,000, 96.0% | **66.67 sh, $40,000, 80.0%** |
| | GLD | 0 | **33.33 sh, $10,000, 20.0%** |
| | Cash | $2,000, 4.0% | **$0, 0.0%** |
| Traditional, $30,000 | TLT | 200 sh, $18,000, 60.0% | **166.67 sh, $15,000, 50.0%** |
| | GLD | 0 | **50 sh, $15,000, 50.0%** |
| | SPY | 20 sh, $12,000, 40.0% | **0** |
| Roth, $20,000 | TLT | 0 | **222.22 sh, $20,000, 100.0%** |
| | GLD | 40 sh, $12,000, 60.0% | **0** |
| | VNQ | 80 sh, $7,200, 36.0% | **0** |
| | Cash | $800, 4.0% | **$0, 0.0%** |

Check: across accounts, after the trades, SPY is $40,000, TLT $35,000 and GLD $25,000, which are the targets.

**Cases 2 to 7.** SPY $600, TLT $95, VNQ $90. SPY and TLT have the same price history, so each target is 50%.

| # | Input | Expected after the trades |
|---|---|---|
| 2 | Taxable: 100 SPY, 200 TLT, 100 VNQ, $1,000 cash. Total $89,000 | SPY **74.17 sh, $44,500, 50.0%**; TLT **468.42 sh, $44,500, 50.0%**; VNQ and cash **0**. In that order |
| 3 | Case 2, plus $120,000 typed for Traditional. Total $209,000 | Traditional: TLT **1,100 sh, $104,500, 87.1%**; SPY **25.83 sh, $15,500, 12.9%**; Typed balance from $120,000 to **$0**, with the note. Taxable: SPY **148.33 sh, $89,000, 100.0%**; the rest **0** |
| 4 | Taxable: 100 SPY. Roth: 200 TLT. Total $79,000 | Roth: TLT stays **200 sh, $19,000, 100.0%**, "No trades in this account". Taxable: SPY **65.83 sh, $39,500, 65.8%**; TLT **215.79 sh, $20,500, 34.2%** |
| 5 | Case 2, plus 5 XYZ with no price | XYZ: **5 sh** before and after, "No price", listed above cash. The other rows don't change |
| 6 | Case 2, then cash edited to $5,000 without a new analysis | Cash still shows **$1,000** before and **$0** after, and the banner shows |
| 7 | Taxable: 50 SPY and $30,000 of TLT (315.79 shares) | No trades needed: the current message, no cards |

For random portfolios, a property test checks that every account's rows add up to its value both before and after, that nothing is negative, and that all accounts together match the targets.

End-to-end tests cover 2 to 7, and also: the table as a screen reader gets it, an accessibility check, and no sideways scrolling on a phone. Tests for "Cash after trades" are updated, because the cash row replaces that line.

## Concerns

- **Cash always ends at $0.** The app has always suggested investing all of it; this makes that plain. Someone who keeps cash on purpose may be surprised. Keeping some back would change the trades, so it would need its own issue.
- **Selling in the Taxable account can be taxed.** The warning at the top of the tab stays. Gains and losses come with [#74](https://github.com/paruff/risk-parity-compass/issues/74).
- **The tab gets longer,** because every holding has a row, not only those traded. The trade list stays at the top.
- **An account holding only shares with no price** is worth $0 but still gets a card, so those shares aren't left out.

## Answers to the intent's open questions

All three were answered by the owner in the intent.
