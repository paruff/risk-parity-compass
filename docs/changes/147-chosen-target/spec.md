# Spec: my target is the weights I chose

**Status:** Accepted
**Intent:** [intent.md](intent.md)

## Requirements

| ID | Requirement | Outcome |
|---|---|---|
| FR-1 (changed) | Targets are the weights I load or type in. They stay the same until I change them. Trades and placement across accounts work as they do now | O4, O9 |
| FR-1a (new) | Weights must total 100%, and every fund needs one. Until then the app says what is missing and suggests no trades. It never adjusts weights to fit | O7, O9 |
| FR-1b (new) | "Suggest equal-risk weights" fills in weights I can change. They are used only once I accept them | O9 |
| FR-1c (new) | Cash can have a target | O4, O9 |
| FR-9 (changed) | Loading a template sets my target to its weights. The comparison shows what I hold, my target and the template | O4 |

Contracts in `docs/spec.md`:

- **New, 17. Target weights:** the user's own, as fractions to four decimal places, that total exactly 1. A run never changes them.
- **Changed, 11. Comparison:** difference = template − my target. What I hold is shown beside them.

## What the code does today

- `runAnalysis` works out equal-risk weights from recent prices every time, so the target moves with the market. `loadTemplate` passes on the template's funds and drops its weights.
- Weights are never saved, so an older plan holds only its list of funds.
- The comparison's "Current" column and its "Current" results are both the target.
- Cash has a target of 0%, so every analysis tries to spend it.

## Design

### Setting my target

A "My target" card sits at the top of the Risk Parity Targets tab. It is there before any analysis.

```
MY TARGET
Golden Butterfly, as published by the template
VTI   [20.00] %
VIOV  [20.00] %
VGLT  [20.00] %
SHY   [20.00] %
GLDM  [20.00] %
Cash  [ 0.00] %
Total 100.00% ✓
[Suggest equal-risk weights]
```

- **Funds** still come from the ticker list. A fund I add has an empty box that shows 0. I have to fill it in, even if the answer is 0%.
- **Removing a fund** removes its weight, which leaves a gap to assign.
- **Total:** "100.00% ✓", "0.50% left to assign" or "1.00% too much". Weights have at most two decimals, so three equal funds are 33.33, 33.33 and 33.34.
- **While it isn't complete,** Run Analysis is off and says why. Results already on screen stay, marked as out of date.
- **After a change,** results are out of date until the next analysis, as for any other input.

### Where it came from

One line under the title says which applies:

| Source | Line |
|---|---|
| Template | "Golden Butterfly, as published by the template" |
| Own | "Your own weights" |
| Equal risk, accepted | "Equal risk, suggested on Dec 27, 2026 from 1y of prices" |
| Equal risk, older plan | "Equal risk, from your earlier plan" |
| Equal risk, first visit | "Example: equal risk" |

Changing any weight makes it "Your own weights". Adding or removing a fund does too.

### Loading a template

It replaces my funds and weights, then runs the analysis, as today. A message says "Your target is now Golden Butterfly" and has Undo, which brings back the earlier funds and weights. It lasts until my next change to the target.

### Suggesting equal-risk weights

The button uses the look-back period in Advanced. It shows the suggested weights beside mine, with "Use these weights" and "Cancel". Nothing changes until I accept. Cash keeps its target, and the funds share the rest.

Suggestions are rounded to 0.1% and still total 100%: each is rounded down, then the largest remainders each get 0.1%. The button needs price history for every fund, and names any fund without it.

The look-back period no longer changes targets. It still sets the period used for volatility, correlation and the performance chart. Its help text says so.

### Cash

- A cash target is money the trades leave in place. It is placed across accounts like BIL, with the same tax score.
- Cash has a row in the target chart, as today, now against its own target.
- As today, only a fund can set off trades. A gap in cash alone does not.
- In retirement results, cash earns the T-bill series when the 1928–2025 history is used. Otherwise it earns nothing, and the tab says so.
- The templates don't change. Golden Ratio keeps BIL for its 6%, and I can move that to cash myself.

### Comparison

Columns: Ticker, You now, My target, Template, Difference. "You now" is a share of my whole total, and is "–" when any balance is typed or an example, because the app doesn't know what that money is in. The results labelled "Current" become "My target".

### Existing plans, scenarios and files

An older plan has no weights to keep. Its first analysis works them out as today and saves them, labelled "Equal risk, from your earlier plan". One notice then asks:

> **Is this your target?** Until now, the app worked out equal-risk weights each time. From now on, your target stays as it is until you change it.
>
> [Keep these weights] [Choose my own]

If the plan's funds are exactly those of the template it last selected, there is a third button, "Use Golden Butterfly's weights". The notice stays until it is answered. "Choose my own" goes to the card.

Older scenarios and plan files are treated the same way when they are loaded.

