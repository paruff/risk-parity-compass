# Intent: example balances never pass as my money

**Status:** Draft
**Issue:** [#120](https://github.com/paruff/risk-parity-compass/issues/120)

## Problem

The app starts with example balances: $50,000 Taxable, $30,000 Traditional IRA / 401k and $20,000 Roth IRA. Before [#115](https://github.com/paruff/risk-parity-compass/pull/115), when I changed one of them, the other two were saved as if I had typed them. If my plan was saved that way, the app still counts them, labelled "Typed balance". My total is too high, and so are my targets, trades and retirement numbers.

Example: I typed $60,000 for Taxable and hold 100 shares at $600.00 there. I have nothing in an IRA. The app shows $110,000. It should show $60,000.

## Proposed outcome

When I open an older plan, example money I never entered is not counted as mine without my knowing. Serves O8, and alters FR-19a, which says a typed balance is always used for an account with no shares or cash.

## Who and what it affects

- People whose plan was saved before #115 with one or two example balances changed. New visitors are not affected: changing one example now sets the others to $0.
- Saved scenarios and exported plan files from that time, which can hold the same leftovers.
- Total, targets, trades and retirement results for those plans.

## Constraints

- Nobody loses a balance they really typed. The app cannot tell a real $30,000 in a Traditional IRA from a leftover example, because the saved plan looks the same.
- A plan where all three examples are unchanged keeps working as it does now.
- If a total changes, the app says why.
- Someone who has answered or corrected this is not asked again.

## Open questions

- **What happens to a balance that matches its example exactly, when another one was changed?**
  - **Ask once (recommended):** keep counting it, and show a notice naming the account and amount, with "Keep" and "Set to $0". No real balance is lost, and the total is right after one click.
  - **Set it to $0 and say so:** right for most people at once, but wrong for anyone who really has that amount until they type it again.
  - **Leave it:** the label already says "Typed balance", and the person can set it to $0 themselves. No work, but nothing points out the problem.
- **Do saved scenarios and imported plan files get the same treatment when they are loaded?** Recommended: yes, or the examples come back.
