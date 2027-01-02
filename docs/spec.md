# Spec — Risk Parity Compass

How the product is built and the calculation rules it must obey.

**Vision:** [`vision.md`](vision.md) · **Requirements:** [`prd.md`](prd.md) · **Roadmap:** [`roadmap.md`](roadmap.md) · **Review rules:** `REVIEW.md` · **Design:** `DESIGN.md`

## 1. System

Static React 18 + Vite SPA on GitHub Pages. All state in `localStorage`. No backend. The browser fetches only same-origin static files: the price snapshot in `public/prices/` (written server-side by `scripts/update-prices.mjs`), the IRS RMD table and the 1928–2025 long-run returns are bundled static JSON.

```
src/
  App.jsx                 shared state, effects, layout; inline styles
  tabs/                   Holdings, Analysis, Trades, Retirement tab bodies (props from App)
  PortfoliosTab.jsx       Portfolios tab (self-contained data flow)
  LearnTab.jsx            learning journey
  tokens.js               colour tokens mirroring DESIGN.md
  utils/finance.js        vol, ERC weights, trades, tax location, quote + monthly fetch, correlation
  utils/withdrawal.js     drawdown, SWR/PWR, Monte Carlo, RMD, guardrails, sequencing
  utils/portfolioPath.js  weight-normalised backtest series
  utils/portfolios.js     RPR templates, macro classes, diversification score, comparison helpers
  utils/longRun.js        1928-2025 proxy map, proxy portfolio path, rolling metrics on it
  utils/long-run-returns.json  annual returns (Damodaran; CPI via FRED), sources recorded in the file
  utils/history.js        value on the dates the app was used: build, add, split a change, check saved data
  utils/lots.js           purchase lots: check, compare with shares held, gain or loss of a sale, read pasted rows
  utils/harvest.js        lots at a loss, wash-sale check, tax a loss could save, check saved tax rates
  utils/same-index.json   funds that track the same index or metal price, with sources
  utils/rmd-tables.json   versioned IRS Uniform Lifetime Table
  components/             charts (FanChart, DrawdownBacktestChart, TargetChart, ValueHistory, Confetti), AccountChange, PurchaseLots, TaxableGains, LossCandidates, WashReasons, ErrorBoundary, Tooltip, RiskContribution, CorrelationMatrix, PerformanceChart, PlanTools
  mocks/handlers.js       MSW handlers for the price snapshot files
  utils/priceSnapshot.js  loads public/prices/<TICKER>.json; builds snapshots from Yahoo charts
scripts/update-prices.mjs  server-side snapshot refresh (npm run prices:update)
tests/e2e/                Playwright with route-intercepted snapshot mocks (tests/e2e/helpers/mockPrices.js)
```

Persistence keys: `rpcompass_state`, `rpcompass_scenarios`, `rpcompass_pricecache` (schemaVersion 2), and `rpcompass_history`, the portfolio's value on the dates the app was used, kept apart so that damage to one cannot affect the other. Saved data is checked before the first render, by the same rules as an imported plan: a damaged part is repaired or replaced by its default, the app says so, and the original text is kept under `rpcompass_damaged`. Purchase lots (`lots`, `sellFirst`, `lotsToCheck`) and federal tax rates (`taxRates`, where `null` is a rate not set) are part of the saved plan and never of a scenario. The chosen target (`target`: weights as fractions by ticker or `CASH`, where `null` is not filled in, and their source, template, date, look-back period and whether I have been asked about them) is part of the saved plan, exported files and each scenario. A plan without it is an older one. One whose weights or source can't be read is left out and named as "target weights", and never blocks an import or drops a scenario. Legacy `shannonsdemon_*` keys and plan files with `app: "shannonsdemon"` are read for migration only. Plan files export `app: "risk-parity-compass"`, and carry the saved values of the history. An imported history never replaces the browser's unless the user chooses it, and an unreadable one never blocks the import.

## 2. Requirements

Moved to [`prd.md`](prd.md). Section numbers here are kept because other files cite them.

## 3. Calculation contracts (normative)

