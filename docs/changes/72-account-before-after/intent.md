# Intent: see what each account holds before and after the trades

**Status:** Draft
**Issue:** [#72](https://github.com/paruff/risk-parity-compass/issues/72)

## Problem

The Trades tab tells me what to buy and sell in each account, but not what I end up with. To check that the trades make sense, or that my brokerage account looks right afterwards, I have to add and subtract every trade myself.

Example: my Roth IRA is worth $20,000. The trades are to sell 40 GLD, sell 80 VNQ and buy 222.22 TLT. The app shows those three trades and "Cash after trades: $0". It doesn't show this:

| Roth IRA | Shares before | Value before | Weight before | Shares after | Value after | Weight after |
|---|---|---|---|---|---|---|
| GLD | 40 | $12,000 | 60% | 0 | $0 | 0% |
| VNQ | 80 | $7,200 | 36% | 0 | $0 | 0% |
| TLT | 0 | $0 | 0% | 222.22 | $20,000 | 100% |
| Cash | | $800 | 4% | | $0 | 0% |

An account ending up all in one fund can look like a mistake. It isn't: the app places each fund in the account where it is taxed least, and only the whole portfolio matches the targets. Nothing on the tab says so.

## Proposed outcome

For each account, I can see the shares, value and weight of everything in it, including cash, before and after the suggested trades. Serves O9 through FR-22.

## Who and what it affects

- Anyone about to place the trades, or checking their accounts afterwards.
- The Trades tab.
- Nothing saved, and no change to which trades are suggested.

## Constraints

- An account is worth the same before and after. The app does not model trading costs or taxes, and says so.
- The figures agree with the trade list and with the account values on the Holdings tab.
- Before and after come from the same analysis. Today, if I edit an account's cash after an analysis, "Cash after trades" mixes the new cash with the old trades.
- A holding with no price is still listed. It has no value and no trade, so its shares stay the same.
- Readable on a phone without sideways scrolling, and changes are never shown by colour alone.
- Gains, losses and tax on each sale are [#74](https://github.com/paruff/risk-parity-compass/issues/74).

## Open questions

- **Weight of what?** Suggested: the account, so each account adds up to 100%. The trade list keeps showing weights of the whole portfolio, so both need clear labels, with a line explaining that single accounts won't match the targets.
- **An account with only a typed balance:** the app doesn't know what is in it, but still suggests buying funds with the full amount. Suggested: before is one row, "Typed balance"; after is the funds bought, with a note that this assumes the whole balance is available to invest.
- **Where does it go?** Suggested: in place of the account cards under the trade list, which repeat the same trades. Every account worth something gets a card, even one with no trades. When no trades are needed, the tab keeps its current message and shows no cards.
