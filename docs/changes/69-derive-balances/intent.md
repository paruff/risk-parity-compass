# Intent: account balances come from my shares

**Status:** Draft
**Issue:** [#69](https://github.com/paruff/risk-parity-compass/issues/69)

## Problem

I track shares, because prices change and my share count doesn't. The app asks for both: my shares, and a balance I type for each account. The typed balance is the one that drives my targets, trades and retirement numbers, so they are wrong as soon as prices move. My shares are only used to warn me that the two disagree.

## Proposed outcome

I enter the shares and cash I own in each account, and that derives the account's balance: shares × price, plus cash. Targets, trades and retirement all use it. Serves O8 through FR-19.

Example: 100 shares at $600.00 plus 200 shares at $95.00 plus $1,000 cash is an $80,000 account.

## Who and what it affects

- The Accounts inputs in the sidebar, and the Holdings, Trades, Portfolios and Retirement tabs.
- Saved state, saved scenarios and exported plan files, which all store typed balances.
- FR-17 and FR-18, which compare shares with the typed balance.

## Constraints

- Nobody loses a number they already saved, and old plan files still import.
- Works with the bundled prices. No new network requests.
- Showing values before Run Analysis is a separate change, [#70](https://github.com/paruff/risk-parity-compass/issues/70).

## Open questions

- What happens to balances people have already typed, when there are no shares to go with them?
- What about someone planning retirement who knows a balance but not the shares: keep a typed balance as an option, or drop it?
- What does an account show when one of its tickers has no price?
- The 5% mismatch warning catches typing errors today. With nothing to compare against, should something replace it?
