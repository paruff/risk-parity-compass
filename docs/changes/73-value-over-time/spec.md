# Spec: see how my portfolio's value has changed

**Status:** Draft
**Intent:** [intent.md](intent.md)

## Requirements

| ID | Requirement | Outcome |
|---|---|---|
| FR-23 | The portfolio's total is saved as I use the app, at most once per day prices were collected, and shown over time as a chart and a table | O9 |
| FR-23a | Each change is split into what came from prices and what came from changes to my holdings | O7, O9 |
| FR-23b | Example balances, incomplete totals and scenarios are never saved as history | O7, O9 |
| FR-23c | The history stays in the browser and in plan files I export; I can delete one value or all of them | O5 |

`docs/spec.md` gains a calculation contract, for the split below, and a saved-data key, `rpcompass_history`.

## Design

### What the user sees

A new card on the Current Holdings tab, under the total:

```
VALUE OVER TIME

$95,700 on Dec 26, 2026
Up $6,700 since Nov 26, 2026
  From prices                     +$1,700
  From changes to your holdings   +$5,000

$96,000 ┤                              ●
        │              ●───────────────┘
$88,000 ┤ ●────────────┘
        Nov 26, 2026              Dec 26, 2026

▸ Show every saved value
```

- **Chart:** one dot per saved value, placed by date, joined by straight lines. Under it: "Lines join the dates you used the app. They don't show what happened in between."
- **Scale:** just below the lowest value to just above the highest, with both ends labelled. It doesn't start at $0, or most changes would be too small to see.
- **Table,** opened with "Show every saved value", newest first: date, total, change, from prices, from holdings, and a Delete button. "Delete all" is under it.
- **Under the two parts:** "Changes to your holdings include deposits, withdrawals, trades and dividends."

| Saved values | The card says |
|---|---|
| None | Why nothing is saved yet, from the list below |
| One | "Saved $89,000 on Nov 26, 2026. The next value is saved when you come back after a price update." No chart |
| Two or more | Everything above |

### When a value is saved

A moment after the total settles, when the app opens or after an edit. Its date is the latest day any price in use was collected. A second save for the same date replaces the first, so the last total of the day is kept. Earlier dates never change, and a value dated before the latest saved one is not saved.

Nothing is saved, and the card says why, while:

- prices are loading, or a holding has no price
- the total is $0
- the example balances are in use, or the app is still asking whether a typed balance is an example
- saving is paused

### Pausing

Loading a scenario whose holdings or typed balances differ from what is on screen pauses saving, until "These are my holdings" is pressed. The card says: "Saving is paused, because you loaded a scenario." The pause survives a reload.

### Deleting

Each value can be deleted, and so can all of them after a second press to confirm. Deleting the value for the current date also stops it from being saved again until the next price update. Otherwise it would come straight back.

### Plan files

- "Export plan" includes the history. A line beside the button says so: "Includes your value history."
- Importing a file **without** a history keeps the browser's and pauses saving, because the holdings may be someone else's.
- Importing a file **with** a history into a browser that has none uses the file's.
- When both have one, the app asks: "Keep this browser's" or "Use the file's". Nothing is replaced, and saving is paused, until one is chosen.

Scenarios don't contain history.

### What is saved

For each date: the shares and price of each ticker, added up across accounts; total cash; and total typed balances. The total is always worked out from these, so the two can't disagree. Eight holdings take about 250 characters. Saving every weekday for ten years would use about 1.3 MB of the browser's 5 MB, and the app already warns at 4 MB.

It has its own key, so damage to it can't affect the plan. Values that can't be read are dropped, and the existing damage notice names "value history" and offers the original.

### Splitting a change

Between one saved value and the next:

- **From prices** = for each ticker held at the earlier date, its shares then × the change in its price.
- **From changes to holdings** = the rest.

The parts always add up to the change. Over a longer period, each part is the sum of its steps.

