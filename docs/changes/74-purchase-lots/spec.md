# Spec: see the gain or loss before I sell

**Status:** Accepted
**Intent:** [intent.md](intent.md)

## Requirements

| ID | Requirement | Outcome |
|---|---|---|
| FR-24 | I can record the date, shares and cost of each purchase in my taxable account, one at a time or by pasting many | O11 |
| FR-24a | Each suggested taxable sale shows its estimated long-term and short-term gain or loss, for the oldest or the highest-cost shares | O7, O11 |
| FR-24b | A gain is never guessed: shares with no recorded cost, and lots that don't match my shares, are named | O7, O11 |
| FR-24c | Lots stay in the browser and in plan files I export | O5 |

## Design

### Entering lots

A section at the bottom of the Taxable account card on Current Holdings, closed until opened. Its heading is "Purchase lots (optional)". When something doesn't match, the heading says so while closed: "Purchase lots: 1 fund doesn't match your shares".

Inside, each fund I hold or have lots for has:

- its lots, oldest first: date bought, shares, cost per share, total cost, and Edit and Delete buttons
- one line comparing them with my shares:

| Lots | The line says |
|---|---|
| None | "No lots yet." |
| Same as my shares, within 0.01 | "Matches your 100 shares." |
| Fewer | "Lots cover 40 of your 100 shares." |
| More | "Lots have 20 more shares than you hold. If you sold some, update them here." |

**One at a time:** a form with ticker, date bought, shares and total cost. "Edit" puts a lot back into the form.

**Pasting:** a box that takes rows of ticker, date, shares and total cost, separated by commas or tabs, with or without a heading row. Dates can be `2019-03-15`, `3/15/2019` (month first) or `Mar-15-2019`.

- A paste **replaces** the lots of each fund it contains, and leaves the others alone. After a sale I can paste again from my broker without making duplicates.
- The app says what it did, such as "SPY: 2 lots replaced with 3", with an Undo button.
- Rows it can't read are listed with the reason. If any row for a fund can't be read, that fund's lots are left as they were.

A lot needs a valid ticker (not cash), a date that isn't in the future, more than 0 shares, and a cost of $0 or more.

### On the Trades tab

The trades table gets a column after Amount, "Est. gain or loss", with the overall figure for each taxable sale. Purchases and sales in the other accounts show "–".

A card under the table, "Gains and losses in your taxable account", lists each taxable sale with its long-term, short-term and overall figures, then the totals. It appears only when a taxable sale is suggested, and holds the choice "Sell first: Oldest shares / Highest-cost shares", which is remembered.

| Situation | What is shown |
|---|---|
| Lots cover the sale | The three figures |
| Lots cover fewer shares than I hold | Figures for the sold shares that have a cost, assuming those are sold first: "For 40 of 50 shares. The other 10 have no recorded cost." |
| No lots | "Unknown: no lots recorded", with where to add them |
| More shares in lots than I hold | "Unknown: your lots have 20 more shares than you hold" |

The last row gives no figure because the app can't tell which lots were already sold. Totals leave out what is unknown, and say so.

Under the figures:

- "Estimates, using the prices in this analysis and assuming you sell today. Tell your broker which shares to sell, or it will use its own rule."
- When any figure is a loss: "A loss may not count if you buy the same or a nearly identical fund in any account within 30 days before or after. This app does not check that yet."

The existing line "Consider tax impact of sells in taxable accounts" stays. "Copy trades as CSV" doesn't change.

### How a gain is worked out

For each sale:

1. Put the lots in order. **Oldest:** by date. **Highest cost:** by cost per share, highest first, with the older first when equal.
2. Take shares from each in turn until the sale is filled. Part of a lot has the same part of its cost.
3. Gain = shares × the trade's price − cost.
4. It is long-term when the sale is more than one year after the purchase, otherwise short-term.

Oldest first is the federal rule when the shares sold aren't identified ([26 CFR 1.1012-1(c)](https://www.law.cornell.edu/cfr/text/26/1.1012-1), [IRS Publication 550](https://www.irs.gov/publications/p550)).

**More than one year** means from the day after the anniversary. A lot bought on the last day of a month becomes long-term on the first day of the next month, a year later (bought Apr 30, 2025: long-term from May 1, 2026). This differs only at the end of February, where sources are unclear, so the app takes the later day.

Shares are compared with those the analysis used, so the trades, shares and prices all come from the same moment. Lots and the choice of order take effect at once, without running it again.

### Saved data

Three new fields in the saved plan:

```js
lots: { SPY: [{ bought: '2019-03-15', shares: 40, cost: 11200 }] }, // taxable account only
sellFirst: 'oldest', // or 'highest'
lotsToCheck: false, // true while an import's question about my lots is unanswered
```

- A plan without them opens as before.
- A lot that can't be read is dropped, in the browser or a file, and the rest is kept. In the browser, the existing damage notice names "purchase lots". In a file, the import message says how many were dropped.
- Scenarios don't contain lots, and loading one leaves mine alone. Its shares may differ, and the comparison line then says so.

