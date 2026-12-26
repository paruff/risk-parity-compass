# Plan: see at a glance how far I am from target

**Status:** Accepted
**Spec:** [spec.md](spec.md)

One branch, `feat/71-target-chart`, and one pull request that delivers the whole issue.

"Case" means a row in the spec's test values. Every test is written first and seen failing.

## Files that change

| File | Change |
|---|---|
| `src/utils/finance.js` | Add `targetRows` and `chartTop` |
| `src/utils/__tests__/targetChart.test.js` | New: unit tests for both |
| `src/components/TargetChart.jsx` | New: the chart, its legend and its note |
| `src/components/WeightBar.jsx` | Removed: replaced by the chart |
| `src/tabs/AnalysisTab.jsx` | Use the chart in the same card |
| `src/App.jsx` | Pass the typed or example balances in use |
| `tests/e2e/target-chart.spec.js` | New: end-to-end tests |
| `tests/e2e/targets-unlisted.spec.js` | The "have a bar" test reads the new rows |
| `DESIGN.md`, `docs/prd.md`, `README.md` | The chart's colours; FR-21 to Built, with FR-21a and FR-21b; one sentence on the chart |

Functions, both pure:

- `targetRows(entries, total, threshold)`. Each entry is `{ name, value, target }`, in the order of the table. A `value` of `null` means no price, and a `target` of `null` means no target. Returns the entries in the order the spec sets, each with `weight`, `gap` and `past`. `gap` is `null` where there is no price or no target.
- `chartTop(rows)` returns the top of the scale, from 0.1 to 1.

## Order of work

### 1. Calculations

- [ ] Write `targetChart.test.js`:

  | Test | Expected |
  |---|---|
  | Case 1 | TLT, SPY, VNQ, CASH; weights 21.348%, 67.416%, 10.112%, 1.124%; gaps −28.652, +17.416, +10.112, +1.124; `past` on the first three |
  | Case 2 | 0.7 |
  | Case 4 | Typed balances last with no gap, though its 57.416% is the largest weight; weights add up to 1; top 0.6 |
  | Case 5 | Both gaps −50; top 1 |
  | Case 6, with TLT listed first | TLT, then SPY: equal gaps keep the list's order; neither is `past` |
  | Case 7 | Both `past` |
  | A gap equal to the trigger: $55,000 and $45,000 | Neither `past`, as in the table |
  | Case 8 | Gaps 0; top 0.5 |
  | Case 9 | XYZ after CASH, with no weight and no gap |
  | A total of $0 | Weights 0, no `NaN` |

- [ ] Add both functions. Weights such as 54% and 46% leave gaps that differ in the last binary digit, so gaps are compared, and the scale is rounded up, after rounding to nine decimal places.

### 2. The chart

- [ ] Write `target-chart.spec.js`:

  | Test | Expected |
  |---|---|
  | Case 1 | Four rows in order, with the spec's text; ⚠ on three; "0%" and "70%" at the ends |
  | Case 3 | Each bar's measured width, and each line's position, within 0.5% of the chart's width |
  | Case 4 | Typed balances last, "57.4%", "No target" and the note |
  | Case 5, a new visitor | "Example balances", 100.0%, and the note about examples |
  | Case 9 | "No price", no bar, after CASH |
  | Trade trigger set to 12% | The legend says 12.0%; VNQ loses its ⚠ |
  | A screen reader's view of case 1 | A list of four items, "past your trade trigger" in words, and no bars |
  | 360px wide, then 390px at 130% text size | The card does not scroll sideways, and no text overlaps |
  | Accessibility check | No violations |

- [ ] `App.jsx`: add up the accounts whose value is typed or an example, and pass the amount and which it is. The two never mix, because examples count only while all three are unchanged.
- [ ] `TargetChart.jsx`: a list, one item per row, with the text above its bar. Bars and lines are plain elements sized in percent, as today, and are hidden from screen readers. The ⚠ carries the words "past your trade trigger".
- [ ] Colours: `positive`, `negative`, and `onSurfaceMuted` for typed balances. The target line is `onSurfaceStrong` with a thin `surface` edge on each side, so it stands out on both bar colours.
- [ ] `AnalysisTab.jsx`: build the entries once, and use them for the chart and the table. The table's figures and order don't change. Remove `WeightBar.jsx`.
- [ ] Update "have a bar" in `targets-unlisted.spec.js` to read the new rows. It still checks that VNQ and cash are included.

### 3. Documents

- [ ] `DESIGN.md`: the chart's colours and line, under "Charts". `docs/prd.md` and README as listed above.
- [ ] Commit: `feat: chart current weights against target`

## Risks

- **A chart that disagrees with the table.** Both use the same entries, and a test compares every gap in case 1 with the table's "Off Target".
- **A bar that is wrong while its text is right.** Text tests can't see that, so the case 3 test measures the bars on the page. To prove it, briefly bring back a scale per row and see it fail.
- **The target line lost on a bar.** Checked by calculating the contrast, and by looking at screenshots.
- **Long names on a phone.** "Example balances" is much longer than a ticker, so the 360px test includes that row.

## Proof

- Every test above, seen failing first, and all gates in `AGENTS.md`.
- Screenshots of cases 1 and 4 on desktop and phone, using the made-up figures above.
