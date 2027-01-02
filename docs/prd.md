# Product requirements: Risk Parity Compass

What the product must do. Each requirement serves an outcome (O1–O11) in [`vision.md`](vision.md). Order and priority are in [`roadmap.md`](roadmap.md), calculation contracts in [`spec.md`](spec.md), and progress in GitHub.

A change that builds, adds or alters a requirement gets a folder in `docs/changes/`, and updates this file when it ships.

## The main job

1. I enter the shares and cash I own in each account.
2. The app looks up prices and derives what each account is worth.
3. I see how far I am from my target.
4. I see what to trade, in which account.
5. I see what the portfolio can support in retirement.

A balance is typed only for an account with no shares or cash entered.

## Built

| ID | Requirement | Outcome | Delivered in |
|---|---|---|---|
| FR-1 | Targets are the weights I load or type in. They stay the same until I change them; with none filled in, equal-risk-contribution weights are worked out on each run. Tax-location waterfall, drift-threshold trades | O4, O9 | MVP, [#147](https://github.com/paruff/risk-parity-compass/issues/147) |
| FR-1a | Weights must total 100%, and every fund needs one. Until then the app says what is missing and suggests no trades. It never adjusts weights to fit | O7, O9 | [#147](https://github.com/paruff/risk-parity-compass/issues/147) |
| FR-1b | "Suggest equal-risk weights" fills in weights beside mine. They are used only once I accept them, and my cash target stays | O9 | [#147](https://github.com/paruff/risk-parity-compass/issues/147) |
| FR-1c | Cash can have a target | O4, O9 | [#147](https://github.com/paruff/risk-parity-compass/issues/147) |
| FR-2 | Retirement inputs → SWR, PWR, success probability, max drawdown, effective horizon | O1 | [M1](https://github.com/paruff/risk-parity-compass/milestone/1) |
| FR-3 | Monthly drawdown with inflation and cash buffer; rolling historical backtest | O2 | [M1](https://github.com/paruff/risk-parity-compass/milestone/1), [M2](https://github.com/paruff/risk-parity-compass/milestone/2) |
| FR-4 | Seeded Monte Carlo with withdrawals, percentile fan chart | O1, O2 | [M1](https://github.com/paruff/risk-parity-compass/milestone/1) |
| FR-5 | RMD table (73/75 eligibility), withdrawal sequencing taxable → traditional → Roth | O3 | [M2](https://github.com/paruff/risk-parity-compass/milestone/2) |
| FR-6 | Guardrails `rpr-80`, `guyton-klinger`, `vpw`; Social Security/pension netting; bridge years. Only `rpr-80` can be selected; the other two wait for FR-28 and [#81](https://github.com/paruff/risk-parity-compass/issues/81) | O1 | [M3](https://github.com/paruff/risk-parity-compass/milestone/3) |
| FR-7 | Static vs guardrail outcome comparison on the Retirement tab | O1 | [M3](https://github.com/paruff/risk-parity-compass/milestone/3) |
| FR-8 | Correctness remediation of M1–M3 (compounding, units, honest success rate, guardrail periods) | O7 | [M3.5](https://github.com/paruff/risk-parity-compass/milestone/4) |
| FR-9 | Template library; loading a template sets my target to its weights, with Undo; compare up to 3 templates with the user's portfolio; diversification score | O4 | [M4](https://github.com/paruff/risk-parity-compass/milestone/5), [#147](https://github.com/paruff/risk-parity-compass/issues/147) |
| FR-10 | Versioned storage v2, export/import, backup reminder | O5 | [M5](https://github.com/paruff/risk-parity-compass/milestone/6) |
| FR-11 | Data resilience: stale-price cache, manual override, overlap reporting | O10 | [M5](https://github.com/paruff/risk-parity-compass/milestone/6) |
| FR-12 | Accessibility: font scale, high contrast, print CSS, PDF via `window.print()` | O6 | [M5](https://github.com/paruff/risk-parity-compass/milestone/6) |
| FR-13 | Learning journey: competency rubric, short spaced modules | O10 | [M6](https://github.com/paruff/risk-parity-compass/milestone/7) |
| FR-14 | Historical metrics withheld with a reason when history is too short; window count always shown | O7 | [M7](https://github.com/paruff/risk-parity-compass/milestone/8) |
| FR-15 | Rolling metrics and Monte Carlo on 1928–2025 proxy history (block bootstrap by calendar year) when every holding has a proxy, labelled as such | O2 | [M7](https://github.com/paruff/risk-parity-compass/milestone/8) |
| FR-16 | Bracket-filling draw order with optional Roth conversion, federal-only heuristic | O3 | [M7](https://github.com/paruff/risk-parity-compass/milestone/8) |
| FR-17 | GOVZ, AVUV, KBWP supported; cash entered per account, part of the account's value, and shown after trades | O8 | [#65](https://github.com/paruff/risk-parity-compass/issues/65) |
| FR-18 | Share entries validated: position value and weight shown; warning, with Undo, when an edit or paste moves an account's value by >20%; warning when a position is >10 points off target | O8 | [#64](https://github.com/paruff/risk-parity-compass/issues/64), [#69](https://github.com/paruff/risk-parity-compass/issues/69) |
| FR-19 | An account with shares or cash is worth shares × price + cash; targets, trades and retirement all use that value | O8 | [#69](https://github.com/paruff/risk-parity-compass/issues/69) |
| FR-19a | An account with no shares and no cash uses its typed balance, labelled as typed | O8 | [#69](https://github.com/paruff/risk-parity-compass/issues/69) |
| FR-19b | Every ticker held is priced, not only those in the ticker list; one without a price counts as $0 and says so, or uses a price typed by hand until the app has its own | O7, O8 | [#69](https://github.com/paruff/risk-parity-compass/issues/69) |
| FR-19c | A typed balance that may be a leftover example is named once, with "Keep" and "Set to $0"; it counts until answered | O8 | [#120](https://github.com/paruff/risk-parity-compass/issues/120) |
| FR-20 | Current values show on load and as shares are typed, without Run Analysis, with the oldest date the prices were collected; anything left out of the total is named | O8 | [M8](https://github.com/paruff/risk-parity-compass/milestone/9) |
| FR-21 | One chart shows every holding's current weight against its target on a shared scale, with the gap beside it, furthest from target first | O9 | [#71](https://github.com/paruff/risk-parity-compass/issues/71) |
| FR-21a | The chart accounts for the whole total: cash, holdings outside the ticker list, and typed or example balances each have a row | O7, O9 | [#71](https://github.com/paruff/risk-parity-compass/issues/71) |
| FR-21b | Everything the chart shows is also text, for screen readers and without relying on colour | O6, O9 | [#71](https://github.com/paruff/risk-parity-compass/issues/71) |
| FR-22 | Each account shows the shares, value and share of the account for everything in it, including cash, before and after the suggested trades | O9 | [#72](https://github.com/paruff/risk-parity-compass/issues/72) |
| FR-22a | Before and after come from the same analysis, and an account is worth the same in both | O7, O9 | [#72](https://github.com/paruff/risk-parity-compass/issues/72) |
| FR-22b | An account with only a typed or example balance shows that balance before and the funds bought after, and says what this assumes | O7, O9 | [#72](https://github.com/paruff/risk-parity-compass/issues/72) |
| FR-23 | The portfolio's total is saved as I use the app, at most once per day prices were collected, and shown over time as a chart and a table | O9 | [#73](https://github.com/paruff/risk-parity-compass/issues/73) |
| FR-23a | Each change is split into what came from prices and what came from changes to my holdings | O7, O9 | [#73](https://github.com/paruff/risk-parity-compass/issues/73) |
| FR-23b | Example balances, incomplete totals and scenarios are never saved as history | O7, O9 | [#73](https://github.com/paruff/risk-parity-compass/issues/73) |
| FR-23c | The history stays in the browser and in plan files I export; I can delete one value or all of them | O5 | [#73](https://github.com/paruff/risk-parity-compass/issues/73) |
| FR-24 | I can record the date, shares and cost of each purchase in my taxable account, one at a time or by pasting many | O11 | [#74](https://github.com/paruff/risk-parity-compass/issues/74) |
| FR-24a | Each suggested taxable sale shows its estimated long-term and short-term gain or loss, for the oldest or the highest-cost shares | O7, O11 | [#74](https://github.com/paruff/risk-parity-compass/issues/74) |
| FR-24b | A gain is never guessed: shares with no recorded cost, and lots that don't match my shares, are named | O7, O11 | [#74](https://github.com/paruff/risk-parity-compass/issues/74) |
| FR-24c | Lots stay in the browser and in plan files I export | O5 | [#74](https://github.com/paruff/risk-parity-compass/issues/74) |
| FR-25 | Every taxable lot at a loss is listed, largest loss first, with a total | O11 | [#75](https://github.com/paruff/risk-parity-compass/issues/75) |
| FR-25a | A loss that a purchase in any account could disallow is marked, with how much is at risk and whether it would be postponed or gone | O7, O11 | [#75](https://github.com/paruff/risk-parity-compass/issues/75) |
| FR-25b | The app never says a loss is safe: it names what it can't check | O7, O11 | [#75](https://github.com/paruff/risk-parity-compass/issues/75) |
| FR-25c | With my two federal rates, each loss shows the tax it could save against long-term gains and against income | O7, O11 | [#75](https://github.com/paruff/risk-parity-compass/issues/75) |

## Planned

| ID | Requirement | Outcome | Milestone | Issue |
|---|---|---|---|---|
| FR-26 | Room for gains in the 0% long-term capital-gains bracket | O11 | [M10](https://github.com/paruff/risk-parity-compass/milestone/11) | [#76](https://github.com/paruff/risk-parity-compass/issues/76) |
| FR-27 | A second price source when the first fails | O10 | [M11](https://github.com/paruff/risk-parity-compass/milestone/12) | [#77](https://github.com/paruff/risk-parity-compass/issues/77) |
| FR-28 | Guyton-Klinger and VPW selectable | O1 | [M12](https://github.com/paruff/risk-parity-compass/milestone/13) | [#82](https://github.com/paruff/risk-parity-compass/issues/82) |
| FR-29 | Lowest spend reached is shown for each spending rule | O1 | [M12](https://github.com/paruff/risk-parity-compass/milestone/13) | [#83](https://github.com/paruff/risk-parity-compass/issues/83) |

## Qualities every change must keep

- **Privacy:** no personal data leaves the browser; no telemetry.
- **Accessibility:** zero axe violations on every tab; 44px touch targets; visible focus; muted text ≥ 7:1.
- **Dependencies:** no new runtime dependency without justification in the commit.
- **Design:** `DESIGN.md` tokens are normative; no raw colour, radius or shadow outside it.
- **Disclaimer:** every retirement metric carries "Planning estimates only — not financial, tax, or legal advice…".
