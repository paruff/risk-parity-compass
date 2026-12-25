# Roadmap: Risk Parity Compass

What comes next, and why in that order. **Progress lives in [GitHub milestones](https://github.com/paruff/risk-parity-compass/milestones), not here.** Outcomes are defined in [`vision.md`](vision.md) and requirements in [`prd.md`](prd.md).

| When | Milestone | Outcome | Why now |
|---|---|---|---|
| **Now** | [M8](https://github.com/paruff/risk-parity-compass/milestone/9): Portfolio defined by shares | O8 | Everything else depends on values you can trust. Today a typed balance goes stale when prices move. |
| **Next** | [M9](https://github.com/paruff/risk-parity-compass/milestone/10): See and rebalance | O9 | The everyday use: see the drift, make the trades. |
| **Next** | [M10](https://github.com/paruff/risk-parity-compass/milestone/11): Tax-loss and tax-gain harvesting | O11 | Rebalancing in a taxable account has a tax cost the app doesn't show. Needs M8, because lots are shares with a date and a cost. |
| **Next** | [M11](https://github.com/paruff/risk-parity-compass/milestone/12): Ready for the Risk Parity Radio community | O10 | Must finish before the announcement, including the price source's terms. |
| **Later** | [M12](https://github.com/paruff/risk-parity-compass/milestone/13): Spending rules | O1 | More choice for people already drawing down. |

M1 to M7 have shipped; see the [closed milestones](https://github.com/paruff/risk-parity-compass/milestones?state=closed).

## Not scheduled

- Long-bond and commodity series for the long-run history.
- Grouping the props passed to each tab.
- Dropping the migration of `shannonsdemon_*` saved data.

## Changing this file

Edit it when the order or the reasons change. A new milestone needs an outcome in the vision and at least one requirement in the PRD, unless it only fixes defects.