Using the earlier date's shares means that a rebalance alone counts as $0 from holdings. To allow this for a ticker that has been sold completely, the app still looks up its price and saves it with 0 shares. If it has no price, its last change counts under holdings.

### Accessibility

- The chart is hidden from screen readers. The summary and table hold every figure in it.
- "Up", "Down", "+" and "−" carry the direction. Colour only repeats it.
- Nothing scrolls sideways at 360px wide, or at the largest text size on a 390px phone, and no amount is split over two lines.
- After a deletion, focus moves to the next value in the table.

### Code

- `src/utils/history.js`, new and pure: build a value, add it to the history, split a change, and check saved data.
- `src/utils/storage.js`: the new key, plan files and damage handling.
- `src/components/ValueHistory.jsx`: the card. No chart library.
- `src/App.jsx`: saving, pausing and importing.

This is likely to need two pull requests, the first without anything visible or saved: calculations and storage, then the card and the saving. The plan settles it.

## Test values

Worked by hand. **First visit,** unless the case says otherwise: 100 SPY at $600, 200 TLT at $95, 100 VNQ at $90 and $1,000 cash, which is $89,000.

| # | Next visit | Total | Change | From prices | From holdings |
|---|---|---|---|---|---|
| 1 | SPY $620, TLT $93, VNQ $91; cash $6,000 | $95,700 | +$6,700 | **+$1,700** | **+$5,000** |
| 2 | After 1: SPY $630, TLT $92, VNQ $91; bought 5 SPY with $3,150 of the cash | $96,500 | +$800 | **+$800** | **$0** |
| 3 | First to last of 1 and 2 | | +$7,500 | **+$2,500** | **+$5,000** |
| 4 | Prices as in 1; sold all VNQ for $9,100 cash | $90,700 | +$1,700 | **+$1,700** | **$0** |
| 5 | As 4, but VNQ no longer has a price | $90,700 | +$1,700 | **+$1,600** | **+$100** |
| 6 | SPY $540, TLT $97, VNQ $85; cash $0 | $81,900 | −$7,100 | **−$6,100** | **−$1,000** |
| 7 | As 1, with a typed $120,000 that becomes $125,000 | $209,000 to $220,700 | +$11,700 | **+$1,700** | **+$10,000** |
| 8 | A rebalance: from 100 SPY and 200 TLT, no cash ($79,000), to 65 SPY and 433.3333 TLT at the prices in 1 | $80,600 | +$1,600 | **+$1,600** | **$0** |
| 9 | Bought between visits: from 100 SPY and $6,100 cash ($66,100) to 110 SPY at $620, no cash | $68,200 | +$2,100 | **+$2,000** | **+$100** |

Case 1 in full: 100 × $20 − 200 × $2 + 100 × $1 = $1,700.

A property test checks, for random histories, that the parts add up to the change at every step and over the whole period.

End-to-end tests cover: cases 1 and 3 on screen; one save per date, with the last edit kept; each reason for not saving; pausing and confirming, across a reload; deleting one value, today's value and all; the three import cases; a plan from before this change; damaged history with holdings intact; the table as a screen reader gets it; an accessibility check; and both phone sizes.

## Concerns

- **Dividends count as changes to holdings,** because the app sees only the extra cash or shares. For a fund like BIL, nearly all of the return would appear there. The card says so.
- **A trade made between visits is split roughly,** as in case 9: the $100 gained on the new shares counts under holdings, because the app doesn't know what was paid. Purchase prices come with [#74](https://github.com/paruff/risk-parity-compass/issues/74).
- **A share split** shows as a large loss from prices and an equal gain from holdings. The total is right. It is rare for these funds.
- **A typing mistake left overnight** stays in the history after it is corrected. It can be deleted.
- **A plan file now shows past holdings** to anyone who gets it. The line beside the button says so.
- **Clearing the browser's data deletes the history,** and it can't be rebuilt. The backup reminder already covers plans.

## Answers to the intent's open questions

All five were answered by the owner in the intent.
