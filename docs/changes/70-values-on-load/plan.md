# Plan: show what my shares are worth when I open the app

**Status:** Accepted
**Spec:** [spec.md](spec.md)

One branch, `feat/70-values-on-load`, and one pull request that closes #70. Build #69 straight after, because the mismatch warning shows more often in between.

## Files that change

| File | Change |
|---|---|
| `src/utils/finance.js` | Add `valueByTicker`, `oldestQuote`, `unpricedHoldings` and `fmt.day` |
| `src/utils/__tests__/loadedValues.test.js` | New: unit tests for those four |
| `src/App.jsx` | Keep the loaded quotes, build `displayPrices`, pass both to Holdings and the date line |
| `src/tabs/HoldingsTab.jsx` | New title, loading text and the two notes |
| `src/components/PriceDate.jsx` | New: the price-date line |
| `tests/e2e/helpers/mockPrices.js` | Optional price, date or missing file per ticker |
| `tests/e2e/values-on-load.spec.js` | New: end-to-end tests |
| `README.md`, `Known Limitations.md`, `docs/prd.md` | "Collected" wording; FR-20 moves to Built |

Functions, all pure:

- `valueByTicker(currentHoldings, prices)` → `{ [ticker]: dollars }` across accounts. This is the loop now inside `App.jsx`, moved so both price sets can use it.
- `oldestQuote(tickers, quotes)` → `{ asOf, tickers, mixed }` or `null`. `tickers` are those sharing the oldest date, in list order. Quotes without a date are ignored.
- `unpricedHoldings(currentHoldings, tickers, prices)` → `{ noPrice, notListed }`. Only shares above 0 count, never cash, and each ticker appears once.
- `fmt.day('2026-10-28')` → `'Oct 28, 2026'`, formatted in UTC so it is the same in every time zone.

## Order of work

### 1. Calculations

- [ ] Write `loadedValues.test.js` and watch it fail. Holdings: Taxable 100 SPY, 200 TLT, $1,000 cash. Prices: SPY 600, TLT 95.

  | Test | Expected |
  |---|---|
  | `valueByTicker` | `{ SPY: 60000, TLT: 19000 }` |
  | …with 10 more SPY in Roth IRA | `SPY: 66000` |
  | `oldestQuote`, both 2026-10-28 | that date, `['SPY', 'TLT']`, `mixed: false` |
  | …TLT dated 2026-12-24 | 2026-10-28, `['SPY']`, `mixed: true` |
  | …no quote has a date | `null` |
  | `unpricedHoldings` with 50 XYZ listed and 40 VNQ not listed | `{ noPrice: ['XYZ'], notListed: ['VNQ'] }` |
  | …with shares of 0, and cash | both lists empty |
  | `fmt.day('2026-10-28')` | `'Oct 28, 2026'` |

- [ ] Add the functions, and use `valueByTicker` in `App.jsx` for the existing calculation. All existing tests still pass.
- [ ] Commit: `feat: add calculations for values on load`

### 2. Values on the Holdings tab

- [ ] Extend the test helper: `mockPrices(page, closes, timestamps, perTicker = {})`. An entry of `{ price, asOf }` scales the daily prices so the last one is `price`; `null` answers 404. Existing calls behave as before.
- [ ] Write `values-on-load.spec.js` and watch it fail. Each test saves state in the browser first, then opens the app and does **not** click Run Analysis.

  | Test | Expected |
  |---|---|
  | Spec case 1 | $60,000, $19,000, total $80,000; weights 75.0% and 23.8% |
  | Case 3: SPY typed as 110 | $66,000 and $86,000 |
  | Case 4: 50 XYZ, listed, file missing | $80,000 and "No price for XYZ, so it is not included." |
  | Case 5: 40 VNQ, not listed | $80,000 and "Not included: VNQ. These are not in your ticker list." |
  | Case 9: Advanced panel open | No "trades if run now" text, no trade count on the Trades tab, no target percentage |
  | Only XYZ held, file missing | The note still shows, although nothing has a value |
  | Price files held back | "Loading prices…", and no $0 |
  | Price file missing, but a saved quote exists | The saved price is used |
  | Accessibility check with values showing | No violations |

- [ ] In the ticker check in `App.jsx`, store `{ price, asOf }` in `loadedQuotes`. On failure, use `getCachedQuote`, and still mark the ticker as failed. Merge by ticker, so a slow answer for an old list cannot overwrite a newer one.
- [ ] Build `displayPrices` for **listed tickers only**, in this order: override above 0, analysis price, loaded price. Pass it to Holdings with values worked out from it. Analysis, Trades, Retirement and the trade preview keep using `prices`.
- [ ] In `HoldingsTab.jsx`: rename the card to "Holdings value"; show "Loading prices…" while a held, listed ticker has neither a price nor a failed check; add the two notes as plain text; show the card when there is a value, a note or loading.
- [ ] Commit: `feat: show holdings values on load`

### 3. Price date

- [ ] Add tests and watch them fail:
  - Both dates the same: "Prices collected Oct 28, 2026".
  - Case 7: "Prices collected Oct 28, 2026 or later (oldest: SPY)".
  - Case 8: the first test again with the browser in `America/Los_Angeles`.
  - Four tickers, three sharing the oldest date: "(oldest: SPY and 2 more)".
- [ ] Add `PriceDate.jsx` in place of "Price data as of", keeping its `data-timestamp` test id. Change the sidebar line to "Analysis run at" and the time.
- [ ] Commit: `feat: show when prices were collected`

### 4. Documents

- [ ] README: values show on opening, and quotes carry the date they were collected. `Known Limitations.md`: that date can be later than the last trading day.
- [ ] `docs/prd.md`: move FR-20 to Built and link it to M8. In "The main job", say FR-19 is what remains.
- [ ] Commit: `docs: values show on load`

## Risks

- **A phantom "sell everything".** If loaded prices reached the trade preview, it would suggest selling every position. Case 9 guards this; prove it by briefly passing `displayPrices` to the preview and seeing the test fail.
- **A removed ticker still counted.** After an analysis, a ticker taken off the list still has an analysis price. Building `displayPrices` from the list prevents counting it while the note says it is left out. Add a test: analyse, remove TLT, expect $61,000 and the note.
- **Existing tests assume no values before an analysis.** If one fails, check whether the spec changed that behaviour. Update it only if so, and say which in the pull request.
- **Repeated mismatch warnings** until #69 ships, as the spec accepts.

## Proof

- Every unit and end-to-end test above, each seen failing first.
- Case 10, an override changing the value, is covered by a test that opens the app with a saved quote and a missing file, runs the analysis, sets SPY to 610, and expects $61,000 and $81,000.
- All gates in `AGENTS.md`. `Known Limitations.md` and `docs/prd.md` match the behaviour.
- A screenshot of the Holdings tab on opening, in the pull request, using the made-up figures above.
