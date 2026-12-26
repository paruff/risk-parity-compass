# Plan: see how my portfolio's value has changed

**Status:** Accepted
**Spec:** [spec.md](spec.md)

Three pull requests, merged in order. The last closes #73. The spec expected two; plan files are a separate piece of work, and a third keeps each one smaller.

| PR | Branch | Delivers |
|---|---|---|
| 1 | `feat/73-history-data` | Calculations and storage. Nothing visible, nothing saved yet |
| 2 | `feat/73-value-card` | Values are saved; the card, deleting, and the pause for scenarios |
| 3 | `feat/73-plan-files` | History in plan files, and the choice when importing |

Between PR 2 and PR 3, plan files don't contain the history, and any import pauses saving. Nothing can be lost or mixed in that time.

"Case" means a row in the spec's test values. Every test is written first and seen failing.

## The saved data

Key `rpcompass_history`:

```js
{
  values: [{ date: '2026-12-26', held: { SPY: [100, 620], VNQ: [0, 91] }, cash: 6000, typed: 0 }],
  paused: false,
  skipped: null, // a date whose value was deleted, so it is not saved again
}
```

`values` is in date order, one per date. `held` is `[shares, price]` across all accounts. A ticker with 0 shares was sold since the value before.

## PR 1: calculations and storage

| File | Change |
|---|---|
| `src/utils/history.js` | New, pure |
| `src/utils/__tests__/history.test.js` | New |
| `src/utils/storage.js`, `__tests__/savedData.test.jsx` | Load, check and save the new key |
| `docs/spec.md` | The contract for splitting a change |

- [ ] `history.js`:

  | Function | Returns |
  |---|---|
  | `valueOn(date, { currentHoldings, balances, prices, previous })` | One value. Typed balances count only where they are in use. Tickers in `previous` that are no longer held get 0 shares and their price, if there is one |
  | `totalOf(value)` | Its dollars |
  | `addValue(history, value)` | The history with the value added, or replacing the same date. The same history when paused, when the date is skipped, and when it is before the latest |
  | `removeValue(history, date, today)`, `clearValues(history, today)` | The history without one or all; `today`, the current price date, becomes `skipped` if its value was removed |
  | `steps(values)` | For each value: `date`, `total`, `change`, `fromPrices`, `fromHoldings`. The last three are `null` for the first |
  | `sinceFirst(values)` | The same figures for the whole period |
  | `cleanHistory(raw)` | `{ history, damaged }`, keeping every value that can be read |

- [ ] Unit tests:

  | Test | Expected |
  |---|---|
  | Cases 1, 2 and 4 to 9 | Every figure in the spec's table, to the cent |
  | Case 3 | +$7,500, +$2,500 and +$5,000 |
  | Property: random histories | The parts add up to the change at each step and overall |
  | The same ticker in two accounts | One entry with the shares added up |
  | A typed balance hidden by shares | Not counted |
  | A second value for a date; an earlier date; paused; skipped | Replaced; ignored; ignored; ignored |
  | Deleting an earlier date, then the current one | Only the second sets `skipped`; a later date saves again and clears it |
  | One value deleted from the middle | The next step runs from the value before it, and still adds up |
  | Damaged data: not JSON, a bad date, negative shares, a text price, two values for one date | Readable values kept, in order, `damaged` true |

- [ ] `storage.js`: `loadSaved` also returns `history`. Damage names "value history" and keeps the original text with the rest. `saveHistory(history)` writes the key. Tests: no history at all; damaged history with holdings intact; damaged holdings with history intact.
- [ ] Commit: `feat: add calculations and storage for value history`

## PR 2: saving and the card

| File | Change |
|---|---|
| `src/App.jsx` | Save when the total settles; pause; delete |
| `src/components/ValueHistory.jsx` | New: summary, chart, table, notices |
| `src/tabs/HoldingsTab.jsx` | The card, after "Holdings value" |
| `tests/e2e/value-history.spec.js` | New |
| `DESIGN.md`, `docs/spec.md`, `README.md`, `Known Limitations.md` | The chart; the new key; one sentence on the card; dividends and rough splits |

