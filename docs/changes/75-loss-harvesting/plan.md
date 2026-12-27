# Plan: see which losses I could use, and what would spoil them

**Status:** Accepted
**Spec:** [spec.md](spec.md)

Three pull requests, merged in order. The last closes #75.

| PR | Branch | Delivers |
|---|---|---|
| 1 | `feat/75-wash-sale-check` | Calculations and the same-index list. Nothing visible |
| 2 | `feat/75-loss-list` | The card with losses and warnings, and the same check on suggested sales |
| 3 | `feat/75-tax-saved` | Tax rates and the tax a loss could save |

The list and the check on suggested sales arrive together, so the app never says "This app does not check that yet" above a card that does.

"Case" means a row in the spec's test values. Every test is written first and seen failing.

## PR 1: calculations

| File | Change |
|---|---|
| `src/utils/harvest.js`, `src/utils/__tests__/harvest.test.js` | New, pure |
| `src/utils/same-index.json` | New: the groups, each with its index, sources and the date checked |
| `src/utils/lots.js` and its tests | `saleGain`'s choice of shares moves into its own function, so the check uses the very same shares |
| `docs/spec.md`, `README.md` | The contract for the check; the list's sources |

- [ ] Check each fund in the list against its company's own page. Remove a fund whose index can't be confirmed there, and correct the spec's table in the same commit.
- [ ] `lots.js`: `sharesSold(lots, { sold, sellFirst })` returns `[{ lot, shares }]`, in the order sold. `saleGain` uses it, and its existing tests pass unchanged.
- [ ] `harvest.js`. Dates are `YYYY-MM-DD` text, and the caller passes today's.

  | Function | Returns |
  |---|---|
  | `addDays(day, n)` | The date n days later or earlier |
  | `sameFund(a, b)` | `same`, `similar` or `null` |
  | `washSale(sold, { lots, trades, prices, today })` | For the sold parts `[{ ticker, lot, shares }]`: `{ loss, gone, postponed, matches }`. Each match gives the purchase, the shares matched and the loss affected |
  | `lossCandidates({ lots, held, prices, trades, today })` | `{ rows, total, leftOut, undated }`: each lot at a loss with its check, the check with all of them sold, the funds left out and why, and shares with no recorded date |
  | `taxSaved(counts, { income, longTerm, separately })` | `{ gains, income, carried }`, with `null` where a rate isn't set |

- [ ] A purchase is counted in its own fund's shares and converted at each match. One purchase can then cover lots of two similar funds without being used twice.
- [ ] Unit tests:

  | Test | Expected |
  |---|---|
  | Cases 1 to 11 | Every figure in the spec's table, to the cent |
  | The date table | Nov 27 counts and Nov 26 doesn't; Jan 27 and Jan 10 are the first days |
  | A window across the end of February and across a clock change | Still 30 days |
  | The four properties, on random lots and purchases | They hold |
  | A SPY lot and a VOO lot at a loss, with one SPY purchase | The purchase is used once in the total |
  | Suggested purchases in an IRA and the taxable account, too few for both | The IRA one is matched first |
  | A similar fund with no price | The whole loss is at risk |
  | More shares in lots than held; no price; fewer shares in lots | Left out with the reason; the same; listed, with the undated shares counted |
  | A lot at a loss under one cent | Not listed |
  | The list's data | Every fund has a bundled price, is in one group only, and has a source and a date |

- [ ] Commit: `feat: add the wash-sale check and loss calculations`

## PR 2: the card and the warnings

| File | Change |
|---|---|
| `src/components/LossCandidates.jsx` | New: the card and checklist |
| `src/components/WashReasons.jsx` | New: the reasons, for both cards |
| `src/components/TaxableGains.jsx` | The check on suggested sales, replacing the old note |
| `src/tabs/TradesTab.jsx`, `src/App.jsx` | Showing the card, with or without trades |
| `tests/e2e/loss-harvesting.spec.js` | New |
| `tests/e2e/taxable-gains.spec.js` | The old note's test, changed to the new wording |
| `README.md`, `Known Limitations.md` | What it does and can't see |

