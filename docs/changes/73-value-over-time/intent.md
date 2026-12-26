# Intent: see how my portfolio's value has changed

**Status:** Accepted
**Issue:** [#73](https://github.com/paruff/risk-parity-compass/issues/73)

## Problem

The app shows what my portfolio is worth now and keeps no record. When I come back a month later I can't tell whether it went up or down, or whether that came from prices or from money I added.

Example: I have 100 SPY, 200 TLT, 100 VNQ and $1,000 in cash. A month later I have added $5,000 in cash, and prices have moved.

| | First visit | A month later | Change |
|---|---|---|---|
| SPY, 100 shares | $600: $60,000 | $620: $62,000 | +$2,000 |
| TLT, 200 shares | $95: $19,000 | $93: $18,600 | −$400 |
| VNQ, 100 shares | $90: $9,000 | $91: $9,100 | +$100 |
| Cash | $1,000 | $6,000 | +$5,000 |
| **Total** | **$89,000** | **$95,700** | **+$6,700** |

The portfolio is up $6,700, but only $1,700 of that is from prices. Today the app shows $95,700 and nothing else.

## Two ways to do it

They answer different questions.

| | Values saved as I use the app | Today's shares at past prices |
|---|---|---|
| Question | What was my portfolio worth on that date? | What would today's holdings have been worth then? |
| Starts | Empty, and grows from the first visit | Two years of daily history at once |
| Deposits, sales and rebalancing | Included | Ignored |
| Accuracy | The total the app showed that day | Too low for funds that pay dividends |

The last row comes from the bundled prices, which are adjusted for dividends. BIL, a Treasury-bill fund, trades close to $91 all year, but its file says $88.07 for a year ago. That suits measuring returns, as the app does now, but it is not what the shares were worth. The Risk Parity Targets tab already shows how the target mix would have performed.

## Proposed outcome

I can see my portfolio's total on the dates I used the app, and how much of each change came from prices and how much from changes to my holdings. Serves O9 through FR-23.

## Who and what it affects

- Anyone who comes back to the app to track their portfolio.
- Saved data, for the first time as a history: it goes in the browser and in exported plan files, which would show past holdings to anyone given the file.
- No existing number changes.

## Constraints

- Nothing leaves the browser.
- Example balances are never saved as my history, and neither is a total with a holding left out because it has no price.
- A saved value never changes afterwards, even when prices are refreshed.
- I can delete one saved value, or all of them.
- An older plan opens as before, with an empty history. A damaged history never costs me my holdings.
- With one saved value there is no change to show, and the app says so.
- Every figure in the chart is also available as text, and it is readable on a phone.
- Gains and losses for tax are [#74](https://github.com/paruff/risk-parity-compass/issues/74). This is not a rate of return.

## Questions, answered by the owner on 2026-12-26

- **Which of the two:** values saved as I use the app. It is the only one that shows what really happened, though the chart starts empty.
- **When a value is saved:** automatically, at most once for each day prices were collected, keeping the last total of that day.
- **Trying things out:** saving stops when a scenario is loaded, the app says so, and it starts again when I confirm that these are my holdings. Edits made by hand count as real.
- **The split between prices and holdings:** included, by saving the shares and prices behind each total.
- **Where it goes:** on the Current Holdings tab, under the total.
