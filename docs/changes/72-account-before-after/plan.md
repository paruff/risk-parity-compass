# Plan: see what each account holds before and after the trades

**Status:** Accepted
**Spec:** [spec.md](spec.md)

One branch, `feat/72-account-before-after`, and one pull request that delivers the whole issue.

"Case" means a case in the spec's test values. Every test is written first and seen failing.

## Files that change

| File | Change |
|---|---|
| `src/utils/finance.js` | Add `accountChanges`; remove `cashAfterTrades` |
| `src/utils/__tests__/accountChanges.test.js` | New: unit tests and one property test |
| `src/utils/__tests__/cash.test.js`, `accountBalances.test.js` | Checks of `cashAfterTrades` move to the new function's cash row |
| `src/components/AccountChange.jsx` | New: one account's card |
| `src/tabs/TradesTab.jsx` | Use the cards, their introduction, and the new line under "Rebalancing Trades" |
| `src/App.jsx` | Work out the changes when an analysis runs and keep them with the trades; add up cash directly |
| `tests/e2e/account-change.spec.js` | New: end-to-end tests |
| `tests/e2e/cash.spec.js`, `derived-balances.spec.js` | The "Cash after trades" checks read the cash row |
| `docs/prd.md`, `docs/spec.md`, `README.md` | FR-22 to Built, with FR-22a and FR-22b; the component list; one sentence on the cards |

The function is pure: `accountChanges(currentHoldings, balances, prices, trades)`. `balances` is what `accountBalances` returns, so it says whether each account's value comes from shares, a typed balance or an example. It returns a list of accounts, in the app's usual order:

- `account`, `value` and `source`
- `rows`, in the order the spec sets. Each has `name`, `trade` (`{ action, shares }` from the trade list, or `null`), and `before` and `after`, each `{ shares, value, weight }`. Cash and typed balances have no `shares`. A holding with no price has no `value` or `weight`.

## Order of work

### 1. Calculations

- [ ] Write `accountChanges.test.js`:

  | Test | Expected |
  |---|---|
  | Case 1 | All three accounts: every share count, value and weight in the spec's table, in order. Across accounts: SPY $40,000, TLT $35,000, GLD $25,000 |
  | Case 2 | SPY, TLT, VNQ, cash: equal values after the trades go by value before |
  | Case 3 | Traditional: TLT, SPY, then the typed balance, from $120,000 to $0 |
  | Case 3 with the starting examples instead | `source` is `example` in all three accounts |
  | Case 4 | Roth has no trades and the same figures before and after |
  | Case 5 | XYZ above cash, 5 shares both times, no value or weight |
  | An account holding only XYZ | Included, value $0, no `NaN` |
  | An account with nothing in it | Left out |
  | 33.335 shares sold completely | Exactly 0 shares and $0 after, never "-0.00" |
  | Property: random holdings, typed balances, prices and targets | In every account, values add up to its worth before and after; nothing is negative; all accounts together match the targets |

- [ ] Add `accountChanges`. After the trades, a value is the one before plus or minus the trade's exact dollars, and shares are that value divided by the price. Anything within half a cent of zero becomes 0.
- [ ] Remove `cashAfterTrades`. `App.jsx` adds up cash with `holdingsValue`.

### 2. The cards

- [ ] Write `account-change.spec.js`:

  | Test | Expected |
  |---|---|
  | Case 2 | The Taxable card's heading, rows, order and figures; "Sell" and "Buy" with the trade list's share counts; no other cards |
  | Case 3 | "Typed balance" from $120,000 to $0.00 at the bottom of the Traditional card, and the note |
  | A new visitor | "Example balance" in all three cards |
  | Case 4 | "No trades in this account" on the Roth card |
  | Case 5 | XYZ says "No price" twice, with 5.00 sh both times |
  | Case 6 | Cash still $1,000 before and $0.00 after; the "Inputs changed" banner shows |
  | Case 7 | "No trades needed", and no cards |
  | Labels | The introduction above the cards, and "Percentages are of your whole portfolio" in the trade list |
  | A screen reader's view of case 2 | A table named after the account, with column and row headers |
  | 360px wide, then 390px at 130% text size, in case 3 | One card per row, nothing scrolls sideways, no text overlaps |
  | Accessibility check | No violations |

- [ ] `App.jsx`: call `accountChanges` in `runAnalysis`, with the same prices and balances as the trades, and store the result next to them.
- [ ] `AccountChange.jsx`: a table with three columns: holding, before, after. At 480px wide or less, each holding's name goes on a line above its figures, because three columns split amounts such as $661,784 over two lines. The table keeps its roles for screen readers. It does not use the `sd-table` class, whose fixed first column is for wide tables. Colours are those of the existing Buy and Sell labels.
- [ ] `TradesTab.jsx`: replace the old cards. The shared two-column grid never drops to one column, so the cards get their own that does.
- [ ] Update the two "Cash after trades" tests.

### 3. Documents

- [ ] `docs/prd.md`, `docs/spec.md` and `README.md`, as listed above.
- [ ] Commit: `feat: show each account before and after the trades`

## Risks

- **Cards that disagree with the trade list.** Both come from the same trades, and the case 2 test compares the two on the page.
- **Later edits leaking into the cards.** Case 6 covers this. To prove the test works, briefly use the holdings on screen instead of the stored result and see it fail.
- **Big numbers on a phone.** "$104,500 · 87.1%" twice in a row is tight at 360px, so the phone tests use case 3, and a percentage may wrap onto a second line. An amount never does, which a test checks, also with $1,234,567.
- **Size.** The aim is under 400 changed lines, but the tests could take it over. If so, the pull request says by how much and why.

## Proof

- Every test above, seen failing first, and all gates in `AGENTS.md`.
- Screenshots of cases 2 and 3 on desktop and phone, using the made-up figures in the spec.
