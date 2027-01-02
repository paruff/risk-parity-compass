# Plan: my target is the weights I chose

**Status:** Accepted
**Spec:** [spec.md](spec.md)

Eleven pull requests, merged in order, each under 400 changed lines and each leaving the app working. The last finishes #147. Serves O4 and O9.

Until PR 8, a plan with no weights filled in works as today: equal risk, worked out on each analysis. So nothing changes for anyone who has not set weights or loaded a template.

| PR | Branch | Delivers | Lines, estimated |
|---|---|---|---|
| 1 | `feat/147-target-rules` | The rules for a target. Nothing visible | 250 |
| 2 | `feat/147-save-target` | The target is saved, exported and imported. Nothing visible | 250 |
| 3 | `feat/147-target-card` | I can type my weights, and analysis uses them | 380 |
| 4 | `feat/147-template-weights` | Loading a template sets my target, with Undo. **The reported problem is fixed here** | 300 |
| 5 | `feat/147-cash-calculations` | Every calculation accepts a cash target. Nothing visible | 320 |
| 6 | `feat/147-cash-target` | I can set a cash target | 220 |
| 7 | `feat/147-suggest` | "Suggest equal-risk weights" | 300 |
| 8 | `feat/147-older-plans` | Older plans keep their weights and ask once; the example | 370 |
| 9 | `feat/147-prices-only` | Trades no longer need price history | 150 |
| 10 | `feat/147-comparison` | You now, My target, Template | 220 |
| 11 | `feat/147-targets-wording` | The tab is "Targets"; the last docs | 150 |

"Case" means a row in the spec's test values. Every test is written first and seen failing. Every pull request passes all gates in `AGENTS.md`, and its docs match what it changes. If one passes 400 lines, it says by how much and why, or is split.

## PR 1: the rules

| File | Change |
|---|---|
| `src/utils/target.js`, `src/utils/__tests__/target.test.js` | New, pure |

- [ ] A target is `{ weights, source, templateId, setOn, lookback, asked }`, with weights as fractions keyed by ticker or `CASH`. `funds` is the ticker list, each ticker counted once. Sums are made in whole hundredths of a percent.

  | Function | Returns |
  |---|---|
  | `isSet(target)` | Whether any weight is filled in |
  | `totalOf(target, funds)` | `{ complete, missing, over, text }`: `text` is "100.00% ✓", "0.50% left to assign" or "1.00% too much". `missing` names funds with no weight; `over` is in hundredths, negative when short. Cash with no weight is 0 |
  | `setWeight(target, ticker, percent)` | The target with that weight, or `null` for an empty box, and `source: 'own'`. A value below 0, above 100, with over two decimals or not a number is refused |
  | `withFunds(target, funds)` | Removed funds lose their weight, new ones are `null`, and `source` is `own` if a set target changed |
  | `fromTemplate(template, day)` | A target with the template's weights |
  | `weighted(weights)` | Only the entries above 0 |

- [ ] Tests: cases 8, 9 and 10; a duplicated ticker; refused values; a removed fund leaves a gap; an unset target stays unset when the list changes.
- [ ] Commit: `feat: add the rules for a chosen target`

## PR 2: saving it

| File | Change |
|---|---|
| `src/utils/storage.js`, `src/utils/__tests__/storage.test.js` | `cleanTarget`, used for the saved plan, scenarios and imported files |
| `src/App.jsx` | `target` state, carried through save, export, import and scenarios |
| `src/components/PlanTools.jsx` | Says when a file's target could not be read |
| `docs/spec.md` | The `target` field, in §1 |

- [ ] A damaged target is handled the way purchase lots are, outside `PLAN_FIELDS`: it is left out, named "target weights", and never blocks an import or drops a scenario. See "Choices to check" below.
- [ ] Keys must be `CASH` or match `TICKER`; each weight is `null` or from 0 to 1. The data format stays at version 2.
- [ ] Tests: no field; a round trip through save and through export and import; a weight of 1.5, a text weight, a `__proto__` key and a non-object, each in the saved plan, a scenario and a file.
- [ ] Commit: `feat: save the chosen target`

## PR 3: typing my weights

| File | Change |
|---|---|
| `src/components/TargetEditor.jsx` | New: the "My target" card. A list of labelled boxes, not a table |
| `src/tabs/AnalysisTab.jsx` | The card first, before any analysis |
| `src/App.jsx` | `runAnalysis` uses the saved weights when `isSet`; the weights join the out-of-date check; Run Analysis is off with the reason while incomplete; `withFunds` where I change the ticker list, including "Did you mean" |
| `tests/e2e/my-target.spec.js` | New |
| `docs/spec.md`, `docs/prd.md` | §3.17; FR-1 and FR-1a |