A new visitor's example also starts with equal risk, labelled as an example, and isn't asked. [#150](https://github.com/paruff/risk-parity-compass/issues/150) replaces that example.

### What is saved

A new field, `target`, in the saved plan, exported files and each scenario:

`{ weights: { VTI: 0.2, CASH: 0 }, source, templateId, setOn, lookback, asked }`

- `source` is `template`, `own`, `equal-risk`, `earlier` or `example`. A weight not filled in yet is `null`.
- A missing field means an older plan.
- It is checked like the other fields. Each weight must be `null` or from 0 to 1. A damaged target is left out and reported as "target weights", and the plan is then treated as an older one.
- The data format stays at version 2.

### Code

- A new pure file, `src/utils/target.js`: check a target, describe its total, round a suggestion, and apply a changed fund list.
- `runAnalysis` takes the saved weights. Only the suggestion, and the first run of an older plan, call `ercWeights`.
- `taxLocationWaterfall` accepts a cash weight. `generateTrades` already leaves cash alone and doesn't change.
- `buildPortfolioPath`, `longRunPath` and the Monte Carlo accept cash.
- New components: `TargetEditor.jsx` and `TargetNotice.jsx`.

Targets and trades use prices only, not price history. A fund still needs to be in the price files; [#153](https://github.com/paruff/risk-parity-compass/issues/153) covers the rest.

## Test values

Worked by hand. Prices: VTI $400, VIOV $100, VGLT $50, SHY $80, GLDM $80, VUG $500, DBMF $25, KBWP $100. The trade trigger is 5%. Everything is in the Traditional account unless stated, which keeps placement out of the sums.

| # | Input | Expected |
|---|---|---|
| 1 | Golden Butterfly loaded. 500 VTI, 2,000 VIOV, 4,000 VGLT, 2,500 SHY, 2,500 GLDM: $1,000,000, each 20% | **No trades** |
| 2 | 1, with VTI, GLDM in Taxable, VGLT, SHY in Traditional and VIOV in Roth | **No trades** |
| 3 | 650 VTI, 1,800 VIOV, 3,600 VGLT, 2,375 SHY, 2,375 GLDM: 26, 18, 18, 19 and 19% | Sell **150 VTI** ($60,000). Buy **200 VIOV** and **400 VGLT** ($20,000 each), **125 SHY** and **125 GLDM** ($10,000 each) |
| 4 | 24% VTI and 19% of each other fund | **No trades**: the largest gap is 4 points |
| 5 | Golden Ratio with its 6% moved to cash. $1,000,000, all in cash | Buy **420 VUG**, **2,100 VIOV**, **5,200 VGLT**, **2,000 GLDM**, **4,000 DBMF**: $940,000. **$60,000** cash left |
| 6 | 1, but with 1,875 SHY and 500 KBWP: 15% and 5% | **No trades**: both gaps are exactly 5 points |
| 7 | 1, but with 1,250 SHY and 1,000 KBWP: 10% and 10% | Sell **1,000 KBWP**, buy **1,250 SHY** ($100,000 each) |
| 8 | Weights of 40, 40 and 19.5 | "**0.50% left to assign**", no analysis |
| 9 | Weights of 60 and 41 | "**1.00% too much**", no analysis |
| 10 | 33.33 three times, then 33.33, 33.33 and 33.34 | "**0.01% left to assign**", then accepted |
| 11 | Suggestion for two unrelated funds with volatility 10% and 20% | 2/3 and 1/3, shown as **66.7%** and **33.3%** |
| 12 | 11 with a 10% cash target | **60.0%** and **30.0%**, cash 10% |
| 13 | Rounding 6.645, 6.057, 11.777, 71.753 and 3.768 | **6.6, 6.1, 11.8, 71.7, 3.8**: 100.0. Plain rounding gives 100.1 |
| 14 | 11 accepted, then the look-back period changed and a new analysis run | Target still **66.7%** and **33.3%** |
| 15 | 3 compared with Permanent Portfolio (25% each of VTI, VGLT, VGSH, GLDM), target Golden Butterfly | VTI: you now **26.0%**, my target **20.0%**, template **25.0%**, difference **+5.0**. SHY: **19.0%**, **20.0%**, **0.0%**, **−20.0** |
| 16 | $1,000,000, target 100% cash, 1928–2025 history | × 1.0308 × 1.0316 = **$1,063,373.28** after 1929 |

End-to-end tests cover 1, 3, 5, 8, 14 and 15, and also:

- all four templates: a portfolio already at the published weights gets no trades
- loading a template and Undo
- an older plan, scenario and plan file: each asks once, and not again after an answer
- an exported plan brings its target back
- the card on a phone, from the keyboard and with a screen reader

Unit tests cover the rest. Existing tests that expect equal-risk targets keep their numbers by starting from an older plan or accepting a suggestion. None is removed to make a build pass.

## Concerns

- **Results will change for people who switch to a template's weights.** That is the purpose. Trades and retirement figures both move.
- **An older plan's weights may differ from those it last showed,** because they were never saved and prices have moved. The notice appears with the new figures, so they are not a silent change.
- **The tab is called "Risk Parity Targets"** although a target may no longer be equal risk. Suggested: rename it "Targets", along with similar wording on the Trades and Current Holdings tabs.
- **A cash gap alone does not lead to trades.** Someone far over on cash, with every fund within 5 points, sees none. The chart still shows the gap.
- **Cash and the retirement cash buffer are separate settings.** The buffer is still taken from the whole portfolio. [#149](https://github.com/paruff/risk-parity-compass/issues/149) covers explaining what results are based on.
- **Size:** this needs several pull requests to stay under 400 lines each. The plan will split it so that each one leaves the app working.
- **Privacy:** nothing leaves the browser.

## Answers to the intent's open questions

All were answered by the owner in the intent. This spec makes three choices for the owner to confirm:

- A fund I add must be given a weight, even 0%, before the app suggests trades.
- An older plan's weights are worked out once more and then fixed, because no earlier ones were saved.
- The tab is renamed "Targets".