- [ ] The analysis also keeps the prices it used, next to its trades and taxable shares, so later price changes on screen can't mix into the figures.
- [ ] The reasons are written by one shared function, used by both cards.
- [ ] Component tests check the exact figures and texts of cases 1 to 5 and 9 to 11, where the trades are given.
- [ ] End-to-end. The analysis decides what to buy, so each test reads that from the trades table and works out the amount at risk itself, without the app's code.

  | Test | Expected |
  |---|---|
  | A SPY lot at a loss, with SPY suggested in an IRA | The loss, the part at risk, "gone for good" and the date |
  | The same, with a similar fund suggested | "may count as the same fund" |
  | A second lot bought in the last 30 days | "postponed", and the date to sell |
  | No trades needed | The card still shows |
  | No lots; no losses | No card; "None of your lots is at a loss" |
  | Too many lots; an unanswered import question | The fund is named; the card only asks me to choose |
  | Nothing at risk | "None found", and the checklist is still shown |
  | A suggested sale at a loss, with and without a conflict | The reason under its row; the new note |
  | Trades and their sizes, with and without lots | The same |
  | Keyboard, screen reader, 360px, and 390px at 130% text | No accessibility violations; nothing scrolls sideways; no amount split |

- [ ] Commit: `feat: list taxable losses and warn about wash sales`

## PR 3: the tax saved

| File | Change |
|---|---|
| `src/components/LossCandidates.jsx` | The three choices and two savings columns |
| `src/utils/storage.js` and its tests, `src/App.jsx` | The `taxRates` field: load, check, save, export and import |
| `src/components/PlanTools.jsx` | The line beside the export button |
| `tests/e2e/loss-harvesting.spec.js`, and the two tests that check that line | New tests; the new wording |
| `docs/prd.md`, `docs/spec.md`, `README.md`, `Known Limitations.md` | FR-25 to Built, with FR-25a to FR-25c; the new field |

- [ ] A rate that isn't one of the choices becomes "Not set", and the rest of the plan is kept. This is not reported as damage, because choosing it again takes a second.
- [ ] Storage tests: no field; a rate of 0, which is kept and not read as "Not set"; a rate that isn't a choice; not an object; an export and import that gives the same rates; a file without rates, which leaves mine.
- [ ] End-to-end:

  | Test | Expected |
  |---|---|
  | No rates; one rate; both | A line asking me to choose; one savings column; two |
  | Case 6 on screen, then "Married, filing separately" | $1,410 and $660 with $6,400 left over; then $330 with $7,900. The $3,000 in the text becomes $1,500 |
  | A long-term rate of 0% | $0, not blank |
  | Rates after a reload, and through a plan file | Kept |
  | A plan from before this change | Opens as before, with no notice |
  | Screen reader and both phone sizes, with all columns showing | As in PR 2 |

- [ ] Commit: `feat: show the tax a loss could save`

## Risks

- **A missed wash sale that looks like a clean result.** Expected figures are worked out by hand or in the test, never with the app's own functions. To prove the tests, briefly break the 30-day limit, the IRA-first order and the "used once" rule, and see them fail.
- **A wrong entry in the same-index list.** Funds change index. The date checked is stored with each group, and `Known Limitations.md` says the list can go out of date.
- **Changing `saleGain`.** It already works and is on the live site, so its shares are moved, not rewritten, and its tests are left as they are.
- **Older tests.** The new card adds a table and text to the Trades tab. Tests that match too widely would be narrowed, never loosened.
- **Size.** PRs 1 and 2 are likely to go over 400 lines, mostly tests. If so, the pull request says by how much.

## Proof

- Every test above, seen failing first, and all gates in `AGENTS.md`, for each pull request.
- Screenshots of the card on desktop and phone, using the made-up figures in the spec.
