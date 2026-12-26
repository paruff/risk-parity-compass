# Intent: see the gain or loss before I sell

**Status:** Accepted
**Issue:** [#74](https://github.com/paruff/risk-parity-compass/issues/74)

## Problem

The app suggests sales in my taxable account without saying what they would cost me in tax. It knows how many shares I hold, but not when I bought them or what I paid.

Example: I hold 100 SPY in my taxable account, now $620 each, from two purchases (called lots):

| Bought | Shares | Paid per share | Cost |
|---|---|---|---|
| Mar 15, 2019 | 40 | $280 | $11,200 |
| Aug 10, 2026 | 60 | $640 | $38,400 |

The app suggests selling 50 SPY for $31,000. What that means for tax depends on which shares are sold:

| Shares sold | Long-term | Short-term | Overall |
|---|---|---|---|
| Oldest first: 40 from 2019 and 10 from 2026 | +$13,600 | −$200 | **+$13,400** |
| Highest cost first: 50 from 2026 | $0 | −$1,000 | **−$1,000** |

It is the same trade, with a $14,400 difference in the gain. Today the app shows neither figure.

## Proposed outcome

I can record the date, shares and cost of what I bought in my taxable account. Each suggested taxable sale then shows its long-term and short-term gain or loss. Serves O11 through FR-24.

## Who and what it affects

- Anyone with a taxable account. Sales in a traditional or Roth IRA have no gain or loss to report, so nothing changes there.
- Saved data and exported plan files, which would now show purchase dates and costs to anyone given the file.
- Which trades are suggested, and their sizes, do not change.
- Harvesting losses ([#75](https://github.com/paruff/risk-parity-compass/issues/75)) and the 0% bracket ([#76](https://github.com/paruff/risk-parity-compass/issues/76)) both build on these lots.

## Constraints

- Nothing leaves the browser.
- Lots are optional. Without them the app works as it does now, and a taxable sale says its gain or loss is unknown.
- A gain is never guessed. If lots cover only some of the shares sold, the app gives the figure for those and says how many have no cost.
- Long-term means held for more than one year. A sale exactly one year after the purchase is still short-term.
- Gains are estimates: they use the app's latest price and assume the sale is made today.
- A loss is shown with a note that a wash sale could disallow it, until #75 checks for that.
- The cost I enter is the one my broker reports, which already includes adjustments such as earlier wash sales.
- An older plan opens as before, with no lots. Damaged lots never cost me my holdings.
- Readable on a phone and by a screen reader.

## Not included

- The tax in dollars, which needs my income: #75 and #76.
- Shares that were inherited or given to me, which follow different date and cost rules.
- The average-cost method, which some brokers use for mutual funds.

## Questions, answered by the owner on 2026-12-26

- **Which shares are sold first:** oldest first, the usual rule when I don't tell my broker which shares to sell. I can switch to highest cost first, which usually gives the smallest gain. The choice must match what I tell my broker.
- **Lots and the share count:** I keep entering shares, and lots are extra detail. When they don't add up to the shares, the app says by how much.
- **After I trade:** I update the lots myself, and the mismatch message reminds me. The app doesn't know which trades I made or at what price.
- **Entering them:** one at a time, or by pasting many rows of ticker, date, shares and total cost.
- **Where they go:** under the taxable account on the Current Holdings tab, closed until opened. Gains appear beside each sale on the Trades tab.
