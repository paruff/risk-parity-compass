# Intent: see which losses I could use, and what would spoil them

**Status:** Draft
**Issue:** [#75](https://github.com/paruff/risk-parity-compass/issues/75)

## Problem

Selling shares at a loss can lower my tax. The app has my purchase lots and today's prices, but it only shows a loss when it already suggests selling that fund. It also doesn't warn me when another purchase would stop the loss from counting.

That is the wash-sale rule: a loss doesn't count if I buy the same or a "substantially identical" fund within 30 days before or after the sale. Purchases in my IRAs count, and so do my spouse's.

Example: SPY is $620. I hold 100 shares in my taxable account, from two lots:

| Bought | Shares | Cost | Worth now | Gain or loss |
|---|---|---|---|---|
| Mar 15, 2019 | 40 | $11,200 | $24,800 | +$13,600 |
| Aug 10, 2026 | 60 | $38,400 | $37,200 | **−$1,200** |

If I sell the 60 shares from August, I have a $1,200 loss. Set against income taxed at 22%, it saves $264.

But suppose the app also suggests buying 20 SPY in my Roth IRA. If I do both, the loss on 20 of the 60 shares doesn't count:

| | Loss that counts | Tax saved at 22% |
|---|---|---|
| Sell the 60 shares only | $1,200 | $264 |
| Also buy 20 SPY in the Roth IRA | $800 | $176 |

When the replacement is bought in a taxable account, the lost $400 is added to the cost of the new shares, so I can benefit later. In an IRA it isn't added, so the benefit is gone. Today the app shows none of this.

## Proposed outcome

I can see each taxable lot that is at a loss, how large the loss is and roughly what it could save in federal tax. The app warns me when a purchase it knows about, in any account, could spoil the loss. The same warning appears on sales the app already suggests. Serves O11 through FR-25.

## Who and what it affects

- Anyone who has recorded lots in a taxable account. Without lots, there is nothing to list.
- The general wash-sale note on the Trades tab, which would become a specific check.
- Which trades are suggested, and their sizes, do not change.
- The 0% bracket ([#76](https://github.com/paruff/risk-parity-compass/issues/76)) also needs my tax details, so what I enter here should be reusable there.

## Constraints

- Nothing leaves the browser.
- The app never says a sale is safe from the wash-sale rule. It can only say it found no conflict in what it knows, and it lists what it can't see: purchases already made in an IRA, reinvested dividends, a spouse's accounts and accounts not entered.
- Only as much of the loss is lost as shares are bought back. Buying 20 shares after selling 60 affects 20.
- The shares being sold don't count as their own replacement, even if I bought them in the last 30 days.
- A loss lost to an IRA purchase is described differently from one that is only postponed.
- The tax effect is an estimate of federal tax only. Losses offset gains first, then up to $3,000 of other income a year ($1,500 if married filing separately). The rest carries over to later years.
- Losses are never guessed. If lots have more shares than I hold, or it isn't settled whose lots they are, that fund says so instead of being listed.
- Information, not advice: the app doesn't tell me to sell.
- Readable on a phone and by a screen reader.

## Not included

- Suggesting which fund to buy instead.
- Changing the suggested trades to avoid a wash sale.
- State tax and the 3.8% tax on investment income.
- Tracking losses carried over from earlier years, or gains and losses already taken this year.
- Reminding me when the 30 days are over.

## Open questions

- **How is the tax effect worked out?** Suggestion: I enter two federal rates, one for income and one for long-term gains. The app then shows what a loss saves against each, because it doesn't know what other gains I have. Without the rates it shows only the loss. The other way is to ask for my filing status and income and work out the rates, which #76 will need anyway but is more to enter and to keep up to date each year.
- **Which funds count as nearly identical?** The IRS gives no list. Suggestion: warn for the same ticker, and for a short built-in list of funds that track the same index, such as SPY, VOO and IVV, worded as "may count". Funds that track different indexes, such as VTI and SPY, get no warning.
- **What about purchases the app can't see?** It knows the dates of my taxable lots and its own suggested purchases, but not what I bought in an IRA last week. Suggestion: show a short list of things to check myself. The other way is to let me record recent purchases in other accounts, which catches more but is more to enter.
- **Which losses are listed?** Suggestion: every lot at a loss, largest first, with a total. A minimum size would shorten the list, but what is worth the effort differs from person to person.
- **Where does it go?** Suggestion: on the Trades tab after an analysis, below the gains and losses, because the warnings depend on the suggested purchases. It would also show when no trades are needed.

## Sources

- [IRS Publication 550](https://www.irs.gov/publications/p550): wash sales, including purchases in an IRA or by a spouse.
- [IRS Revenue Ruling 2008-5](https://www.irs.gov/pub/irs-drop/rr-08-05.pdf): a loss disallowed by an IRA purchase isn't added to the IRA's cost.
- [IRS Topic 409](https://www.irs.gov/taxtopics/tc409): the $3,000 limit and carrying losses over.
