# Spec: see at a glance how far I am from target

**Status:** Accepted
**Intent:** [intent.md](intent.md)

## Requirements

| ID | Requirement | Outcome |
|---|---|---|
| FR-21 | One chart shows every holding's current weight against its target on a shared scale, with the gap written beside it, furthest from target first | O9 |
| FR-21a | The chart accounts for the whole total: cash, holdings outside the ticker list, and typed or example balances each have a row | O9, O7 |
| FR-21b | Everything the chart shows is also text, for screen readers and without relying on colour | O6, O9 |

No contract in `docs/spec.md` changes. Weights, targets and trades are calculated as they are now.

## What the code does today

- "Current vs Target Weights", on the Risk Parity Targets tab, draws one bar per holding. Each is scaled to the larger of its own weight and target, so bars cannot be compared with each other.
- Green means under target and red means over. The rows don't say so in words, and the size of the gap is only in the table below.
- Money in a typed balance is part of the total but has no row, so the rows add up to less than 100%. A new visitor who runs an analysis on the example balances sees every holding at 0.0%, with nothing to explain it.

## Design

### What the user sees

The card keeps its place and its title. Each row has a line of text with a bar under it, at every screen width:

```
TLT    21.3%   target 50.0%                  28.7 points under ⚠
█████████████                 ┃
SPY    67.4%   target 50.0%                  17.4 points over ⚠
██████████████████████████████┃██████████
VNQ    10.1%   target 0.0%                   10.1 points over ⚠
┃█████
CASH   1.1%    target 0.0%                    1.1 points over
┃
0%                                      70%
```

- **Bar:** the current weight. Green for under target and red for over, as today.
- **Line:** the target, drawn over the bar so that it shows on either colour. A 0% target sits at the left edge.
- **Gap:** "28.7 points under", "17.4 points over", or "On target" when it rounds to 0.0. It is rounded from the exact weights, like the table's "Off Target".
- **⚠:** the gap is larger than the trade trigger, by the same rule as the table. The legend says "⚠ past your 5.0% trade trigger", with the user's own setting.
- **Scale:** the same for every row, from 0% to the largest weight or target shown, rounded up to the next 10%. Both ends are labelled.

### Order

1. Holdings and cash, largest gap first, whether over or under. Equal gaps keep the order of the ticker list.
2. Holdings with no price. They say "No price" and have no bar.
3. Typed balances, always last.

The table below keeps the order of the ticker list, so there is still a fixed place to look up a ticker.

### Typed and example balances

One row adds up every typed balance in use: "Typed balances", or "Example balances" while the starting examples are in use. Its bar is a neutral colour, and it says "No target". Under the chart: "The app doesn't know what a typed balance is invested in, so it has no target." For the examples, "an example balance" replaces "a typed balance".

The row counts toward the scale, because it is part of the total.

### Accessibility

- The rows are a list, and each reads as plain text: "TLT 21.3%, target 50.0%, 28.7 points under, past your trade trigger". The bars and lines are hidden from screen readers, because they repeat the text.
- Every colour comes from `DESIGN.md`. Bars and lines have at least 3:1 contrast with the card, and the target line with the bars it crosses.
- Nothing scrolls sideways at 360px wide, or at the largest text size on a 390px phone.

### Code

- `src/utils/finance.js` gains two pure functions: one builds the ordered rows from values, targets, the total and the trade trigger, and one gives the top of the scale.
- A new component, `src/components/TargetChart.jsx`, draws them. It replaces `src/components/WeightBar.jsx`, which nothing else uses and which is removed.
- `AnalysisTab.jsx` is also given the typed balances in use.
- `DESIGN.md` gains a line on this chart under "Charts".

Nothing new is saved.

## Test values

Worked by hand. SPY $600, TLT $95, VNQ $90. SPY and TLT have the same price history, so each target is 50%. The trade trigger is 5%.

| # | Input | Expected |
|---|---|---|
| 1 | 100 SPY, 200 TLT, 100 VNQ (not in the ticker list), $1,000 cash: $89,000 | In this order: TLT **21.3%**, 28.7 under; SPY **67.4%**, 17.4 over; VNQ **10.1%**, 10.1 over; CASH **1.1%**, 1.1 over. ⚠ on the first three |
| 2 | Scale in 1 | Largest is 67.4%, so 0% to **70%** |
| 3 | Bar lengths in 1, as a share of the chart's width | TLT **30.5%**, SPY **96.3%**, VNQ **14.4%**, CASH **1.6%**; target line for TLT and SPY at **71.4%** |
| 4 | 1 plus $120,000 typed for Traditional: $209,000 | TLT **9.1%**, 40.9 under; SPY **28.7%**, 21.3 under; VNQ **4.3%**, 4.3 over; CASH **0.5%**, 0.5 over; Typed balances **57.4%**, no target. Scale to **60%**. Weights add up to 100.0% |
| 5 | A new visitor's $100,000 of examples, with SPY and TLT listed | SPY and TLT **0.0%**, 50.0 under, in that order; Example balances **100.0%**. Scale to 100% |
| 6 | $54,000 of SPY and $46,000 of TLT | 4.0 over and 4.0 under, no ⚠, in ticker list order |
| 7 | $55,100 of SPY and $44,900 of TLT | 5.1 over and 5.1 under, both ⚠ |
| 8 | $50,000 of each | Both "On target". Scale to **50%**, not 60% |
| 9 | 1 plus 5 XYZ, with no price | XYZ says "No price" and comes after CASH. The other rows don't change |

End-to-end tests cover 1, 3, 4, 5 and 9, and also: the row text as a screen reader gets it, an accessibility check, and no sideways scrolling on a phone. Unit tests cover the rest.

The test in `targets-unlisted.spec.js` that checks the old bars' text is updated, because this replaces them.

## Concerns

- **Rows move between analyses.** That comes with putting the furthest first. The table below stays in a fixed order.
- **Small holdings get very short bars** beside a large one. That is the point of a shared scale, and the text still gives the figure.
- **A large typed balance makes holdings look further under target,** as in case 4, because its money is in the total but in no holding. That is how targets already work. The new row makes the reason visible.
- **Red for over and green for under** can read as bad and good, though either can need a trade. Kept because `DESIGN.md` sets those colours; the words carry the meaning.
- **After the ticker list changes,** the chart shows the last targets until the next analysis, as the table does. The "Inputs changed" banner already says so.

## Answers to the intent's open questions

All three were answered by the owner in the intent. On 2026-12-26 the owner also accepted giving example balances the same row as typed ones, and keeping the table in ticker list order.
