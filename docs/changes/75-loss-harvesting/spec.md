# Spec: see which losses I could use, and what would spoil them

**Status:** Accepted
**Intent:** [intent.md](intent.md)

## Requirements

| ID | Requirement | Outcome |
|---|---|---|
| FR-25 | Every taxable lot at a loss is listed, largest loss first, with a total | O11 |
| FR-25a | A loss that a purchase in any account could disallow is marked, with how much is at risk and whether it would be postponed or gone | O7, O11 |
| FR-25b | The app never says a loss is safe: it names what it can't check | O7, O11 |
| FR-25c | With my two federal rates, each loss shows the tax it could save against long-term gains and against income | O7, O11 |

## Design

### The new card

"Losses you could use" is on the Trades tab, below "Gains and losses in your taxable account" and above "Each account, before and after". It appears after an analysis when I have recorded lots, even if no trades are needed.

One row for each lot at a loss, largest first, then a total. For the intent's example:

| Lot | Loss | At risk | Saves against long-term gains | Saves against income |
|---|---|---|---|---|
| SPY, 60 shares. Bought Aug 10, 2026, short-term | −$1,200 | −$400 | $120 | $176 |
| Total, if you sell all of these | −$1,200 | −$400 | $120 | $176 |

"At risk" is the part a wash sale could disallow. The savings leave it out.

Each row assumes I sell only that lot. The total assumes I sell all of them today, so its amount at risk can be smaller than the rows added up (test case 4). Both assume I make the suggested purchases.

Under a lot with a loss at risk, the reason is given:

| Purchase | Text |
|---|---|
| Suggested, in an IRA | "The app suggests buying 20 SPY in your Roth IRA. The loss on 20 shares would be gone for good, unless you wait until Jan 27, 2027 to buy." |
| Suggested, in the taxable account | "… The loss on 20 shares would be postponed, unless you wait until Jan 27, 2027 to buy." |
| Another lot, bought in the last 30 days | "You bought 10 SPY on Dec 10, 2026. The loss on 10 shares would be postponed, unless you sell those too or wait until Jan 10, 2027 to sell." |
| A nearly identical fund | "The app suggests buying 10 VOO in your Traditional IRA / 401k. SPY and VOO both follow the S&P 500 index, so it may count as the same fund. If it does, the loss …" |

When nothing is at risk, the column shows "None found", never "None" or "Safe".

If no lot is at a loss: "None of your lots is at a loss at the prices in this analysis."

Some funds can't be listed, and are named with the reason:

| Situation | Text |
|---|---|
| Lots have more shares than I hold | "SPY: your lots have 20 more shares than you hold. Update them on the Current Holdings tab." |
| No price in the analysis | "ABC: no price in this analysis." |
| An import's question about lots is unanswered | The card says only "Choose whether to keep your lots, on the Current Holdings tab." |

If lots cover only some of my shares, the lots at a loss are still listed, with "40 of your SPY shares have no recorded date, so this app can't tell whether you bought them in the last 30 days."

### What to check yourself

A short list, always shown in the card:

> **This app can't see everything.** In the 30 days before and after the sale, also check:
>
> - purchases you already made in an IRA or 401(k)
> - reinvested dividends, in any account
> - your spouse's accounts, and any account not entered here
> - funds that are nearly identical but not on this app's list

Below it:

- "Estimates of federal tax only, using the prices in this analysis and assuming you sell today."
- "Losses offset gains first, then up to $3,000 of other income a year. The rest carries over to later years."
- "Some of these shares may be part of a sale suggested above."

### My tax rates

Three choices at the top of the card, all optional and remembered:

- **Federal rate on income:** Not set, 0%, 10%, 12%, 22%, 24%, 32%, 35% or 37%
- **Federal rate on long-term gains:** Not set, 0%, 15% or 20%
- **Married, filing separately:** a checkbox, which lowers the $3,000 limit to $1,500 everywhere it appears

A savings column appears only when its rate is set. Until then a line says "Choose your rates to see the tax a loss could save."

