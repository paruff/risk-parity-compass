# Plan: account balances come from my shares

**Status:** Accepted
**Spec:** [spec.md](spec.md)

Three pull requests, each usable on its own, merged in order. The last closes #69.

| PR | Branch | Delivers |
|---|---|---|
| 1 | `feat/69-held-tickers` | Holdings outside the ticker list are shown, priced, counted and tradable |
| 2 | `feat/69-derived-balances` | Shares × price + cash replaces typed balances everywhere |
| 3 | `feat/69-jump-and-price` | Jump warning with Undo, and the price box |

Until PR 3 merges, emptying an account brings its old typed balance back. It is visible and labeled "Typed balance".

Test prices throughout: SPY $600, TLT $95, VNQ $90; XYZ has no price. "Case" means a row in the spec's test values. "Account 1" is Taxable with 100 SPY, 200 TLT and $1,000 cash: $80,000. Every test is written first and seen failing.

## PR 1: holdings outside the ticker list

**Files:** `src/utils/finance.js`, `src/App.jsx`, `src/tabs/HoldingsTab.jsx`, `src/utils/__tests__/loadedValues.test.js`, `tests/e2e/values-on-load.spec.js`

- [ ] `heldTickers(currentHoldings)` → tickers with shares above 0, no cash, each once, in the order found. Unit tests: two accounts sharing a ticker; zero shares; cash only.
- [ ] `unpricedHoldings(currentHoldings, prices)` → `string[]`. It no longer needs the ticker list, because every held ticker is now priced.
- [ ] `App.jsx`: the price check on load covers the ticker list plus held tickers. Only listed tickers get a ✓ or ✗ in the sidebar. `displayPrices` and the price date cover both.
- [ ] Run Analysis fetches both sets. A failure in a listed ticker stops it, as today. A failure in any other held ticker does not. Volatility, correlation, targets and the backtest use only listed tickers.
- [ ] Holdings: "Also held here" in each account lists its other tickers, with an editable share box and value, and the note "Not in your target list. Add it to keep it." A row stays visible while its box is being edited, even at 0. The "Not included" note from #70 goes away. A holding with no price says "No price, counted as $0".
- [ ] End-to-end:

  | Test | Expected |
  |---|---|
  | Case 5: account 1 plus 40 VNQ, unlisted | $3,600 under "Also held here"; total $83,600 |
  | …then Run Analysis | A trade to sell 40.00 VNQ in Taxable |
  | 50 XYZ, unlisted, then Run Analysis | Analysis completes; "No price, counted as $0"; no XYZ trade |
  | Load a template that drops TLT | TLT still shown, $19,000 |
  | #70's "outside the ticker list" and "removed after an analysis" tests | Updated: now counted, not left out |

- [ ] Commit: `feat: show and price holdings outside the ticker list`

## PR 2: balances come from shares

**Files:** `src/utils/finance.js`, `src/App.jsx`, `src/tabs/HoldingsTab.jsx`, `src/tabs/RetirementTab.jsx`, new `src/components/AccountBalances.jsx`, new `src/utils/__tests__/accountBalances.test.js`, `src/utils/__tests__/shareValidation.test.js`, `tests/e2e/cash.spec.js`, new `tests/e2e/derived-balances.spec.js`, `docs/prd.md`, `docs/spec.md`, `README.md`

