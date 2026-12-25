# Intent: show what my shares are worth when I open the app

**Status:** Draft
**Issue:** [#70](https://github.com/paruff/risk-parity-compass/issues/70)

## Problem

I open the app to see what I have, and it shows me share counts with no values. I have to click Run Analysis first, every time. The prices are already there: the app loads one for each ticker in my list as it opens, to check the ticker is valid, and then throws the price away.

When a date does appear, it is misleading. "Price data as of" shows when I ran the analysis, not the day the prices are from, which can be days earlier.

## Proposed outcome

When I open the app, I see what each position and each account's shares and cash are worth, a total, and the date the prices are from. Serves O8 through FR-20.

Values only. How far I am from my target still appears after Run Analysis, and gets its own chart in [#71](https://github.com/paruff/risk-parity-compass/issues/71).

## Who and what it affects

- Anyone returning with saved shares, and anyone entering shares for the first time: the value appears as they type.
- The Holdings tab, and the price date shown above the tabs.
- [#69](https://github.com/paruff/risk-parity-compass/issues/69), which is built next and needs prices before Run Analysis.

## Constraints

- No new requests to other sites, and no extra price files beyond the ones already loaded.
- Targets, trades and retirement results do not change until Run Analysis is clicked. In particular, no trades or "trades if run now" message may appear just because prices have loaded.
- Typed account balances keep working as they do today. Replacing them is #69.
- One missing price does not stop the others from showing.

## Open questions

- When prices load but differ from those used in the last analysis, which does Holdings show? Suggested: the newest, with the "inputs changed" prompt if they differ.
- If tickers have different price dates, which date is shown? Suggested: the oldest, naming the ticker.
- Holdings outside the ticker list are hidden today. Suggested: leave that to #69, which shows and prices them.
