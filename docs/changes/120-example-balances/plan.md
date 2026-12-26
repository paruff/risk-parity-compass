# Plan: example balances never pass as my money

**Status:** Accepted
**Spec:** [spec.md](spec.md)

One branch, `feat/120-example-balances`, and one pull request that closes #120.

"Case" means a row in the spec's test values. Balances are Taxable / Traditional / Roth. Every test is written first and seen failing.

## Files that change

| File | Change |
|---|---|
| `src/utils/finance.js` | Add `leftoverExamples` |
| `src/utils/storage.js` | Check `examplesToCheck` in saved plans, plan files and scenarios |
| `src/components/ExampleNotice.jsx` | New: the notice |
| `src/App.jsx` | Hold the list, work it out when missing, save it, act on answers |
| `src/utils/__tests__/leftoverExamples.test.js` | New: unit tests |
| `src/utils/__tests__/savedData.test.jsx`, `storage.test.js` | The new field, valid and damaged |
| `tests/e2e/example-balances.spec.js` | New: end-to-end tests |
| `docs/prd.md`, `README.md` | FR-19c under Built; one sentence on the question |

## Order of work

### 1. Which balances are in question

- [ ] Write `leftoverExamples.test.js`. `leftoverExamples(typedBalances)` returns account names in the usual account order, whether or not the account holds shares.

  | Typed balances | Expected |
  |---|---|
  | 60,000 / 30,000 / 20,000 (case 1) | Traditional, Roth |
  | 50,000 / 30,000 / 90,000 (case 6) | Taxable, Traditional |
  | 50,000 / 120,000 / 20,000 (case 7) | Taxable, Roth. The notice leaves out Taxable, because shares hide it |
  | 50,000 / 30,000 / 20,000 (case 8) | None |
  | 60,000 / 30,000.01 / 0 (case 10) | None |
  | Taxable missing / 30,000 / 20,000 | Traditional, Roth |
  | None saved at all | None |

- [ ] Add the function beside `isExample`.

### 2. The saved field

- [ ] Tests for `examplesToCheck`: a list of known accounts and an empty list are kept unchanged. A string, an unknown account name or a number in the list is dropped on load and reported as "typed balances". In a plan file, those are refused, as any other damaged field is.
- [ ] Add it to `PLAN_FIELDS` and `PART_NAMES`. Scenarios use the same checks, so they need nothing more.

### 3. The notice and the answers

- [ ] Write `example-balances.spec.js`:

  | Test | Expected |
  |---|---|
  | Case 1, opened | $110,000; asks about Traditional $30,000 and Roth $20,000 |
  | …reloaded without answering | Asks again |
  | Case 3: keep Traditional, set Roth to $0 | $90,000; notice gone, and still gone after a reload |
  | Cases 2 and 4: analyse, set both to $0, analyse again | $60,000; "Inputs changed" shows in between; SPY target value $55,000, then $30,000 |
  | Case 7 | $200,000; asks only about Roth |
  | Case 8, and a new visitor | $100,000; no question |
  | New visitor types 60,000 and then 30,000, and reloads | $90,000; no question |
  | Case 11 | $110,000; no question |
  | Case 12, with the year fixed at 2026 and birth year 1953 | Required distribution at 73 is $1,132, then $0 |
  | Traditional changed to 45,000 in the sidebar | Only Roth is still asked about |
  | Case 1 as an older scenario, loaded, answered, then loaded again | Asks once; $60,000 the second time |
  | Case 1 as an older plan file, imported, answered, exported | Asks; the exported file has an empty `examplesToCheck` |
  | Answered with the keyboard only | Focus moves to the next question, then to the current tab |
  | Accessibility check with the notice showing | No violations |

- [ ] `App.jsx`: `examplesToCheck` starts from the saved list, or from `leftoverExamples(accounts)` when there is none. It is saved in the plan, in plan files and in each saved scenario.
- [ ] The notice lists the accounts in `examplesToCheck` whose value comes from a typed balance.
- [ ] Loading a scenario or importing a plan sets the list again, whenever that data has balances.
- [ ] "Keep" removes the account from the list. "Set to $0" also sets its typed balance to 0. Both update the scenario loaded last, found by its timestamp. If it was deleted, nothing happens to it.
- [ ] Changing a balance in the sidebar removes that account from the list. It does not change the scenario: only the two buttons do that.
- [ ] Undo on the jump warning restores the list along with the typed balances.
- [ ] `ExampleNotice.jsx`: the spec's wording for one balance and for several, buttons at least 44px high whose names include the account, placed above the shares notice.

### 4. Documents

- [ ] `docs/prd.md`: add FR-19c under Built. README: one sentence where it explains typed balances.
- [ ] Commit: `feat: ask once about leftover example balances`

## Risks

- **A real balance set to $0 without a click.** Only the button or the person's own typing may change one. The first two tests check the total before any answer.
- **Asking about new balances.** If the list were worked out as someone types, or not saved as empty, a new visitor could be asked. The new visitor test reloads for this reason.
- **Existing tests.** Several start from a plan with $50,000 in Taxable and $0 elsewhere, which now counts as older data. The question stays hidden where Taxable holds shares. If a test does see it, give its data an empty `examplesToCheck`, and list each one in the pull request.
- **A reload between loading a scenario and answering.** The app no longer knows which scenario was loaded, so the answer goes only into the current plan, and that scenario asks again next time. Accepted: it costs one extra click and loses nothing.

## Proof

- Every test above, seen failing first, and all gates in `AGENTS.md`.
- To prove the tests catch it: briefly make the app work the list out on every render, and see the new visitor test fail.
- Screenshots of the notice on desktop and phone, using the made-up figures above.