- [ ] `EXAMPLE_BALANCES` moves from `App.jsx` to `finance.js`.
- [ ] `accountBalances(currentHoldings, typedBalances, prices)` → per account `{ balance, source, missing }`, with `source` one of `shares`, `typed`, `example`, `empty`. Always returns all three accounts. Unit tests: cases 1 to 8; negative or non-numeric typed balances count as 0; all three example figures with shares anywhere count as 0.
- [ ] Unit tests with existing functions, on derived balances: case 9 (sell $20,000 SPY, buy $21,000 TLT, $0 left) and case 10 ($265,000, required distribution $10,000).
- [ ] `App.jsx`: replace `accounts` and `totalValue` with derived values everywhere they are read. Keep `accounts` as the typed figures for saving. Run Analysis derives from the prices it just fetched, not from what is on screen.
- [ ] Run Analysis is enabled when any account has shares, cash or a balance. The "inputs changed" check covers shares, cash, overrides, and typed balances only where used.
- [ ] Editing one untouched example balance sets the other two to $0.
- [ ] `AccountBalances.jsx`, for the sidebar: value and label per account; a balance box only when there are no shares or cash; "Loading prices…" instead of a partial figure.
- [ ] Remove `validateAccount`, `AccountReconcile`, their tests, and the "vs account total" text. Position weights use the derived balance.
- [ ] "Excludes 1 holding with no price" beside the header total, the account and the retirement results.
- [ ] One-time notice, "Account values now come from your shares", when saved data has both shares and a different typed balance. Dismissing it is remembered in `prefs.sharesNoticeSeen`.
- [ ] End-to-end, in `derived-balances.spec.js`: cases 1, 3, 7 and 8; case 9 through the Trades tab; a reload; importing an old plan file with both shares and balances; a retirement projection from a typed balance alone; "Excludes" shown with retirement results; the notice shows once; no accessibility violations.
- [ ] Update `cash.spec.js`. Reconciling and "far from the balance" tests give way to derived ones. Cash of $10,000 alone is now 100.0% of a $10,000 total, not 10.0% of $100,000.
- [ ] Docs: contract 12 in `docs/spec.md` §3; FR-19, FR-19a and FR-19b to Built, FR-17 and FR-18 reworded, and "The main job" updated in `docs/prd.md`; README steps.
- [ ] Commit: `feat: derive account balances from shares`

## PR 3: jump warning and price box

**Files:** `src/utils/finance.js`, `src/utils/storage.js`, `src/App.jsx`, `src/tabs/HoldingsTab.jsx`, new `src/components/JumpWarning.jsx`, their unit tests, new `tests/e2e/jump-and-price.spec.js`, `docs/prd.md`, `README.md`, `Known Limitations.md`

- [ ] `valueJump(before, after, tolerance = 0.2)` → `boolean`. Unit tests: cases 11 to 13; exactly 20% ($80,000 → $96,000) is quiet; a fall to 0 warns; `before` of 0 is quiet.
- [ ] Holdings remembers shares and typed balances when a box gets focus, and compares when it loses focus. It warns only if the edited amount was already above 0. A paste compares each account once, after all rows are applied.
- [ ] `JumpWarning.jsx`: the spec's message, announced to screen readers, with Undo and Dismiss buttons at least 44px high. Undo restores shares and typed balances. A newer warning replaces an older one.
- [ ] Emptying an account sets its typed balance to $0.
- [ ] `cleanManualPrices(value)` in `storage.js` → only entries with a valid ticker and a finite price above 0. Used on load and on import. Unit tests: strings, negatives, `NaN`, arrays, and a `__proto__` key are all dropped.
- [ ] `manualPrices` is saved with state and plan files. It ranks last, after override, analysis, loaded and saved prices.
- [ ] "Price per share" box on any holding with no price, and "Your price, entered Dec 25, 2026" once typed. The date is the user's local date.
- [ ] The Run Analysis error for a listed ticker gains the spec's sentence about price history.
- [ ] End-to-end: cases 11 and 14 with Undo by keyboard; first-time entry stays quiet; a paste that jumps; cases 15, 16 and 17; a typed price survives a reload and a plan export and import; no accessibility violations.
- [ ] Docs: price box in README and `Known Limitations.md`; FR-18 in `docs/prd.md`.
- [ ] Commit: `feat: warn on value jumps and accept typed prices`. The pull request closes #69.

## Risks

- **Money moves in the numbers.** Every balance feeds trades and retirement. Cases 9 and 10 pin both, and the existing math tests must pass unchanged.
- **A half-loaded total.** Derived values arrive with prices. Never show or analyse a partial total: "Loading prices…" on screen, and Run Analysis waits for its own fetch.
- **Losing a typed balance.** Only two things clear one: emptying an account, which has Undo, and leaving the example figures behind. Test that adding shares and then undoing brings the typed balance back.
- **An unlisted holding becomes a sell suggestion.** The note beside it says how to keep it.
- **Unexpected test failures.** Change an existing test only where the spec changed the behaviour, and list each one in the pull request.
- **Size.** PR 2 is likely to pass 400 lines because of its tests. If the code alone does, move the notice and the "Excludes" text to PR 3.

## Proof

- Every test above, and all gates in `AGENTS.md`, for each pull request.
- For PR 2, a deliberate break: use the typed balance in Run Analysis, and see case 9's end-to-end check fail.
- Screenshots of Holdings and the sidebar with made-up figures.
- A fresh review of PR 2 before it opens, because it changes the money figures.
