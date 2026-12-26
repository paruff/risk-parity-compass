# Spec: example balances never pass as my money

**Status:** Draft
**Intent:** [intent.md](intent.md)

## Requirements

| ID | Requirement | Outcome |
|---|---|---|
| FR-19c (new) | A typed balance that may be a leftover example is named once, with "Keep" and "Set to $0". It counts until the person answers. | O8 |
| FR-19a (unchanged) | An account with no shares and no cash uses its typed balance, labelled as typed. | O8 |

FR-19a keeps its meaning, because the balance still counts until someone sets it to $0. The intent expected it to change; asking first makes that unnecessary. Contract 12 in `docs/spec.md` does not change either.

## What the code does today

- The example balances are $50,000 Taxable, $30,000 Traditional IRA / 401k and $20,000 Roth IRA. While all three are unchanged, they are labelled "Example balance" and stop counting once shares or cash are entered.
- Changing one sets the other two to $0. Before [#115](https://github.com/paruff/risk-parity-compass/pull/115) it left them as they were, so older plans can hold one or two leftovers, which now count as typed.
- Nothing in a saved plan or scenario says which version saved it.

## Design

### Which balances are in question

When a plan or scenario is loaded that has never been checked, an account's typed balance is in question if both are true:

- it equals that account's example to the cent, and
- at least one other account's typed balance differs from its example.

If all three match, none is in question: they are still the examples, and today's rules apply.

### What the user sees

A notice at the top of the page, with the other notices, for each balance in question that is counted now. One hidden behind shares or cash is not mentioned.

> **Are these balances yours?** They match the examples this app starts with, and they count toward your total.
>
> Traditional IRA / 401k: $30,000 [Keep] [Set to $0]
>
> Roth IRA: $20,000 [Keep] [Set to $0]

With one balance it reads "Is this balance yours? It matches the example this app starts with, and it counts toward your total."

- **Keep** removes that line. Nothing else changes.
- **Set to $0** removes the line and sets the typed balance to $0. The total changes at once, and an analysis or projection already on screen is marked as out of date, as for any other edit.
- **Changing the balance in the sidebar** also answers the question for that account.
- The notice goes away when every line is answered. Until then it returns each time the app opens. There is no "Dismiss", because that would leave the total in doubt.

### What is saved

A new field, `examplesToCheck`, lists the accounts still in question. It sits beside `accounts` in the saved plan, in exported plan files and in each saved scenario.

| `examplesToCheck` | Meaning |
|---|---|
| Missing | Saved before this change: check it now |
| A list of accounts | Checked; these are not answered yet |
| An empty list | Checked, nothing left to ask |

New visitors start with an empty list, so a balance of exactly $30,000 typed from now on is never questioned.

### Scenarios and plan files

- **Loading a scenario or importing a plan** replaces the list along with the balances.
- **Answering after loading a scenario** saves the answer in that scenario as well as in the current plan. Otherwise the same question would come back every time it is loaded. "Set to $0" therefore changes the balance stored in the scenario.
- **Saving a scenario** includes any questions not answered yet.
- **Importing a plan** does not ask about the scenarios inside it until one is loaded.

### Code

- `src/utils/finance.js` gains a pure function, `leftoverExamples(typedBalances)`, which returns the accounts in question.
- `src/utils/storage.js` checks the new field like the others: it must be a list of known account names. If it is damaged, it is dropped and the balances are checked again.
- `src/App.jsx` holds the list, works it out when the field is missing, and remembers which scenario was loaded last.
- A new component, `src/components/ExampleNotice.jsx`, shows the notice.

The data format stays at version 2, because a missing field already has a meaning.

## Test values

Worked by hand. SPY $600.00. Balances are Taxable / Traditional / Roth.

| # | Input, saved before this change | Expected |
|---|---|---|
| 1 | 60,000 / 30,000 / 20,000 typed; 100 SPY in Taxable | Total 60,000 + 30,000 + 20,000 = **$110,000**. Asks about Traditional $30,000 and Roth $20,000 |
| 2 | 1, both set to $0 | Total **$60,000** |
| 3 | 1, Traditional kept and Roth set to $0 | Total **$90,000** |
| 4 | 1 and 2, with SPY and TLT given the same price history, so each target is 50% | Target value of each: **$55,000**, then **$30,000** after a new analysis |
| 5 | 120,000 / 30,000 / 20,000 typed, no shares | Total **$170,000**. Asks about $30,000 and $20,000 |
| 6 | 50,000 / 30,000 / 90,000 typed, no shares | Total **$170,000**. Asks about $50,000 and $30,000 |
| 7 | 50,000 / 120,000 / 20,000 typed; 100 SPY in Taxable | Total 60,000 + 120,000 + 20,000 = **$200,000**. Asks only about Roth $20,000 |
| 8 | 50,000 / 30,000 / 20,000 typed, no shares | Total **$100,000**, "Example balance", no question |
| 9 | 8, with 100 SPY in Taxable | Total **$60,000**, no question |
| 10 | 60,000 / 30,000.01 / 0 typed | Total **$90,000.01**, no question |
| 11 | 1 with an empty `examplesToCheck` | Total **$110,000**, no question |
| 12 | 1, age 73, divisor 26.5 | Required distribution for Traditional 30,000 ÷ 26.5 = **$1,132.08**; **$0** after "Set to $0" |

End-to-end tests cover 1 to 4, 8 and 11, and also:

- the question returns after a reload until answered, and not afterwards
- a new visitor who types $30,000 is not asked, then or after a reload
- an older scenario asks when loaded, and not when loaded again after an answer
- an older plan file asks when imported, and an exported plan carries the answers
- the notice works from the keyboard and has no accessibility violations

Unit tests cover the rest.

## Concerns

- **Some people will be asked about real money.** Someone who really has exactly $30,000 sees one question and clicks "Keep". The same goes for a balance typed since #115 shipped on 2026-12-25, because those plans are not marked either.
- **The total stays too high until answered.** That follows from asking first. The notice says the balance is being counted.
- **Leftovers behind shares are not mentioned.** They don't count. If the shares are later removed and that balance starts counting, the question appears then.
- **"Set to $0" has no Undo.** The amount is one of three known figures and can be typed back in.
- **Several notices at once.** An older plan can also show "Account values now come from your shares". This one goes above it, because it needs an answer.
- **Accessibility:** each button's accessible name includes its account, such as "Keep $30,000 in Traditional IRA / 401k". After an answer, focus moves to the next question, or to the current tab when none is left.
- **Privacy:** nothing leaves the browser.

## Answers to the intent's open questions

Both were answered by the owner in the intent: ask once, and treat scenarios and plan files the same way.

One choice here goes beyond those answers and needs the owner's agreement: an answer is also saved in the scenario it came from.