### Sales the app already suggests

In "Gains and losses in your taxable account", the note "This app does not check that yet" is replaced. A sale with a loss gets the same check and reasons, under its row. If nothing is found, the note says "No purchase that this app knows about would spoil these losses. It can't see everything: check the list below."

Its figures don't change, and "Sell first" still decides which shares are sold.

### How the wash-sale check works

**Purchases that count**, for a sale today:

- other taxable lots bought from 30 days ago up to today
- every suggested purchase, in any account, taken as made today

Each counts for the same fund and for funds on the same-index list. Only shares I would still hold count, so a lot that is itself sold is not a replacement. What is left of the lot being sold doesn't count either ([Revenue Ruling 56-602](https://www.taxnotes.com/research/federal/irs-guidance/revenue-rulings/rev.-rul.-56-602/d1kt)).

**Matching:**

1. Take the shares sold at a loss, those bought first going first. Shares sold at a gain are left out.
2. Match them share for share with the purchases, earliest first. The order within today is unknown, so IRA purchases come first: that is the worse case.
3. Each purchased share is used once. The matched part of a lot has the same part of its loss.
4. Matched with an IRA purchase, the loss is **gone**. Matched with a taxable one, it is **postponed**.

This is the order in [26 CFR 1.1091-1](https://www.law.cornell.edu/cfr/text/26/1.1091-1).

A nearly identical fund has a different share price, so its purchase is converted: its value today ÷ the price of the fund sold. If it has no price, all of the loss is at risk.

**Same-index list:**

| Funds | What they follow |
|---|---|
| SPY, VOO, IVV | S&P 500 |
| AGG, SCHZ | Bloomberg US Aggregate Bond |
| VGIT, SCHR | Bloomberg US Treasury 3–10 Year |
| GLD, IAU, GLDM | Price of gold |
| SLV, SIVR | Price of silver |

It covers only funds the app has prices for. Each row will be checked against the fund companies' own pages when it is built, and stored with its source and the date checked.

### How the tax saved is worked out

With *counts* = the loss − the part at risk:

- **Against long-term gains:** counts × the long-term rate.
- **Against income:** the smaller of counts and $3,000 (or $1,500) × the income rate. If counts is larger, the total row adds how much is left over: "$6,400 more would carry over".

These are two alternatives, not added together. A loss used against short-term gains saves the income rate too, without the limit; a line under the table says so.

### Saved data

One new field in the saved plan:

```js
taxRates: { income: 0.22, longTerm: 0.15, separately: false }, // null for a rate that isn't set
```

- A plan without it opens as before. A rate that isn't one of the choices becomes "Not set", and the rest of the plan is kept.
- Importing a file replaces my rates only if it has some. Scenarios don't contain them.
- The line beside the export button becomes "Includes your value history, purchase lots and tax rates."

### Accessibility

- Every choice has a label. The reasons are text in the lot's row, not only a colour or an icon.
- At 360px wide, or 390px with the largest text, the table uses the stacked layout of the gains card, and no amount is split.

### Code

- `src/utils/harvest.js`, new and pure: the lots at a loss, the wash-sale check, and the tax saved. The caller passes today's date.
- `src/utils/same-index.json`, new: the list, with sources.
- `src/utils/storage.js`: the new field.
- `src/components/LossCandidates.jsx` and `src/components/WashReasons.jsx`, new. `src/components/TaxableGains.jsx`, `src/tabs/TradesTab.jsx`, `src/App.jsx` and `src/components/PlanTools.jsx`: showing and saving.
- `docs/spec.md`: a contract for the check. `docs/prd.md`, `README.md` and `Known Limitations.md`: updated.

It will be split over several pull requests, set out in the plan.

## Test values

Worked by hand, for Dec 27, 2026. SPY is $620, VOO is $570 and TLT is $93. Rates are 22% and 15%. **SPY lots:** 40 bought Mar 15, 2019 for $11,200; 60 bought Aug 10, 2026 for $38,400.

| # | Case | Loss | At risk | Against gains | Against income |
|---|---|---|---|---|---|
| 1 | No purchases | **$1,200** | none | **$180** | **$264** |
| 2 | Buy 20 SPY in the Roth IRA | **$1,200** | **$400** gone | **$120** | **$176** |
| 3 | Case 1, plus a lot of 10 SPY bought Dec 10, 2026 for $6,300: August lot alone | **$1,200** | **$200** postponed | **$150** | **$220** |
| | December lot alone | **$100** | none | **$15** | **$22** |
| | Total | **$1,300** | none | **$195** | **$286** |
| 4 | Case 3, and buy 20 SPY in the Roth IRA: August lot alone | **$1,200** | **$200** postponed, **$400** gone | **$90** | **$132** |
| | December lot alone | **$100** | **$100** gone | **$0** | **$0** |
| | Total | **$1,300** | **$400** gone | **$135** | **$198** |
| 5 | Case 1, and buy 10 VOO in the Traditional IRA | **$1,200** | **$183.87** gone, "may count" | **$152.42** | **$223.55** |
| 6 | 200 TLT bought Jun 15, 2021 for $28,000 | **$9,400** | none | **$1,410** | **$660**, and $6,400 carries over |
| 7 | Case 6, married filing separately | **$9,400** | none | **$1,410** | **$330**, and $7,900 carries over |
| 8 | Cases 1 and 6 together: total | **$10,600** | none | **$1,590** | **$660**, and $7,600 carries over |

Case 2: 20 of 60 shares × $1,200 = $400 at risk; $800 × 15% = $120; $800 × 22% = $176.
Case 4, total: only the 20 in the Roth IRA are replacements, and they match the August shares first.
Case 5: $5,700 ÷ $620 = 9.1935 shares × $20 = $183.87.

Suggested sales, buying 20 SPY in the Roth IRA:

| # | Case | Loss | At risk |
|---|---|---|---|
| 9 | Sell 50 SPY, oldest first | **$200** on 10 August shares, beside a $13,600 gain | **$200** gone |
| 10 | Sell 50 SPY, highest cost first | **$1,000** | **$400** gone |
| 11 | No Roth purchase; one lot of 60 bought Dec 10, 2026 for $38,400; sell 50 | **$1,000** | none: the 10 left are from the same lot |

| Date | Result, for a sale on Dec 27, 2026 |
|---|---|
| Bought Nov 27, 2026 | Counts: 30 days before |
| Bought Nov 26, 2026 | Doesn't count |
| First day to buy again | Jan 27, 2027 |
| First day to sell, after a purchase on Dec 10, 2026 | Jan 10, 2027 |

Property tests, on random lots and purchases: the part at risk is never more than the loss; gone plus postponed is the part at risk; adding a purchase never lowers it; and shares matched never exceed shares bought.

End-to-end tests cover: cases 1, 2, 4, 5, 6 and 7 on screen; no trades needed; no lots; no losses; too many lots; an unanswered import question; the check on suggested sales; rates kept after a reload and in a plan file; a plan from before this change; an accessibility check; and both phone sizes.

## Concerns

- **A missed wash sale is the worst mistake here,** because I would lose a deduction I counted on. That is why the app says "None found" and always shows what it can't see.
- **"Substantially identical" isn't defined for funds.** The list may warn about pairs the IRS would allow, or miss some it wouldn't. BND is left out because its index is a slightly different version of the one AGG follows.
- **Today's order is assumed.** Taking IRA purchases first can overstate the part that is gone, never understate it.
- **Two savings columns could be read as a sum.** The headings say "against", and a line says to use one or the other.
- **Rates are typed by me and can go out of date.** The app doesn't check them against my income. That comes with [#76](https://github.com/paruff/risk-parity-compass/issues/76), which can reuse this field.
- **Plan files now show my tax rates** to anyone given one. The line beside the button says so.

## Answers to the intent's open questions

All five were answered by the owner in the intent.
