# Spec: show what my shares are worth when I open the app

**Status:** Accepted
**Intent:** [intent.md](intent.md)

## Requirements

| ID | Requirement | Outcome |
|---|---|---|
| FR-20 | Current values show on load, and as shares are typed, without Run Analysis | O8 |
| FR-20a | The date the prices were collected is shown, using the oldest when they differ | O8, O7 |
| FR-20b | A missing price, or a holding outside the ticker list, is stated beside the total | O7 |

## What the code does today

- On load, and when the ticker list changes, the app loads a price for every ticker in the list to mark it valid or not. It then discards the price.
- `prices` is filled only by Run Analysis. The Holdings values and the "trades if run now" count both read it.
- "Price data as of" and "Last prices" show the time Run Analysis was clicked. Each price file carries its own date, `asOf`, which is never shown.
- `asOf` is the day the prices were collected, not the trading day of the last close. After a holiday the two differ.

## Design

### What the user sees

**Holdings tab,** once prices load, normally within a second or two of opening:

- Beside each share count: its value, as today after an analysis.
- The value card, now titled "Holdings value": each position, cash and the total. Before an analysis, each position shows its weight without a target, using today's "(target after Run Analysis)" text.
- Under the total, when they apply:
  - "No price for XYZ, so it is not included."
  - "Not included: VNQ, IEF. These are not in your ticker list."

While prices are loading, the card says "Loading prices…" if any shares are entered. It never shows $0 for shares that are waiting for a price.

**Price date,** above the tabs, as soon as prices load:

- All the same: "Prices collected Oct 28, 2026"
- Different: "Prices collected Oct 28, 2026 or later (oldest: SPY)"
- Several share the oldest date: name the first in list order, then "and 2 more".

It covers every ticker in the list that has a price. The sidebar's "Last prices" line becomes "Analysis run at 2:15 PM", which is what it measures.

### What stays the same

- Targets, trades, retirement and the "trades if run now" count appear only after Run Analysis.
- Typed balances and everything that uses them.
- The app requests the same files as before.

### Code

- `App.jsx` gains `loadedQuotes`, `{ [ticker]: { price, asOf } }`, filled by the existing ticker check. It is **separate from `prices`**. If the check filled `prices`, the app would have prices but no targets, and the trade preview would suggest selling everything.
- When a price file fails to load, the check falls back to the last good saved quote, as Run Analysis does. The ticker is still marked as failed.
- Holdings receives `displayPrices`: the loaded price, replaced by the analysis price where there is one, replaced by a manual override above 0 where there is one. Everything else keeps using `prices`.
- `src/utils/finance.js` gains two pure functions:
  - `oldestQuote(tickers, quotes)` returns `{ asOf, tickers, mixed }`, or `null` when no quote has a date.
  - `unpricedHoldings(currentHoldings, tickers, prices)` returns `{ noPrice, notListed }`, each a list of tickers with shares above 0.
- A date such as `2026-10-28` is formatted without converting time zones. Read as midnight UTC, it would show as Oct 27 across the US.

Nothing new is saved, and the saved data format does not change.

## Test values

Worked by hand. Prices: SPY $600.00, TLT $95.00.

| # | Input | Expected |
|---|---|---|
| 1 | Open with 100 SPY, 200 TLT and $1,000 cash saved in Taxable | SPY $60,000, TLT $19,000, total **$80,000**, before any click |
| 2 | Weights in 1 | SPY **75.0%**, TLT **23.8%** (23.75% before rounding) |
| 3 | In 1, change SPY to 110 | SPY $66,000, total **$86,000**, without Run Analysis |
| 4 | 1 plus 50 XYZ, listed but with no price | Total **$80,000**, and the "No price for XYZ" note |
| 5 | 1 plus 40 VNQ, not in the ticker list | Total **$80,000**, and the "Not included: VNQ" note |
| 6 | SPY and TLT both dated 2026-10-28 | "Prices collected Oct 28, 2026" |
| 7 | SPY 2026-10-28, TLT 2026-12-24 | "Prices collected Oct 28, 2026 or later (oldest: SPY)" |
| 8 | 6, with the browser set to Los Angeles time | Still Oct 28 |
| 9 | 1, before Run Analysis | No trade count, no trades, no targets |
| 10 | Override SPY to $610.00 | SPY $61,000, total **$81,000** |

Unit tests cover the two functions. End-to-end tests cover 1, 3, 4, 5, 7, 8 and 9, plus an accessibility check of the Holdings tab with values showing.

## Concerns

- **More mismatch warnings until #69 ships.** The "Check your share counts" warning compares shares with the typed balance. With prices available on load, it will show while someone is still entering their first positions. #69 removes it, so the two should ship close together.
- **The README says every quote carries its snapshot date.** That becomes true with this change. README and `Known Limitations.md` should say "collected", not imply a trading day.
- **Accessibility:** values that update as someone types must not be announced on every keystroke. The two notes are plain text, not alerts.

## Answers to the intent's open questions

Both were answered by the owner in the intent. The wording "collected" and the fallback to a saved quote are calls made here.