- [ ] With no weight filled in, the card's line reads "Equal risk, worked out each time you run the analysis" (removed in PR 8). Emptying every box returns to this.
- [ ] End-to-end:

  | Test | Expected |
  |---|---|
  | Case 1's holdings, five weights of 20 typed | No trades |
  | Case 3 | Sell 150 VTI; buy 200 VIOV, 400 VGLT, 125 SHY, 125 GLDM |
  | Case 8 | "0.50% left to assign", Run Analysis off, earlier results marked out of date |
  | A fund added, then removed | It must be filled in; removing one leaves a gap |
  | Reload; export and import | The same weights and line |
  | No weights | Same targets as before this change |
  | Keyboard, screen reader, 360px, 390px at 130% text | No violations; nothing scrolls sideways |

- [ ] Commit: `feat: let me type my target weights`

## PR 4: templates

| File | Change |
|---|---|
| `src/App.jsx` | `loadTemplate` sets the target and runs the analysis with it; the message and Undo |
| `src/components/TargetEditor.jsx` | The template's line |
| `tests/e2e/my-target.spec.js`, `tests/e2e/portfolios.spec.js` | New tests |
| `docs/prd.md`, `README.md` | FR-9 |

- [ ] The new funds and target go to `runAnalysis` directly, as the list does today, so it never runs with the old weights.
- [ ] Undo brings back the earlier funds and target, including an unset one, and ends at my next change to the target.
- [ ] End-to-end: cases 1, 2, 4, 6 and 7 after loading Golden Butterfly; each of the four templates, already held at its weights, gets no trades; load and Undo; one changed weight turns the line into "Your own weights".
- [ ] Commit: `feat: load a template's weights as my target`

## PR 5: cash in the calculations

| File | Change |
|---|---|
| `src/utils/finance.js` | Cash has BIL's tax score; `accountChanges` shows a Cash row when an account ends with cash it did not start with; `simulatePerformance` treats cash as flat |
| `src/utils/portfolioPath.js` | Cash is a flat series, not dropped and shared out among the funds |
| `src/utils/longRun.js` | `CASH` uses the T-bill series |
| `src/App.jsx`, `src/PortfoliosTab.jsx` | Price history is fetched only for funds with a weight above 0; a target of only cash still gives a result |
| `finance.test.js`, `accountChanges.test.js`, `portfolioPath.test.js`, `longRun.test.js` in `src/utils/__tests__/` | |

- [ ] Retirement figures and comparisons use only `weighted` entries, so a fund at 0% cannot shorten the history or move it off the 1928–2025 series.
- [ ] Tests: case 5 (waterfall and trades); case 16, $1,063,373.28; an account with funds only and a 10% cash target is worth the same before and after; half cash and half a fund gives half the fund's rise on a monthly path; a 0% fund with no long-run series leaves the basis unchanged; Monte Carlo with no spending and only cash, without the long-run series, ends where it started; existing cash and placement tests pass unchanged.
- [ ] Commit: `feat: accept a cash target in every calculation`

## PR 6: a cash target on screen

| File | Change |
|---|---|
| `src/components/TargetEditor.jsx` | The cash box |
| `src/tabs/AnalysisTab.jsx` | Cash rows in the chart and both tables; no risk contribution when only cash has a weight |
| `src/tabs/RetirementTab.jsx` | Says cash earns nothing when the long-run series isn't used |
| `tests/e2e/my-target.spec.js`, `tests/e2e/cash.spec.js` | |
| `docs/prd.md`, `Known Limitations.md` | FR-1c; a cash gap alone does not lead to trades |

- [ ] End-to-end: case 5 ($60,000 left in cash, shown before and after); cash has a row with no cash held; 100% cash shows no `NaN`.
- [ ] Commit: `feat: let cash have a target`

## PR 7: the suggestion

| File | Change |
|---|---|
| `src/utils/target.js` and its tests | `roundSuggestion(weights, cash)`: round each down to 0.1%, then give 0.1% to the largest remainders |
| `src/components/TargetEditor.jsx`, `src/App.jsx` | The button, the two columns, "Use these weights" and "Cancel"; the dated line |
| `src/tabs/AnalysisTab.jsx` | Passes the suggestion to the card |
| `src/App.jsx` | The look-back box gets help text saying it no longer changes targets |
| `tests/e2e/my-target.spec.js` | |
| `docs/prd.md` | FR-1b |