- [ ] Price date: the latest `asOf` among the prices in use. Tickers in the last saved value are priced too, so that a sale can be split. They appear nowhere else.
- [ ] Two tabs open: a tab takes over the history another one saves, so that an older tab can't write over it. A test saves from a second tab.
- [ ] Save one second after the last change, once every price needed has arrived or failed.
- [ ] Reasons for not saving, in this order: paused, loading, no price, example balances, an example question still open, $0.
- [ ] `loadScenario` pauses when its holdings or typed balances in use differ from those on screen. `importPlanText` always pauses, until PR 3.
- [ ] `ValueHistory.jsx`: the chart is SVG and hidden from screen readers. The table uses the phone layout from the account cards (#72), with the date on its own line. "Delete all" asks once more in the same place, with "Cancel".
- [ ] End-to-end:

  | Test | Expected |
  |---|---|
  | Case 1, with the first visit already saved | "$95,700", "Up $6,700", "+$1,700", "+$5,000"; two dots, the second higher |
  | Case 3 | "+$7,500", "+$2,500", "+$5,000"; three table rows, newest first, with case 2's figures on top |
  | Case 6 | "Down $7,100", with both parts negative |
  | First visit with $89,000 | "Saved $89,000", no chart; still there after a reload |
  | Two edits on one date | One value, with the last total |
  | Dots in case 3, with uneven dates | Measured position across matches the dates within 0.5% |
  | A holding with no price; examples; an open example question; nothing entered | Nothing saved; the card gives the reason |
  | Load a scenario, then reload | Paused, nothing saved; "These are my holdings" saves the value |
  | Load a scenario equal to what is on screen | Not paused |
  | Delete an earlier value; delete today's, then reload | Gone; gone and not saved again |
  | Delete all, then Cancel; then confirm | Kept; empty |
  | A plan from before this change | Opens as before, and saves its first value |
  | Damaged history | Holdings intact; the notice names "value history" |
  | Keyboard and screen reader | Focus moves to the next value after a deletion; every figure is in the table; no accessibility violations |
  | 360px, and 390px at 130% text, with seven-figure totals | Nothing scrolls sideways; no amount is split |

- [ ] Commit: `feat: save and show portfolio value over time`

## PR 3: plan files

| File | Change |
|---|---|
| `src/utils/storage.js`, `__tests__/storage.test.js` | `exportPlan` and `importPlan` carry the history |
| `src/App.jsx`, `src/components/ValueHistory.jsx` | The choice when both have one |
| `src/components/PlanTools.jsx` | "Includes your value history." |
| `tests/e2e/value-history.spec.js` | The import tests |
| `docs/prd.md`, `docs/spec.md` | FR-23 to Built, with FR-23a to FR-23c; plan files |

- [ ] `exportPlan(state, scenarios, history)` adds `history`, with its values only. `importPlan` returns it cleaned, or `null` when the file has none. A damaged history never blocks the import.
- [ ] Importing: as the spec's four rules. The file's history is held until the choice is made. A reload before that keeps the browser's.
- [ ] After "Use the file's", saving continues, because the file's holdings and history belong together. After "Keep this browser's", it stays paused until "These are my holdings".
- [ ] Loading a different scenario before choosing keeps saving paused after "Use the file's" too, because the holdings on screen are no longer the file's.
- [ ] End-to-end:

  | Test | Expected |
  |---|---|
  | Export, clear the browser, import | The same values and total, not paused |
  | A file without a history | Browser's kept; paused |
  | Both have one: "Keep this browser's"; "Use the file's"; reload without choosing | Browser's, paused; file's, saving; browser's, paused |
  | A file with a damaged history | Plan imported; readable values kept |
  | A file from before this change | Imports as today |

- [ ] Commit: `feat: include value history in plan files`

## Risks

- **A wrong value saved without anyone noticing.** It can't be rebuilt later. The tests for each reason not to save read the browser's storage, not only the card. To prove them, briefly remove the check for missing prices and see its test fail.
- **Saving while prices arrive.** One late price would give a total that is too low. A test delays one price file and checks that nothing is saved until it arrives.
- **Older tests.** The card adds amounts to the Current Holdings tab, so tests that search the whole tab may match it. They would be narrowed, never loosened.
- **Size.** PR 2 is likely to go over 400 lines, mostly tests. If so, the pull request says by how much.

## Proof

- Every test above, seen failing first, and all gates in `AGENTS.md`, for each pull request.
- Screenshots of cases 1 and 3 on desktop and phone, using the made-up figures in the spec.
