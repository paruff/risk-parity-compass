# Spec: account balances come from my shares

**Status:** Accepted
**Intent:** [intent.md](intent.md)

## Requirements

| ID | Requirement | Outcome |
|---|---|---|
| FR-19 | An account with shares or cash is worth shares × price + cash. Targets, trades and retirement all use that value. | O8 |
| FR-19a | An account with no shares and no cash uses its typed balance, labeled as typed. | O8 |
| FR-19b | Every ticker held is priced, not only those in the ticker list. One without a price counts as $0 and says so. | O8, O7 |
| FR-18 (changed) | The 5% mismatch warning is replaced by a warning when an edit makes an account's value jump. | O8 |
| FR-17 (changed) | Cash is part of the derived balance, so it is no longer reconciled against a typed one. | O8 |

## What the code does today

- **Typed balances drive everything.** Targets, trades, required distributions, withdrawals and simulations all read them.
- **New users start with made-up balances:** $50,000, $30,000 and $20,000. Someone who enters shares only in Taxable would still have $50,000 of invented IRA money in their total.
- **Shares can disappear from view.** Only tickers in the ticker list are shown and priced. Loading a template replaces that list, so shares of anything else stay saved but hidden. Typed balances mask this today; with derived balances, the account's value would silently drop.

## Design

### Where each account's value comes from

| The account has | Value | Label |
|---|---|---|
| Any shares or cash above 0 | Shares × price, plus cash | "From your shares" |
| Neither, but a typed balance | The typed balance | "Typed balance" |
| Nothing | $0 | "Nothing entered" |

Shares always win; the two are never added together. The typed balance stays saved behind the shares. Trades for an account with a typed balance treat it as money to invest, as they do today.

A manual price override counts as a price.

### The example balances

The three starting figures are examples, not the user's money. While all three are unchanged and no shares or cash are entered, they are labeled "Example balance" and work as they do now, so a visitor can still click Run Analysis.

They count as $0 as soon as the user enters any shares or cash, or edits any balance. Saved data that still holds all three exact figures is treated the same way.

### What the user sees

- **Sidebar, "Accounts":** each account shows its value and label. The balance box appears only when the account has no shares or cash; otherwise the line reads "$80,000 from your shares". The header total adds up these values.
- **Holdings:** each account heading shows the same value. The "of the balance not entered" and "over the balance" lines go away, as does the comparison with the typed account total.
- **Other holdings:** shares held in a ticker outside the list appear under "Also held here", stay editable, and count toward the value. After an analysis their target is 0%, so the trades suggest selling them. A note says: "Not in your target list. Add it to keep it."
- **Before prices are loaded:** the value reads "Run Analysis to price your shares", never $0. Run Analysis is enabled when any account has shares, cash or a balance.

### A ticker with no price

Any held ticker without a price shows "No price, counted as $0" and a box labeled "Price per share". Typing a price above 0 values the holding at once, marked "Your price, entered Dec 25, 2026".

- **It is saved,** so it does not have to be typed on every visit.
- **It is used only while there is no other price.** Once the app has a price for that ticker, it uses that instead.
- **Held but not in the list:** the analysis continues. Without a price, the account and the header total show "Excludes 1 holding with no price", and no trade is suggested for it. With a typed price it is treated like any other holding outside the list.
- **In the ticker list:** Run Analysis still stops, because a target needs price history and one price is not enough. Today's message, which suggests close matches, gains: "XYZ has no price history, so it can't have a target. Remove it from your list to continue. Your shares stay, under Also held here."

Today a price can be typed only when an older saved price is being used. That box stays as it is.