1. **Drawdown recursion:** `B(i+1) = max(0, B(i) − spend(i)) × p(i+1)/p(i)`. Withdrawals reduce the compounding base.
2. **Units:** simulations run in dollars from the user's portfolio value; never normalise to 1 while subtracting dollars.
3. **Rates are annual.** Any function taking a rate takes `periodsPerYear` and divides before applying; band decisions evaluate on year boundaries.
4. **`successRate`** is the share of start dates where the user's actual spending survives — never derived from the SWR itself.
5. **Short history:** compute over the available window and report `effectiveYears`; never return zeros. SWR/PWR/success are withheld (with the reason) when fewer than `MIN_WINDOWS` distinct windows exist, and the window count is always shown.
6. **`vpw` requires `age`**; fail at the call site, not deep in a simulation.
7. **Portfolio path:** `Σ w × p(t)/p(0)`, weight-normalised, never `Σ w × p(t)`.
8. **Monte Carlo is deterministic** under a seed. No `Math.random` in finance code.
9. **Template allocations sum to 1** (±1e-6) or validation throws; they are never adjusted to fit. Each has a `source` (URL or named author) and `lastReviewed`; only allocations the source publishes may be labelled as that source's.
10. **Diversification warnings:** average pairwise correlation > 0.6, fewer than 4 macro classes, or any pair > 0.9.
11. **Comparison sign convention:** difference = template − current (positive = template has more).
12. **Account balance:** `Σ shares × price + cash` when the account holds any shares or cash; otherwise the typed balance. Held tickers with no price count as 0 and are always listed beside the total.
13. **Change in value between two saved dates:** from prices = `Σ earlier shares × (later price − earlier price)`; from holdings = the rest of the change. Over a longer period, each part is the sum of its steps.
14. **Gain on a sale from lots:** `Σ shares sold × price − lot cost × (shares sold ÷ lot shares)`, taking lots oldest first or highest cost per share first. Long-term from the day after the purchase's anniversary; for a purchase on the last day of a month, from the first of the next month. No figure when lots are missing or exceed the shares held; when they cover only some, the figure is for those and the rest are counted beside it.
15. **Loss at risk from a wash sale:** shares sold at a loss, first bought first, are matched one for one with replacement shares, earliest first; the matched part of a lot has the same part of its loss. Replacements are taxable lots bought in the 30 days up to the sale, less any shares sold, and every suggested purchase in any account, taken as made on the day of the sale. Within a day, IRA purchases come first. What is left of the lot being sold is not a replacement for it. A fund on the same-index list (`same-index.json`) counts too, converted by value; with no price, it covers the whole loss. Matched with an IRA purchase, the loss is gone; with a taxable one, postponed.
16. **Tax saved by a loss:** the loss not at risk × the long-term rate, or the smaller of that loss and $3,000 ($1,500 if married filing separately) × the income rate. These are alternatives, never added.
17. **Target weights:** the user's own, as fractions to four decimal places, that total exactly 1. A run never changes them. With none filled in, equal-risk weights are worked out on each run.

## 4. Testing requirements

- **Numeric oracle for every financial output**: expected value computed independently (hand or closed form) at realistic scale (six-figure portfolio, four-figure monthly spend, 30-year horizon).
- Metric-changing pull requests also update the in-app disclaimers.
- UI tests assert values (`/^\d+(\.\d+)?%$/`, no `NaN`), never labels alone; an error path must never satisfy an assertion.
- The price snapshot is mocked everywhere (MSW for unit, route interception for E2E) with monthly dates so history aligns; `real-prices.spec.js` is the one unmocked check and is required post-deploy.
- Gates before merge: `npm test`, `npm run lint` (0 errors), `npm run format`, `npm run docs:check`, `npm run build`, `npm run test:e2e`, Lighthouse CI (perf ≥ 0.85, a11y ≥ 0.95, best-practices ≥ 0.9, SEO ≥ 0.9).
- All Node subprocesses: `env -u NODE_OPTIONS <cmd>`.

## 5. Qualities

Moved to [`prd.md`](prd.md#qualities-every-change-must-keep).

## 6. Known gaps

See `Known Limitations.md` and the open GitHub issues.

## 7. Definition of done

A change is done when its accepted spec is met, every gate in §4 is green, no Critical review finding is open, and the docs match the behaviour.
