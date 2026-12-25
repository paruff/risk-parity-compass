# Vision: Risk Parity Compass

**Owner:** Phil Ruff

## Why this exists

A self-directed investor who follows risk parity should be able to answer three questions with real arithmetic, not reassurance:

1. **Tracking:** what do I own, and what is it worth now?
2. **Rebalancing:** how far am I from my target, and what should I trade, in which account, with what tax effect?
3. **Drawdown:** how much can I safely spend each year, for how long, and how likely am I to run out?

**A portfolio is defined by its shares.** Prices change; shares don't. You enter the shares you own, and the app looks up prices and derives the value of each account.

Risk Parity Compass answers these in a static, local-only browser app. It is grounded in Risk Parity Radio (RPR): robust portfolios that can be drawn down in perpetuity, judged by safe withdrawal rate (SWR) and perpetual withdrawal rate (PWR).

> The product was formerly called *Shannon's Demon*. That name now describes only the rebalancing effect (harvesting volatility from a diversified, low-correlation mix); the product, repo, site and storage keys are all **Risk Parity Compass** / `risk-parity-compass` / `rpcompass_*`.

## Who it is for

In order:

1. **The owner and friends,** who track and rebalance their own portfolios with it.
2. **The Risk Parity Radio community,** once it is announced there.

They are US-based, self-directed investors, often near or in retirement and not always technical. They are comfortable reading a table of numbers, and want the arithmetic and the assumptions, not advice.

## Outcomes

| ID | Outcome | How we know |
|---|---------|-------------|
| O1 | A retiree sees SWR, PWR, success probability, max drawdown and a percentile fan chart from their own inputs | Retirement tab E2E asserts numeric values |
| O2 | Withdrawals are modelled monthly with inflation, historically and by seeded Monte Carlo | Numeric-oracle unit tests |
| O3 | RMDs and withdrawal sequencing are calculated, per account | Oracle tests + RMD table version in UI |
| O4 | An RPR portfolio loads in one click and compares against the user's own (up to 3) | Portfolios E2E |
| O5 | No personal data leaves the browser; no backend, no accounts | Architecture rule; the browser makes no third-party requests |
| O6 | Accessible to an older, non-technical user | axe zero violations; Lighthouse a11y ≥ 0.95 |
| O7 | Every headline number is pinned by an independently computed test | Review rule R1 in `REVIEW.md` |
| O8 | I enter shares and cash; the app gives me current values without typed balances | E2E: values derived from shares and prices match hand-worked figures |
| O9 | I can see how far I am from target and what to trade, at a glance | Friends can say what they would trade without explanation |
| O10 | Someone from the Risk Parity Radio community can complete the flow without help | A newcomer finishes unaided |
| O11 | I can see which taxable lots could be sold for a loss or a gain this year, and the estimated federal tax effect | Oracle tests, including wash sales across accounts |

## Non-goals

- Brokerage integration or trade execution.
- Tax-return preparation or personalised tax/financial advice.
- Guaranteed return forecasts — every output is a planning estimate.
- Server-side accounts, cloud sync, or telemetry containing personal data.

## Constraints

- React 18 + Vite SPA on GitHub Pages; inline styles only; no new runtime dependencies without justification.
- Finance logic is pure (`src/utils/`), tested with numeric oracles at realistic scale.
- Prices are a bundled snapshot (`public/prices/`, refreshed server-side from Yahoo by `scripts/update-prices.mjs`); the browser fetches only same-origin files. Other static datasets (RMD table, 1928–2025 returns) are bundled with their sources recorded.
- One issue per branch and PR, < 400 changed lines; **agents never merge**.
- `DESIGN.md` tokens are normative for all UI.

## Lessons that shape how we work

M1–M3 shipped with ten Critical arithmetic defects behind green CI (labels asserted, mocks lacking timestamps, vacuous `0 ≥ 0` comparisons). See `docs/superpowers/reviews/2026-10-26-code-review-m1-m3.md`. That is why the numeric-oracle rule and `REVIEW.md` exist.

## Provenance

The product's plan came from the Superpowers brainstorming → spec → plan workflow, recorded under `docs/superpowers/`: the two specs below and one plan per milestone (M1, M2, M3, M3.5, M4, M5, M7, plus the migration and phase-3 plans). Those files are the authoritative history; the product docs here are the working summary distilled from them. From 2026-12-25, each larger change has its own intent, spec and plan in `docs/changes/`.

| Date | Source | What it set |
|------|--------|-------------|
| 2025-11-21 | Initial commits | Streamlit app "Shannon's Demon": inverse-volatility weights, tax-location, rebalancing trades |
| 2026-08-15 | `docs/superpowers/specs/…react-migration-design.md` | Rewrite as React + Vite SPA on GitHub Pages |
| 2026-10-25 | `docs/superpowers/specs/…retirement-production-roadmap-design.md` | Pivot to retirement drawdown, grounded in Risk Parity Radio; milestones M1–M6; renamed to Risk Parity Compass |
| 2026-10-25 → 26 | `docs/superpowers/plans/` (one per milestone M1–M5, M7) | Task-level plans that were executed to build the product |
| 2026-10-26 | `…code-review-m1-m3.md`, expert-lens review | M3.5 correctness work, numeric-oracle rule, then M7 remediation |
| 2026-12-25 | `docs/superpowers/specs/2026-12-25-ai-native-sdlc-design.md` | Vision, PRD, roadmap and per-change folders; milestones M8–M12 |

## Where the detail lives

- [`prd.md`](prd.md): what the product must do.
- [`roadmap.md`](roadmap.md): what comes next, and why in that order.
- [`spec.md`](spec.md): architecture and calculation contracts.
- `docs/changes/`: intent, spec and plan for each larger change.
- `REVIEW.md`: how to review a change here.
- `DESIGN.md`: the design system.
- `docs/superpowers/`: specs, plans, reviews and research from before 2026-12-25.
