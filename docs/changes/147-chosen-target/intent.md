# Intent: my target is the weights I chose

**Status:** Draft
**Issue:** [#147](https://github.com/paruff/risk-parity-compass/issues/147)

## Problem

I follow a portfolio with set weights. When I load it, the app keeps its funds but replaces its weights with equal-risk weights worked out from the last year of prices. Nothing tells me, and I can't enter my own weights anywhere.

Example: I hold $1,000,000 in a Golden Butterfly, already at 20% in each fund. Read from the app on 2026-12-27, with the default one-year lookback:

| Fund | I hold | Golden Butterfly | Target the app sets |
|---|---|---|---|
| VTI | 20% | 20% | 6.6% |
| VIOV | 20% | 20% | 6.1% |
| VGLT | 20% | 20% | 11.8% |
| SHY | 20% | 20% | 71.8% |
| GLDM | 20% | 20% | 3.8% |

I need no trades. The app suggests about $696,000 of sales, about $296,000 of them in my taxable account. Golden Ratio is worse: its 6% in T-bills becomes 95%.

The Portfolios tab adds to the confusion. Its "Current" column shows the app's target, not what I hold.

## Proposed outcome

My target is the weights I load or type in. It stays the same until I change it. If I already hold those weights, the app says no trades are needed. Serves O4 and O9, and changes FR-1.

## Who and what it affects

- Everyone who sees a target: the Risk Parity Targets, Trades, Retirement and Portfolios tabs all use it.
- Retirement results, because they are worked out from the target weights.
- Saved plans, scenarios and exported files, which need to hold the weights.
- The comparison on the Portfolios tab, which should show what I hold, my target and the template separately.
- How trades are placed across accounts, and the trade trigger, do not change.

## Constraints

- Weights must total 100%. The app says what is missing or over, and never adjusts them for me.
- I can always see where my target came from: a named template, my own weights, or equal risk.
- Changing a loaded template's weights makes them mine; the app stops calling them by the template's name.
- A saved plan never gets a different target without telling me.
- Older exported plans still import.
- A target and its trades need only a current price for each fund, not price history.
- Usable on a phone and with a screen reader.

## Not included

- Changing where prices come from ([#77](https://github.com/paruff/risk-parity-compass/issues/77)).
- Re-checking the templates' published weights ([#79](https://github.com/paruff/risk-parity-compass/issues/79)).
- A separate trade trigger for each fund.

## Decided by the owner on 2026-12-27

- **What "target" means:** the weights I load or type in.
- **What happens to equal risk:** a "Suggest equal-risk weights" button fills in weights for me to accept or change. After that they stay fixed like any others.

## Open questions

- **What do existing plans show?** Suggested: keep their present weights, labelled "Equal risk, from your earlier plan", and ask once whether to keep them.
- **What if I add a fund without a weight?** Suggested: it starts at 0% and the app asks for weights before it suggests trades.
- **Can cash have a target?** Suggested: yes. Golden Ratio includes 6% cash, which the app stands in for with BIL today.
- **What happens to a fund I hold that isn't in my target?** Suggested: as now, its target is 0% and it appears as a suggested sale.
