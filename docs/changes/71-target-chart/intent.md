# Intent: see at a glance how far I am from target

**Status:** Accepted
**Issue:** [#71](https://github.com/paruff/risk-parity-compass/issues/71)

## Problem

After an analysis I want to see which holdings are furthest from target. The bars on the Risk Parity Targets tab don't show me. Each bar is stretched to its own scale, so a small holding can look as big as a large one, and I end up reading the numbers one by one.

Example: I hold $60,000 of SPY, $19,000 of TLT, $9,000 of VNQ and $1,000 in cash. My targets are 50% SPY and 50% TLT.

| | Now | Target | Off target | Bar today |
|---|---|---|---|---|
| SPY | 67.4% | 50.0% | +17.4 points | Full width |
| TLT | 21.3% | 50.0% | −28.7 points | Under half |
| VNQ | 10.1% | 0.0% | +10.1 points | Full width |
| Cash | 1.1% | 0.0% | +1.1 points | Full width |

Cash, at 1.1%, looks the same as SPY, at 67.4%. The bars don't show how far off each one is, either: that is only in the table below.

## Proposed outcome

One chart shows every holding's current weight against its target on a shared scale, so the biggest gaps stand out without reading numbers. The same figures are available as text. Serves O9 through FR-21.

## Who and what it affects

- Anyone deciding what to trade after an analysis.
- The Risk Parity Targets tab, where the chart replaces today's bars.
- Nothing saved, and no calculation: weights, targets and trades stay as they are.

## Constraints

- Targets still appear only after Run Analysis, as decided for [#70](https://github.com/paruff/risk-parity-compass/issues/70).
- Every holding is included, as well as cash and holdings outside the ticker list.
- Over and under target are never shown by colour alone, and a screen reader gets the same numbers.
- Readable on a phone without sideways scrolling.
- No chart library, as `DESIGN.md` says.
- What each account looks like after the trades is [#72](https://github.com/paruff/risk-parity-compass/issues/72), and value over time is [#73](https://github.com/paruff/risk-parity-compass/issues/73).

## Questions, answered by the owner on 2026-12-26

- **What should stand out first:** size, with the gap marked. A bar for the current weight, a line for the target, and the gap written beside it.
- **Order:** furthest from target first.
- **A typed balance:** gets one more row, "Typed balances", with no target, so the chart accounts for the whole total.