Importing a plan file:

| The file | My lots |
|---|---|
| Has lots | Replaced by the file's, as holdings are |
| Has none, and I have none | Nothing to do |
| Has none, but I have some | The app asks: "Keep my lots" or "Remove them". Every gain says "Unknown: choose whether to keep your lots" until I do. Reloading asks again |

The question is there because the file's holdings may be someone else's, and my lots would give wrong gains for them. Removing them without asking could lose a lot of typing.

The line beside the export button becomes "Includes your value history and purchase lots."

### Accessibility

- Every box has a label. After adding, editing or deleting, focus moves to a sensible place, and the result is announced.
- "+", "−", "gain" and "loss" carry the direction. Colour only repeats it.
- At 360px wide, or 390px with the largest text, lots and gains use the stacked layout from #72 and #73, and no amount is split. The trades table still scrolls sideways inside its card, so the card below it holds every gain figure.

### Code

- `src/utils/lots.js`, new and pure: read pasted rows, check saved lots, compare with shares, and work out a sale. The caller passes today's date.
- `src/utils/storage.js`: the three fields.
- `src/components/PurchaseLots.jsx` and `src/components/TaxableGains.jsx`, new.
- `src/tabs/HoldingsTab.jsx`, `src/tabs/TradesTab.jsx`, `src/App.jsx`: showing and saving them.
- `docs/spec.md`: a contract for the steps above. `Known Limitations.md`: the harvesting entry is rewritten.

It will be split over several pull requests, set out in the plan.

## Test values

Worked by hand. The sale is on Dec 26, 2026. **SPY lots:** 40 bought Mar 15, 2019 for $11,200; 60 bought Aug 10, 2026 for $38,400. I hold 100 and sell 50 at $620, unless the case says otherwise.

| # | Case | Long-term | Short-term | Overall |
|---|---|---|---|---|
| 1 | Oldest first | **+$13,600** | **−$200** | **+$13,400** |
| 2 | Highest cost first | **$0** | **−$1,000** | **−$1,000** |
| 3 | Only the 2019 lot recorded | **+$13,600** for 40 of 50; 10 with no cost | $0 | **+$13,600** |
| 4 | I hold 80, so lots have 20 too many | Unknown | Unknown | Unknown |
| 5 | No lots | Unknown | Unknown | Unknown |
| 6 | Reinvested dividends, oldest first (below) | **+$682.88** | **+$0.91** | **+$683.79** |
| 7 | The same, highest cost first | **+$678.32** | **+$2.26** | **+$680.58** |
| 8 | Case 1, plus 100 of 200 TLT at $93, from one lot of 200 bought Jun 15, 2021 for $28,000 | **+$8,900** | **−$200** | **+$8,700** |

Case 1: 40 × $620 − $11,200 = $13,600. 10 × $620 − 10 × $640 = −$200.
Case 8: TLT is 100 × $93 − $14,000 = −$4,700, long-term.
Cases 6 and 7: 101.5 VNQ sold at $91, from 100 bought Jun 28, 2024 for $8,420; 1.0482 bought Mar 28, 2025 for $92.51; and 1.1215 bought Dec 26, 2025 for $99.80. The last was bought exactly a year before, so it is short-term.

| Bought | Last short-term day | First long-term day |
|---|---|---|
| Dec 26, 2025 | Dec 26, 2026 | Dec 27, 2026 |
| Feb 29, 2024 | Feb 28, 2025 | Mar 1, 2025 |
| Feb 28, 2023 | Feb 29, 2024 | Mar 1, 2024 |

Property tests, on random lots: long-term plus short-term is the overall figure; selling everything gives the value less the total cost, in either order; and highest cost first never gives a larger overall gain than oldest first.

End-to-end tests cover: cases 1, 2, 3, 4, 5 and 8 on screen; adding, editing and deleting a lot; a paste with bad rows, a second paste, and Undo; a reload; the three import cases; loading a scenario; a plan from before this change; damaged lots with holdings intact; an accessibility check; and both phone sizes.

## Concerns

- **The smallest gain isn't always the smallest tax.** Highest cost first can pick short-term shares, which are usually taxed at a higher rate. Both parts are shown. Tax in dollars comes with [#75](https://github.com/paruff/risk-parity-compass/issues/75) and [#76](https://github.com/paruff/risk-parity-compass/issues/76).
- **The estimate can differ from my broker's.** The price will have moved, and my broker may use another rule.
- **Partly recorded lots can mislead.** The shares with no cost may be older than the rest, and oldest first would sell those first. The app says how many are missing and what it assumed.
- **Share splits** make the lots stop matching until I update them.
- **Plan files now show purchase dates and costs** to anyone given one. The line beside the button says so.

## Answers to the intent's open questions

All five were answered by the owner in the intent.
