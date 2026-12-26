# Plan: see the gain or loss before I sell

**Status:** Accepted
**Spec:** [spec.md](spec.md)

Four pull requests, merged in order. The last closes #74.

| PR | Branch | Delivers |
|---|---|---|
| 1 | `feat/74-lots-data` | Calculations and storage. Nothing visible |
| 2 | `feat/74-enter-lots` | Lots entered by hand, saved, compared with shares, and safe to import |
| 3 | `feat/74-paste-lots` | Pasting many rows, with Undo |
| 4 | `feat/74-trade-gains` | Gains and losses on the Trades tab |

Lots can be entered from PR 2 but show no gains until PR 4. Until then the section says so: "Gains on the Trades tab are coming in a later update."

"Case" means a row in the spec's test values. Every test is written first and seen failing.

## PR 1: calculations and storage

| File | Change |
|---|---|
| `src/utils/lots.js`, `src/utils/__tests__/lots.test.js` | New, pure |
| `src/utils/storage.js` and its tests | Load, check and import the three fields |
| `docs/spec.md` | The contract for a sale's gain, and the new fields |

- [ ] `lots.js`. Dates are `YYYY-MM-DD` text, and the caller passes today's.

  | Function | Returns |
  |---|---|
  | `isLongTerm(bought, sold)` | Whether the sale is long-term, by the spec's date rule |
  | `isLot(lot)` | Whether a lot can be used: a real date, more than 0 shares, cost of $0 or more. The form and the paste also refuse a date after today. Saved lots are not checked for that, because a trip across time zones could make a good lot look damaged |
  | `cleanLots(raw)` | `{ lots, dropped }`: readable lots, oldest first, and how many were left out |
  | `compareLots(lots, shares)` | `{ covered, status }`; `status` is `none`, `match`, `fewer` or `more`, and a difference under 0.01 share is a match |
  | `saleGain(lots, { sold, held, price, today, sellFirst })` | `{ status, long, short, total, known, missing }`; `status` is `known`, `partial`, `none` or `more`, and the figures are `null` for the last two |
  | `totalGains(sales)` | Long-term, short-term and overall sums, and how many sales are unknown or partial |

- [ ] Unit tests:

  | Test | Expected |
  |---|---|
  | Cases 1 to 8 | Every figure in the spec's table, to the cent |
  | The date table, and Apr 30, 2025 | Each last short-term day and first long-term day |
  | The three properties, on random lots | They hold |
  | Lots with an equal cost per share, highest first | The older is sold first |
  | Lots of 99.995 against 100 shares, all sold | A match; no missing shares reported |
  | A cost of $0 | The whole sale is a gain |
  | Damaged lots: text shares, a day that doesn't exist, a cost below $0, a bad ticker, not a list | Dropped and counted; the rest kept, in order |

- [ ] `storage.js`: a damaged lot is named "purchase lots" on load. `importPlan` never fails because of lots; it returns `lots` cleaned, or `null` when the file has none, and the number dropped. Tests: no lots; damaged lots with holdings intact; damaged holdings with lots intact; an export and import that gives the same lots; a scenario with lots in it, which are ignored.
- [ ] Commit: `feat: add calculations and storage for purchase lots`

## PR 2: entering lots

| File | Change |
|---|---|
| `src/components/PurchaseLots.jsx` | New: the section, form, comparison lines and import question |
| `src/tabs/HoldingsTab.jsx`, `src/App.jsx` | The section in the Taxable card; saving; importing |
| `src/components/PlanTools.jsx` | The line beside the button; the import messages |
| `tests/e2e/purchase-lots.spec.js` | New |
| `README.md` | One paragraph |

- [ ] The section uses the same closed-until-opened element as "Show every saved value". It lists funds held in the taxable account or with lots. The import question is shown above it, so it can be seen while the section is closed.
- [ ] Errors in the form are shown beside the box, and nothing is added until they are fixed.
- [ ] Importing, by the spec's table. `lotsToCheck` is saved, so a reload asks again. A second import with lots clears it.
- [ ] End-to-end:

  | Test | Expected |
  |---|---|
  | Add both SPY lots, then reload | Both listed, oldest first; $280.00 and $640.00 per share; "Matches your 100 shares." |
  | Add only the first | "Lots cover 40 of your 100 shares.", and the closed heading names one fund |
  | Lower the shares to 80 | "Lots have 20 more shares than you hold." |
  | Edit a lot; delete a lot | The new figures; gone; focus moves to a sensible place |
  | A future date, 0 shares, a negative cost, CASH | An error for each; nothing added |
  | Import a file with lots; with none, then each answer; with none, then a reload | The file's; kept or removed; asks again |
  | Import a file with one damaged lot | Holdings and the other lots imported; the message counts one dropped |
  | Load a scenario with different shares | Lots unchanged; the comparison line changes |
  | A plan from before this change | Opens as before, with no notice |
  | Damaged lots in the browser | Holdings intact; the notice names "purchase lots" |
  | Keyboard, screen reader, 360px, and 390px at 130% text | Every box labelled; no accessibility violations; nothing scrolls sideways; no amount split |