- [ ] Tests: cases 11, 12 and 13; a cash target of 6.25% still totals 100; a fund without history is named and nothing changes; Cancel changes nothing; case 14 end-to-end. For two funds equal risk depends only on the two volatilities, so the test prices can be built to give exactly 10% and 20%.
- [ ] Commit: `feat: suggest equal-risk weights`

## PR 8: older plans and new visitors

| File | Change |
|---|---|
| `src/components/TargetNotice.jsx` | New: the question, with two or three buttons |
| `src/App.jsx`, `src/utils/target.js` | A plan with no target is `earlier`, a first visit `example`; the first analysis works the weights out and saves them; after that they stay |
| `tests/e2e/older-target.spec.js` | New |
| Existing e2e tests that expect equal risk | Start from an older plan |
| `README.md`, `Known Limitations.md` | |

- [ ] A target not yet worked out has empty `weights` and does not block Run Analysis. A first visit is saved as `example` at once, so a reload doesn't turn it into an older plan.
- [ ] Any of the buttons, or typing my own weights, sets `asked`. "Choose my own" also moves focus to the card.
- [ ] End-to-end: an older plan, scenario and file each ask once; not again after an answer and a reload; the third button only when the funds are exactly the last template's; a first visit is labelled "Example: equal risk" and not asked.
- [ ] Commit: `feat: keep an older plan's weights and ask about them`

## PR 9: prices only

| File | Change |
|---|---|
| `src/App.jsx`, `src/utils/finance.js` | With a set target, history that can't be compared no longer stops the trades; volatility, correlation, risk and the chart are left out with the reason |
| `src/tabs/AnalysisTab.jsx` | |
| `src/utils/__tests__/finance.test.js`, `tests/e2e/my-target.spec.js` | |

- [ ] Test: two funds whose histories share fewer than 10 days, with a set target: the trades appear, and the reason shows.
- [ ] Commit: `fix: work out trades from prices alone`

## PR 10: the comparison

| File | Change |
|---|---|
| `src/utils/portfolios.js` and its tests | `weightRows(youNow, target, template)`; difference = template − target |
| `src/PortfoliosTab.jsx`, `src/App.jsx` | The three columns, a cash row, "My target" in place of "Current" |
| `tests/e2e/portfolios.spec.js` | |
| `docs/spec.md` | §3.11 |

- [ ] "You now" is "–" when any balance is typed or an example.
- [ ] Tests: case 15 (unit and end-to-end; any price will do for VGSH); a typed balance shows "–".
- [ ] Commit: `feat: compare what I hold, my target and a template`

## PR 11: wording

| File | Change |
|---|---|
| `src/App.jsx`, `src/tabs/*.jsx` | Tab "Targets"; the table heading "Target Weights"; matching text on Trades and Current Holdings |
| `tests/e2e/*.spec.js` | The tab name and heading that tests wait for |
| `docs/spec.md`, `docs/prd.md`, `README.md`, `Known Limitations.md` | What is left; `target.js` and the new components in §1 |

- [ ] Commit: `feat: call the tab Targets`

## Choices to check

The spec leaves these open, or says something the code can't do as written. Accepting this plan accepts them.

1. **A damaged target in an imported file.** The spec says it is checked "like the other fields", and also left out and reported. For other fields the code refuses the whole file. The plan leaves out the target only, as for purchase lots.
2. **Suggestions beside a cash target such as 6.25%.** The funds can't all be multiples of 0.1% and total 93.75%. The leftover hundredths go to the fund with the largest remainder.
3. **A fund at 0%** is left out of retirement figures and comparisons.
4. **"Choose my own"** counts as an answer to the notice.
5. **The table heading** also changes to "Target Weights", since the weights may no longer be equal risk.

## Risks

- **Interim states.** From PR 3 to PR 7, loading an older scenario or file returns to equal risk; the card's line says so. PR 8 makes it ask.
- **A target that changes without saying so.** Each way of changing the ticker list is tested in PRs 3, 4 and 8.
- **Cash dropped silently.** `buildPortfolioPath` today shares a missing series out among the others, which would give plausible wrong figures. PR 5 tests the figure itself.
- **Older tests.** The card adds text to the Targets tab. Tests that match too widely are narrowed, never loosened or removed.
- **Size.** PRs 3 and 8 are close to 400 lines. PR 3's export and import test can move to PR 4.

## Proof

- Every test above, seen failing first, and all gates in `AGENTS.md`, for each pull request.
- Cases 1 to 7 were run through today's `taxLocationWaterfall` and `generateTrades` on 2026-12-31 with the spec's weights, and case 11's weights through `ercWeights`: the results match the spec.
- Screenshots of the card and notice on desktop and phone, using the made-up figures in the spec (PRs 3, 4, 6, 7, 8 and 10).