Pulling prices for tickers outside the bundled set is the follow-up, tracked in [#77](https://github.com/paruff/risk-parity-compass/issues/77).

### Jump warning

When the user leaves a share or cash box, or pastes holdings, compare each account's value before and after.

- **Warn** when an amount that was already above 0 changed, and the account's value moved by more than 20%.
- **Message:** "Taxable went from $80,000 to $620,000 when SPY changed from 100 to 1,000 shares." with an **Undo** button. For a paste: "…when you pasted holdings."
- **Stay quiet** for first-time entries, and when prices are not loaded.
- **Emptying an account** sets its old typed balance to $0, so a figure from the past does not come back. Undo restores both.

The existing warning for a position more than 10 points off target stays, and catches some first-time typing mistakes.

### Code

In `src/utils/finance.js`, pure:

- `accountBalances(currentHoldings, typedBalances, prices)`, where `prices` already includes typed prices for tickers that have no other, returns, per account, `{ balance, source, missing }`. `source` is `'shares'`, `'typed'`, `'example'` or `'empty'`; `missing` lists held tickers with no price.
- `heldTickers(currentHoldings)` returns every ticker with shares above 0, without cash.
- `valueJump(before, after, tolerance = 0.2)` returns whether to warn.
- `validateAccount` is removed, along with its tests.

`App.jsx` keeps the typed balances in `accounts` and passes derived balances everywhere `accounts` and `totalValue` are used today. Run Analysis prices the ticker list plus held tickers, and derives balances from the prices it just fetched. Volatility, correlation and target weights still use only the ticker list. The "inputs changed" check uses share counts, cash, price overrides, and typed balances only where they are in use.

### Saved data

One optional field is added, `manualPrices`: `{ [ticker]: { price, enteredAt } }`. `schemaVersion` stays 2, because older saves simply lack it. It is included in plan files, and on load or import any entry that is not a finite price above 0 is ignored. Derived values are never saved. Old saves, scenarios and plan files load as they are, and their typed balances apply only to accounts without shares or cash.

### Contract to add to `docs/spec.md` §3

> 12. **Account balance:** `Σ shares × price + cash` when the account holds any shares or cash; otherwise the typed balance. Held tickers with no price count as 0 and are always listed beside the total.

## Test values

Worked by hand. Prices: SPY $600.00, TLT $95.00, VNQ $90.00. XYZ has no price.

| # | Input | Expected |
|---|---|---|
| 1 | Taxable: 100 SPY, 200 TLT, $1,000 cash; typed $50,000 | 60,000 + 19,000 + 1,000 = **$80,000**, from shares |
| 2 | Traditional: no shares or cash; typed $120,000 | **$120,000**, typed |
| 3 | 1 and 2 together, Roth empty | Total **$200,000** |
| 4 | 1 plus 50 XYZ | **$80,000**, missing XYZ |
| 5 | 1 plus 40 VNQ, with VNQ not in the ticker list | 80,000 + 3,600 = **$83,600**; trades include selling 40 VNQ |
| 6 | Only cash, $10,000; typed $50,000 | **$10,000**, from shares |
| 7 | Example balances untouched, nothing else entered | Total **$100,000**, example |
| 8 | Example balances, then 1 entered in Taxable | Total **$80,000**; both IRAs $0 |
| 9 | Account 1 alone, target 50% SPY and 50% TLT | Sell $20,000 of SPY (33.33 shares), buy $21,000 of TLT (221.05 shares), cash after trades **$0** |
| 10 | Traditional: 400 SPY and $25,000 cash, age 73, divisor 26.5 | Balance $265,000; required distribution **$10,000** |
| 11 | In 1, SPY 100 → 1,000 | $80,000 → $620,000 (+675%): warn |
| 12 | In 1, SPY 100 → 126 | $95,600 (+19.5%): quiet |
| 13 | In 1, SPY 100 → 127 | $96,200 (+20.25%): warn |
| 14 | In 1, everything cleared | $0, typed balance now $0, warn; Undo gives back $80,000 |
| 15 | 4, with a typed price of $20.00 for XYZ | 80,000 + 1,000 = **$81,000**, nothing missing |
| 16 | 15, after the app gets its own XYZ price of $22.00 | 80,000 + 1,100 = **$81,100**; the typed price is not used |
| 17 | 15, with XYZ in the ticker list, Run Analysis | Stops with the message above; the account still shows **$81,000** |

End-to-end tests cover 1, 5, 8, 11, 14, 15 and 17, a reload, importing an old plan file, and a retirement projection from a typed balance alone. Existing tests that rely on typed balances beside shares are updated to the new rules, not removed.

## Concerns

- **Order of work.** Until [#70](https://github.com/paruff/risk-parity-compass/issues/70) ships, shares have no value until Run Analysis is clicked, and the jump warning cannot work before then. The app already fetches every price on load to check tickers, then discards it, so #70 is small. **Decided: build #70 first.**
- **Numbers will change for existing users** whose typed balance and shares disagree. That is the point, but the first load after the update should say so once: "Account values now come from your shares."
- **$0 for a missing price understates the portfolio,** and so also understates retirement results. The notice must appear beside retirement results too, not only on Holdings.
- **A typed price goes stale.** Its entry date stays beside it.
- **Prices can be days old.** The price date stays visible beside derived values.
- **Selling holdings outside the target list** becomes a visible suggestion, and in a taxable account it may realise a gain. The existing tax reminder on the Trades tab stays, and [#74](https://github.com/paruff/risk-parity-compass/issues/74) will show the amounts.
- **Accessibility:** the jump warning is announced to screen readers, Undo works from the keyboard, and labels do not rely on colour.

## Answers to the intent's open questions

All four were answered by the owner in the intent. On 2026-12-25 the owner also accepted the example balances rule, "Also held here", the 20% threshold, and building #70 first.