- [ ] Commit: `feat: record purchase lots for the taxable account`

## PR 3: pasting

| File | Change |
|---|---|
| `src/utils/lots.js` and its tests | `parseLots` and `pasteLots` |
| `src/utils/pasteHoldings.js` | Exports its row splitter, so both pastes read rows alike |
| `src/components/PurchaseLots.jsx`, `src/App.jsx` | The box, the result and Undo |
| `tests/e2e/purchase-lots.spec.js`, `README.md` | The tests; the format |

- [ ] `parseLots(text, today)` returns `{ lots, skipped }`, with a reason for each skipped row. `pasteLots(lots, parsed)` replaces each fund that was read in full, and leaves the rest.
- [ ] Unit tests: commas and tabs; all three date formats; a heading row; `$11,200.00` quoted; an unquoted `11,200`, which is refused as unclear; Feb 30; "Various" as a date; a fund with one bad row, which is left as it was.
- [ ] Undo puts back the lots from just before the paste. Any later change to lots, or an import, removes it.
- [ ] End-to-end: a paste of two funds with one bad row; the same paste twice, with no duplicates; Undo.
- [ ] Commit: `feat: paste purchase lots from a broker`

## PR 4: gains on the Trades tab

| File | Change |
|---|---|
| `src/components/TaxableGains.jsx` | New: the card |
| `src/tabs/TradesTab.jsx`, `src/App.jsx` | The column; the figures; the choice of order |
| `tests/e2e/taxable-gains.spec.js` | New |
| `docs/prd.md`, `README.md`, `Known Limitations.md`, `DESIGN.md` | FR-24 to Built, with FR-24a to FR-24c; what it does and doesn't do |

- [ ] The analysis also keeps the taxable shares it used, next to its trades. Gains come from those, the trades, and the current lots and order.
- [ ] End-to-end. The analysis decides how many shares to sell, so each test reads that from the trades table and works out the expected gain itself, without the app's code. Cases 1 and 2 also have their exact figures checked in a component test, where the trade is given.

  | Test | Expected |
  |---|---|
  | Lots that match, oldest first | The column and the card agree with the worked-out figures, to the cent as shown |
  | Switch to highest cost, then reload and run again | The new figures; the choice is remembered |
  | Lots for some shares; too many; none | "For X of Y shares"; both "Unknown" messages |
  | Two sales, one unknown | The total leaves it out and says so |
  | A loss; only gains | The wash-sale note appears; it doesn't |
  | No taxable sale | No card; "–" in the column |
  | Shares edited after the analysis | Gains still match the trades on screen |
  | An unanswered import question | Every gain says to choose first |
  | Trades and their sizes, with and without lots | The same |
  | Screen reader and both phone sizes | As in PR 2; the card holds every gain figure |

- [ ] Commit: `feat: show the gain or loss of each taxable sale`

## Risks

- **A wrong gain that looks right.** Expected figures are worked out by hand or in the test, never with the app's own functions. To prove the tests, briefly swap the order of lots and the date rule, and see them fail.
- **Someone else's holdings with my lots.** The import question covers it, from the first pull request that saves lots.
- **Two tabs open.** The last one to save wins, as for holdings today. An older tab could write over new lots. This is not changed here.
- **Older tests.** The new section and column add text to two tabs, and the trades table gets a ninth column. Tests that match too widely would be narrowed, never loosened.
- **Size.** PR 2 is likely to go over 400 lines, mostly tests. If so, the pull request says by how much.

## Proof

- Every test above, seen failing first, and all gates in `AGENTS.md`, for each pull request.
- Screenshots of the lots section and the gains card on desktop and phone, using the made-up figures in the spec.
